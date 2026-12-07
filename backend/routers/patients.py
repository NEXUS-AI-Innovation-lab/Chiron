"""Routes des dossiers patients."""

from typing import List

from fastapi import APIRouter, BackgroundTasks, Depends
from sqlalchemy.orm import Session

import database
from routers.dependencies import require_user
from schemas.patients import PatientCreate, PatientSchema, PatientUpdate, ReviewRequest
from services.auth import CurrentUser
from services import patients, tile_cleanup

router = APIRouter(tags=["patients"])


@router.get("/patients", response_model=List[PatientSchema])
def get_patients(db: Session = Depends(database.get_db)):
    return patients.list_patients(db)


@router.post("/patients", response_model=PatientSchema, status_code=201)
def create_patient(payload: PatientCreate, db: Session = Depends(database.get_db)):
    return patients.create_patient(db, payload)


@router.patch("/patients/{patient_id}", response_model=PatientSchema)
def update_patient(patient_id: int, payload: PatientUpdate, db: Session = Depends(database.get_db)):
    """Modifie un dossier : signaler ou retirer l'urgence (US-024)."""
    return patients.update_patient(db, patient_id, payload)


@router.post("/patients/{patient_id}/avis", response_model=PatientSchema)
def request_review(
    patient_id: int,
    payload: ReviewRequest,
    db: Session = Depends(database.get_db),
    user: CurrentUser = Depends(require_user),
):
    """Demande l'avis d'un confrère sur le dossier (US-100)."""
    return patients.request_review(db, patient_id, payload.reviewer_id, user)


@router.post("/patients/{patient_id}/avis/rendu", response_model=PatientSchema)
def mark_review_given(
    patient_id: int,
    db: Session = Depends(database.get_db),
    user: CurrentUser = Depends(require_user),
):
    """Le relecteur sollicité indique qu'il a rendu son avis (US-100)."""
    return patients.mark_review_given(db, patient_id, user)


@router.delete("/patients/{patient_id}")
def delete_patient(
    patient_id: int,
    taches: BackgroundTasks,
    db: Session = Depends(database.get_db),
):
    """Supprime le patient, ses fichiers S3 et ses tuiles (pas ses études Orthanc)."""
    report, differes = patients.delete_patient(db, patient_id)
    if differes:
        taches.add_task(tile_cleanup.effacer_en_arriere_plan, differes)
    return report
