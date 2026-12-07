"""Dossiers patients : création, lecture et suppression complète."""

import uuid
from pathlib import Path
from datetime import datetime
from typing import List, Optional, Tuple

from sqlalchemy.orm import Session

import config
import models
from clients.object_storage import object_storage
from schemas.patients import PatientCreate, PatientUpdate
from services import tile_cleanup
from services.auth import CurrentUser
from services.errors import Conflict, Forbidden, InvalidInput, NotFound
from workflow.constants import FIRST_STEP, STEP_IDS, step_position


def safe_folder_name(value: str) -> str:
    """Nettoie un nom pour en faire un nom de dossier (`"patient"` si vide).

    Différent de `storage.safe_folder_name`, qui renvoie une chaîne vide :
    les deux sont conservés tels quels pour ne pas changer les chemins
    existants.
    """
    cleaned = "".join(char for char in value if char.isalnum() or char in ("-", "_", " "))
    return cleaned.strip().replace(" ", "-") or "patient"


def get_patient(db: Session, patient_id: int) -> models.Patient:
    """Patient par identifiant numérique, ou `NotFound`."""
    patient = db.query(models.Patient).filter(models.Patient.id == patient_id).first()
    if not patient:
        raise NotFound("Patient introuvable")
    return patient


def progress_of(patient: models.Patient) -> dict:
    """Avancement du dossier : celui de son dossier d'analyse le plus avancé.

    Uniquement ce que la base contient : une extraction sans état de workflow
    est à sa première étape (l'état est créé à la première ouverture).
    """
    best_rank, best = 0, {"step": None, "completed": False}
    for extraction in patient.extractions:
        workflow = extraction.workflow
        step = workflow.current_step if workflow and workflow.current_step in STEP_IDS else FIRST_STEP
        completed = bool(workflow and workflow.completed_at)
        rank = len(STEP_IDS) + 1 if completed else step_position(step)
        if rank > best_rank:
            best_rank, best = rank, {"step": step, "completed": completed}
    return {**best, "analyses": len(patient.extractions)}


def last_activity_of(patient: models.Patient) -> Optional[datetime]:
    """Date de la dernière activité connue du dossier (US-028).

    La plus récente entre sa création, sa dernière modification (urgence,
    relecteur, import d'imagerie) et, pour chaque dossier d'analyse, sa
    création et le dernier changement de son avancement. `None` si aucune
    de ces dates n'est connue.
    """
    dates = [patient.created_at, patient.updated_at]
    for extraction in patient.extractions:
        dates.append(extraction.created_at)
        if extraction.workflow is not None:
            dates.append(extraction.workflow.updated_at)
    known = [date for date in dates if date is not None]
    return max(known) if known else None


def _annotate(patient: models.Patient) -> models.Patient:
    """Ajoute les attributs calculés lus par PatientSchema (from_attributes)."""
    patient.progress = progress_of(patient)
    patient.last_activity = last_activity_of(patient)
    return patient


def list_patients(db: Session) -> List[models.Patient]:
    """Tous les dossiers, chacun avec son avancement (`progress`)."""
    return [_annotate(patient) for patient in db.query(models.Patient).all()]


def create_patient(db: Session, payload: PatientCreate) -> models.Patient:
    """Crée un dossier. Le `folder_id` = nom nettoyé + suffixe aléatoire."""
    folder_id = f"{safe_folder_name(payload.name)}-{uuid.uuid4().hex[:8]}"
    patient = models.Patient(
        name=payload.name.strip(),
        age=payload.age,
        folder_id=folder_id,
        birth_date=payload.birth_date,
        family_history=payload.family_history,
        medical_history=payload.medical_history,
        urgent=payload.urgent,
    )
    db.add(patient)
    db.commit()
    db.refresh(patient)
    return patient


def _check_practitioner(db: Session, practitioner_id: Optional[str]) -> None:
    if practitioner_id is not None and db.get(models.Practitioner, practitioner_id) is None:
        raise InvalidInput("Ce praticien est inconnu : il doit s'être connecté au moins une fois.")


def request_review(db: Session, patient_id: int, reviewer_id: str, user: CurrentUser) -> models.Patient:
    """Demande l'avis d'un confrère sur le dossier (US-100).

    Le confrère devient le relecteur du dossier, et le dossier passe « en
    attente d'avis » jusqu'à ce qu'il le marque rendu.
    """
    patient = get_patient(db, patient_id)
    if reviewer_id == user.id:
        raise InvalidInput("Demandez l'avis d'un confrère, pas le vôtre.")
    _check_practitioner(db, reviewer_id)
    patient.reviewer_id = reviewer_id
    patient.review_status = "en_attente"
    patient.review_requested_at = datetime.utcnow()
    db.commit()
    db.refresh(patient)
    return _annotate(patient)


def mark_review_given(db: Session, patient_id: int, user: CurrentUser) -> models.Patient:
    """Le relecteur indique qu'il a rendu son avis (US-100)."""
    patient = get_patient(db, patient_id)
    if patient.review_status != "en_attente":
        raise Conflict("Aucun avis n'est attendu sur ce dossier.")
    if patient.reviewer_id != user.id:
        raise Forbidden("Seul le relecteur sollicité peut indiquer que l'avis est rendu.")
    patient.review_status = "rendu"
    db.commit()
    db.refresh(patient)
    return _annotate(patient)


def update_patient(db: Session, patient_id: int, payload: PatientUpdate) -> models.Patient:
    """Modifie les champs envoyés : urgence (US-024), relecteur (US-127).

    `reviewer_id` à `null` retire le relecteur ; `urgent` à `null` est ignoré.
    """
    patient = get_patient(db, patient_id)
    changes = payload.model_dump(exclude_unset=True)
    if changes.get("urgent") is not None:
        patient.urgent = changes["urgent"]
    if "reviewer_id" in changes and changes["reviewer_id"] != patient.reviewer_id:
        reviewer_id = changes["reviewer_id"]
        _check_practitioner(db, reviewer_id)
        patient.reviewer_id = reviewer_id
        # Une demande d'avis s'adresse à une personne : changer de relecteur
        # l'annule (US-100).
        patient.review_status = None
        patient.review_requested_at = None
    db.commit()
    db.refresh(patient)
    return _annotate(patient)


def delete_patient(db: Session, patient_id: int) -> Tuple[dict, List[Path]]:
    """Supprime un patient et tout ce qui lui appartient.

    Sont retirés : les objets S3 rangés sous son dossier, les tuiles DZI
    de ses biopsies, puis la ligne patient — la cascade ORM emporte biopsies,
    extractions (avec leurs dessins et leur workflow) et études radiologiques.

    Les études DICOM ne sont PAS supprimées d'Orthanc : purger un PACS est une
    opération à part, volontairement laissée hors de cette fonction. Les
    objets déposés à la racine du bucket par le seeder sont également
    conservés : ils sont réinjectés à chaque démarrage et peuvent servir à
    d'autres dossiers.

    :returns: (rapport de suppression, dossiers à effacer en tâche de fond)
    """
    patient = get_patient(db, patient_id)
    name = patient.name

    folder = safe_folder_name(patient.folder_id)
    report = {
        "patient": name,
        "folder_id": patient.folder_id,
        # Clé de réponse conservée telle quelle : le frontend la lit.
        "minio_objects": 0,
        "dzi_paths": 0,
        "orthanc_studies_kept": len(patient.radiology_studies),
        "warnings": [],
    }

    # 1. Objets S3 rangés sous le dossier du patient (lame + extractions).
    try:
        keys = list(object_storage.list_keys(prefix=f"{folder}/"))
        for key in keys:
            try:
                object_storage.delete(key)
                report["minio_objects"] += 1
            except Exception as error:
                report["warnings"].append(f"Stockage S3 {key} : {error}")
    except Exception as error:
        report["warnings"].append(f"Stockage S3 listing : {error}")

    # 2. Tuiles DZI : le dossier du patient, plus le DZI propre à chaque
    #    biopsie (les lames de démonstration sont tuilées à la racine).
    targets = [Path(config.DZI_FOLDER) / folder]
    for biopsy in patient.biopsies:
        if not biopsy.image_url:
            continue
        stem = Path(biopsy.image_url).stem
        parent = Path(config.DZI_FOLDER) / Path(biopsy.image_url).parent
        targets.append(parent / f"{stem}.dzi")
        targets.append(parent / f"{stem}_files")

    differes: List[Path] = []
    for target in targets:
        tile_cleanup.retirer_chemin(target, report, differes)

    # 3. Lignes en base (la cascade emporte biopsies, extractions, workflow).
    db.delete(patient)
    db.commit()

    report["message"] = f"Patient « {name} » supprimé."
    return report, differes
