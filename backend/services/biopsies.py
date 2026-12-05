"""Lames de biopsie : import (stockage S3 + tuilage DZI), récupération, suppression."""

from datetime import datetime
import tempfile
import uuid
from pathlib import Path
from typing import List, Optional, Tuple

from fastapi import UploadFile
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

import config
import models
import storage
from clients.object_storage import ensure_bucket, object_storage
from services import import_progress, slide_processing, tile_cleanup
from services.errors import Conflict, InvalidInput, NotFound, ServiceError
from services.patients import get_patient, safe_folder_name

SLIDE_EXTENSIONS = {".svs", ".tif", ".tiff"}


async def import_biopsy(
    db: Session,
    patient_id: int,
    file: UploadFile,
    progress: Optional[import_progress.Tracker] = None,
) -> models.Biopsy:
    """Importe une lame : copie temporaire, envoi dans le stockage S3, tuilage DZI, ligne en base.

    Un dossier peut porter plusieurs lames (US-043). Deux lames du même nom
    écriraient dans les mêmes tuiles et le même objet S3 : la seconde est
    refusée avant l'envoi plutôt que d'écraser la première.
    """
    patient = get_patient(db, patient_id)

    extension = Path(file.filename or "").suffix.lower()
    if extension not in SLIDE_EXTENSIONS:
        raise InvalidInput("Format accepté : .svs, .tif ou .tiff")

    folder_id = safe_folder_name(patient.folder_id)
    patient_dir = Path(config.DZI_FOLDER) / folder_id
    patient_dir.mkdir(parents=True, exist_ok=True)
    source_name = Path(file.filename or "biopsy.svs").name
    source_path: Optional[Path] = None
    dzi_path = patient_dir / f"{Path(source_name).stem}.dzi"
    image_url = f"{folder_id}/{dzi_path.name}"
    if any(biopsy.image_url == image_url for biopsy in patient.biopsies):
        raise Conflict(
            f"Ce dossier contient deja une lame nommee « {Path(source_name).stem} ». "
            "Renommez le fichier ou supprimez l'ancienne lame avant de l'importer."
        )

    try:
        # Le fichier est copié par blocs : il n'est jamais chargé intégralement
        # en RAM. Le fichier temporaire va dans le dossier temporaire du
        # système, et NON dans `dzi_data` : ce dernier est monté en statique,
        # la lame brute y était donc téléchargeable le temps de l'import.
        with tempfile.NamedTemporaryFile(delete=False, suffix=extension) as temporary:
            source_path = Path(temporary.name)
            while chunk := await file.read(8 * 1024 * 1024):
                temporary.write(chunk)
        if progress:
            progress.set_file_size(source_path.stat().st_size)

        # Hors boucle d'événements : l'envoi d'une lame de plusieurs centaines
        # de mégaoctets gelait l'API entière.
        await run_in_threadpool(ensure_bucket)
        object_key = f"{folder_id}/{source_name}"
        await run_in_threadpool(
            object_storage.upload_file,
            object_key,
            str(source_path),
            progress.storage_bytes if progress else None,
        )

        # Étape la plus longue (plusieurs minutes), purement synchrone.
        await run_in_threadpool(
            slide_processing.tile_to_dzi,
            source_path,
            patient_dir / Path(source_name).stem,
            progress.tiling if progress else None,
        )

        biopsy = models.Biopsy(
            patient_id=patient.id,
            image_url=image_url,
            status="Non analysé",
        )
        db.add(biopsy)
        # Un import est une activité du dossier (US-028).
        patient.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(biopsy)
        return biopsy
    except Exception as error:
        db.rollback()
        raise ServiceError(f"Échec de l'upload de biopsie : {error}", status_code=500)
    finally:
        await file.close()
        if source_path and source_path.exists():
            source_path.unlink()


def list_for_patient(db: Session, patient_id: int) -> List[models.Biopsy]:
    """Lames du dossier, dans l'ordre d'import."""
    return get_patient(db, patient_id).biopsies


def find_biopsy(patient: models.Patient, image_url: Optional[str] = None) -> models.Biopsy:
    """Lame du dossier désignée par son `image_url`, ou la première importée.

    :raises NotFound: le dossier n'a pas de lame, ou pas celle demandée.
    """
    if not patient.biopsies:
        raise NotFound("Aucune biopsie disponible pour ce patient")
    if not image_url:
        return patient.biopsies[0]
    for biopsy in patient.biopsies:
        if biopsy.image_url == image_url:
            return biopsy
    raise NotFound("Cette lame n'appartient pas a ce dossier")


def download_biopsy_source(
    patient: models.Patient, prefix: str = "chiron", image_url: Optional[str] = None
) -> Path:
    """Télécharge une lame source du patient depuis le stockage S3 vers un fichier temporaire.

    `image_url` désigne la lame (chemin du .dzi) ; sans lui, la première.

    Le nom de l'objet stocké ne correspond pas toujours au DZI affiché (voir
    `storage.py`) : on essaie les emplacements du plus précis au plus large,
    et on lève une `NotFound` explicite listant ce qui a été cherché.

    L'appelant doit supprimer le fichier renvoyé une fois le travail fini.
    """
    biopsy = find_biopsy(patient, image_url)
    candidates = storage.candidate_object_keys(
        object_storage, patient.folder_id, biopsy.image_url
    )

    for key in candidates:
        target = Path(tempfile.gettempdir()) / f"{prefix}-{uuid.uuid4().hex}{Path(key).suffix}"
        try:
            object_storage.download_file(key, str(target))
            return target
        except Exception:
            if target.exists():
                target.unlink()

    raise NotFound(
        "Lame source introuvable dans le stockage S3 pour ce patient. "
        f"Emplacements essayes : {', '.join(candidates[:6])}."
    )


def delete_biopsy(db: Session, biopsy_id: int) -> Tuple[dict, List[Path]]:
    """Supprime une lame : objet S3, tuiles DZI, puis la ligne.

    Les extractions déjà réalisées sur cette lame sont conservées : elles
    portent leur propre fichier et leur propre compte rendu. Le rapport
    indique combien restent rattachées au dossier.

    :returns: (rapport de suppression, dossiers à effacer en tâche de fond)
    """
    biopsy = db.query(models.Biopsy).filter(models.Biopsy.id == biopsy_id).first()
    if not biopsy:
        raise NotFound("Lame introuvable")

    patient = (
        db.query(models.Patient).filter(models.Patient.id == biopsy.patient_id).first()
    )
    rapport = {"minio_objects": 0, "dzi_paths": 0, "extractions_conservees": 0, "warnings": []}

    if patient:
        rapport["extractions_conservees"] = len(patient.extractions)
        cle = storage.find_object_key(object_storage, patient.folder_id, biopsy.image_url)
        if cle:
            try:
                object_storage.delete(cle)
                # Clé de réponse conservée telle quelle : le frontend la lit.
                rapport["minio_objects"] += 1
            except Exception as error:
                rapport["warnings"].append(f"Stockage S3 {cle} : {error}")

    differes: List[Path] = []
    tile_cleanup.supprimer_tuiles(biopsy.image_url, rapport, differes)

    db.delete(biopsy)
    db.commit()

    rapport["message"] = "Lame supprimee."
    return rapport, differes
