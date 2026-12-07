"""Routes des lames de biopsie."""

from typing import List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, File, Query, UploadFile
from sqlalchemy.orm import Session

import database
from routers.dependencies import require_user
from schemas.biopsies import BiopsySchema, ImportProgressSchema
from schemas.extractions import DrawingSchema
from services import biopsies, drawings, import_progress, tile_cleanup
from services.auth import CurrentUser
from services.errors import NotFound

# Identifiant d'import choisi par le front (un UUID, par exemple).
_IMPORT_ID = r"^[A-Za-z0-9-]{8,64}$"

router = APIRouter(tags=["biopsies"])


@router.post(
    "/patients/{patient_id}/upload-biopsy", response_model=BiopsySchema, status_code=201
)
async def upload_biopsy(
    patient_id: int,
    file: UploadFile = File(...),
    import_id: Optional[str] = Query(None, pattern=_IMPORT_ID),
    db: Session = Depends(database.get_db),
    user: CurrentUser = Depends(require_user),
):
    """Importe une lame .svs/.tif/.tiff : stockage S3 puis tuilage DZI.

    Avec `import_id`, l'avancement du traitement se lit sur
    `GET /imports/{import_id}` pendant l'import (US-039).
    """
    if import_id is None:
        return await biopsies.import_biopsy(db, patient_id, file)
    import_progress.start(user.id, import_id)
    try:
        return await biopsies.import_biopsy(
            db, patient_id, file, import_progress.Tracker(user.id, import_id)
        )
    finally:
        import_progress.finish(user.id, import_id)


@router.get("/imports/{import_id}", response_model=ImportProgressSchema)
def get_import_progress(
    import_id: str,
    user: CurrentUser = Depends(require_user),
):
    """Avancement du traitement d'une lame en cours d'import."""
    progress = import_progress.get(user.id, import_id)
    if progress is None:
        raise NotFound("Aucun import en cours sous cet identifiant.")
    return progress


@router.delete("/biopsies/{biopsy_id}")
def delete_biopsy(
    biopsy_id: int,
    taches: BackgroundTasks,
    db: Session = Depends(database.get_db),
):
    """Supprime une lame (les extractions déjà faites sont conservées)."""
    rapport, differes = biopsies.delete_biopsy(db, biopsy_id)
    if differes:
        taches.add_task(tile_cleanup.effacer_en_arriere_plan, differes)
    return rapport


@router.get("/patients/{patient_id}/biopsies", response_model=List[BiopsySchema])
def list_biopsies(patient_id: int, db: Session = Depends(database.get_db)):
    """Lames du dossier, dans l'ordre d'import (sélecteur de la visionneuse)."""
    return biopsies.list_for_patient(db, patient_id)


@router.get("/biopsies/{biopsy_id}/drawings")
def list_drawings(
    biopsy_id: int,
    db: Session = Depends(database.get_db),
    user: CurrentUser = Depends(require_user),
):
    """Tracés de la lame, tous auteurs confondus (`mine` : les miens)."""
    return drawings.list_for_biopsy(db, biopsy_id, user)


@router.put("/biopsies/{biopsy_id}/drawings")
def save_my_drawings(
    biopsy_id: int,
    payload: List[DrawingSchema],
    db: Session = Depends(database.get_db),
    user: CurrentUser = Depends(require_user),
):
    """Remplace MES tracés sur la lame ; ceux des confrères ne bougent pas."""
    return drawings.replace_mine(db, biopsy_id, payload, user)
