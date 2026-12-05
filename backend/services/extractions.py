"""Zones exportées : régions d'une lame découpées à la demande (US-132).

L'export n'est plus un passage obligé : on annote et on rédige le compte
rendu directement sur la lame. Exporter une zone sert à la transmettre ou
à la garder à part. Une zone dont le découpage ou l'envoi échoue n'est pas
enregistrée (bug A8 corrigé).
"""

import os
import shutil
import time
from datetime import datetime
from typing import List

from sqlalchemy.orm import Session

import config
import models
from clients.object_storage import object_storage
from schemas.extractions import ZoneExport
from services import slide_processing
from services.auth import CurrentUser
from services.biopsies import download_biopsy_source
from services.errors import Forbidden, InvalidInput, NotFound, ServiceError
from services.patients import get_patient, safe_folder_name


def _get_extraction(db: Session, extraction_id: int, detail: str) -> models.Extraction:
    ext = db.query(models.Extraction).filter(models.Extraction.id == extraction_id).first()
    if not ext:
        raise NotFound(detail)
    return ext


def _to_dict(e: models.Extraction) -> dict:
    return {
        "id": e.id,
        "filename": e.label,
        "annotation_label": e.label,
        "biopsy_id": e.biopsy_id,
        "roi": {"x": e.x, "y": e.y, "w": e.w, "h": e.h},
        "owner": e.owner,
        "owner_id": e.owner_id,
        "created_at": e.created_at.isoformat() + "Z" if e.created_at else None,
    }


def export_zone(db: Session, patient_id: int, data: ZoneExport, user: CurrentUser) -> dict:
    """Découpe la zone dans la lame, l'envoie dans le stockage S3, puis l'enregistre.

    La ligne n'est créée qu'une fois le fichier stocké : un échec est
    renvoyé au praticien et ne laisse pas de zone vide dans la liste.
    """
    patient = get_patient(db, patient_id)
    biopsy = next((b for b in patient.biopsies if b.id == data.biopsy_id), None)
    if biopsy is None:
        raise NotFound("Cette lame n'appartient pas a ce dossier")
    if data.width < 16 or data.height < 16:
        raise InvalidInput("Zone trop petite : encadrez une région de la lame.")

    folder = safe_folder_name(patient.folder_id)
    filename = f"zone_{int(time.time() * 1000)}.tif"
    object_key = f"{folder}/extractions/{filename}"
    output_dir = os.path.join(config.DZI_FOLDER, folder, "extractions")
    os.makedirs(output_dir, exist_ok=True)
    output_path = os.path.join(output_dir, filename)

    source_path = download_biopsy_source(patient, prefix="chiron-roi", image_url=biopsy.image_url)
    try:
        x, y, w, h, _ = slide_processing.borner_region(
            source_path, data.x, data.y, data.width, data.height
        )
        try:
            slide_processing.save_region_as_tiff(source_path, x, y, w, h, output_path)
        except Exception as error:
            raise ServiceError(f"Échec du découpage de la zone : {error}", status_code=500)
        try:
            object_storage.upload_file(object_key, output_path)
        except Exception as error:
            raise ServiceError(f"Échec de l'envoi de la zone au stockage : {error}", status_code=502)
    finally:
        source_path.unlink(missing_ok=True)
        if os.path.exists(output_path):
            os.remove(output_path)

    count = len(patient.extractions)
    zone = models.Extraction(
        patient_id=patient.id,
        biopsy_id=biopsy.id,
        label=(data.label or "").strip() or f"Zone {count + 1}",
        dzi_url=object_key,
        x=x,
        y=y,
        w=w,
        h=h,
        owner=user.display_name,
        owner_id=user.id,
    )
    db.add(zone)
    patient.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(zone)
    return _to_dict(zone)


def list_for_folder(db: Session, folder_id: str) -> List[dict]:
    """Zones exportées d'un dossier (liste vide si le dossier n'existe pas)."""
    patient = db.query(models.Patient).filter(models.Patient.folder_id == folder_id).first()
    if not patient:
        return []
    return [_to_dict(e) for e in patient.extractions]


def delete_extraction(db: Session, extraction_id: int, user: CurrentUser) -> dict:
    """Supprime une zone exportée, réservé à son auteur.

    L'auteur est reconnu par l'identifiant de son jeton ; pour les zones
    antérieures à cet identifiant, par son nom affiché.
    """
    ext = _get_extraction(db, extraction_id, "Zone introuvable")
    mine = ext.owner_id == user.id if ext.owner_id else ext.owner == user.display_name
    if not mine:
        raise Forbidden("Seul l'auteur d'une zone exportée peut la supprimer.")
    try:
        object_storage.delete(ext.dzi_url)
    except Exception:
        pass
    try:
        # Bug A9 : ce chemin ne correspond à aucun fichier réel.
        file_path = os.path.join(config.DZI_FOLDER, ext.dzi_url)
        if os.path.exists(file_path):
            os.remove(file_path)
            files_dir = file_path.replace(".svs", "_files").replace(".dzi", "_files")
            if os.path.exists(files_dir):
                shutil.rmtree(files_dir)
    except Exception:
        pass
    db.delete(ext)
    db.commit()
    return {"message": "Supprimé"}
