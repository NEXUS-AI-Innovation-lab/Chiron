"""Routes des analyses IA en arrière-plan (US-131)."""

from typing import List, Optional

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

import database
from routers.dependencies import require_user
from schemas.analysis import AnalysisCreate, AnalysisJobSchema
from services import analysis_jobs
from services.auth import CurrentUser

router = APIRouter(tags=["analysis"])


@router.post("/patients/{patient_id}/analyses", response_model=AnalysisJobSchema, status_code=202)
def start_analysis(
    patient_id: int,
    payload: AnalysisCreate,
    db: Session = Depends(database.get_db),
    user: CurrentUser = Depends(require_user),
):
    """Met en file une analyse de la zone ou de toute la lame ; répond tout de suite."""
    return analysis_jobs.create_job(
        db,
        patient_id,
        payload.biopsy_id,
        payload.scope,
        payload.region.model_dump() if payload.region else None,
        user,
    )


@router.get("/patients/{patient_id}/analyses", response_model=List[AnalysisJobSchema])
def list_analyses(
    patient_id: int, biopsy_id: Optional[int] = None, db: Session = Depends(database.get_db)
):
    """Analyses du dossier (ou d'une de ses lames), la plus récente en premier."""
    return analysis_jobs.list_for_patient(db, patient_id, biopsy_id)


@router.get("/analyses/{job_id}", response_model=AnalysisJobSchema)
def get_analysis(job_id: int, db: Session = Depends(database.get_db)):
    """État et, une fois terminée, résultat d'une analyse."""
    return analysis_jobs.get_job(db, job_id)


@router.post("/analyses/{job_id}/cancel", response_model=AnalysisJobSchema)
def cancel_analysis(
    job_id: int,
    db: Session = Depends(database.get_db),
    user: CurrentUser = Depends(require_user),
):
    """Annule l'analyse (réservé à celui qui l'a lancée)."""
    return analysis_jobs.cancel_job(db, job_id, user)
