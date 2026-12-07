"""Routes des zones exportées d'une lame (US-132)."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

import database
from routers.dependencies import require_user
from schemas.extractions import ZoneExport
from services import extractions
from services.auth import CurrentUser

router = APIRouter(tags=["extractions"])


@router.post("/patients/{patient_id}/zones", status_code=201)
def export_zone(
    patient_id: int,
    data: ZoneExport,
    db: Session = Depends(database.get_db),
    user: CurrentUser = Depends(require_user),
):
    """Exporte une zone de la lame. L'auteur est l'utilisateur connecté."""
    return extractions.export_zone(db, patient_id, data, user)


@router.get("/patients/{folder_id}/extractions")
def get_extractions(folder_id: str, db: Session = Depends(database.get_db)):
    """Zones exportées du dossier. `folder_id` est l'identifiant de DOSSIER (texte)."""
    return extractions.list_for_folder(db, folder_id)


@router.delete("/extractions/{extraction_id}")
def delete_extraction(
    extraction_id: int,
    db: Session = Depends(database.get_db),
    user: CurrentUser = Depends(require_user),
):
    """Supprime une zone exportée ; réservé à son auteur, identifié par son jeton."""
    return extractions.delete_extraction(db, extraction_id, user)
