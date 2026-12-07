"""Routes HTTP du compte rendu d'un dossier patient (US-130).

Le routeur ne contient aucune règle métier : il résout le dossier,
délègue au service et traduit les erreurs en codes HTTP.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

import database
import models
from routers.dependencies import require_user
from services.auth import CurrentUser

from . import service
from .constants import STEP_IDS
from .schemas import StepSavePayload, TransitionPayload, WorkflowStateSchema

router = APIRouter(tags=["workflow"])

#: Codes métier -> statut HTTP.
_STATUS_BY_CODE = {
    "unknown_step": 404,
    "invalid_payload": 422,
    "missing_fields": 422,
    "step_locked": 409,
}


def _get_patient(patient_id: int, db: Session) -> models.Patient:
    patient = db.query(models.Patient).filter(models.Patient.id == patient_id).first()
    if patient is None:
        raise HTTPException(status_code=404, detail="Dossier patient introuvable.")
    return patient


def _handle(error: service.WorkflowError) -> HTTPException:
    return HTTPException(
        status_code=_STATUS_BY_CODE.get(error.code, 400),
        detail={"code": error.code, "message": error.message, "details": error.details},
    )


@router.get("/patients/{patient_id}/workflow", response_model=WorkflowStateSchema)
def get_workflow(patient_id: int, db: Session = Depends(database.get_db)):
    """Compte rendu du dossier, créé vide au premier appel."""
    patient = _get_patient(patient_id, db)
    state = service.get_or_create_state(db, patient)
    return service.to_schema(state)


@router.put("/patients/{patient_id}/workflow/steps/{step}", response_model=WorkflowStateSchema)
def save_workflow_step(
    patient_id: int,
    step: str,
    payload: StepSavePayload,
    db: Session = Depends(database.get_db),
    user: CurrentUser = Depends(require_user),
):
    """Enregistre une étape.

    `validate_step=false` conserve un brouillon sans franchir l'étape ;
    `true` valide et fait avancer le parcours d'un cran.
    """
    patient = _get_patient(patient_id, db)
    try:
        state = service.save_step(
            db,
            patient,
            step,
            payload.data,
            user.display_name,
            payload.validate_step,
        )
    except service.WorkflowError as error:
        raise _handle(error) from error
    return service.to_schema(state)


@router.post("/patients/{patient_id}/workflow/goto", response_model=WorkflowStateSchema)
def goto_workflow_step(
    patient_id: int,
    payload: TransitionPayload,
    db: Session = Depends(database.get_db),
):
    """Revient sur une étape déjà accessible (navigation « Retour »)."""
    patient = _get_patient(patient_id, db)
    try:
        state = service.goto_step(db, patient, payload.step)
    except service.WorkflowError as error:
        raise _handle(error) from error
    return service.to_schema(state)


@router.get("/workflow/steps", tags=["workflow"])
def list_workflow_steps():
    """Ordre de référence des étapes, pour aligner tout client."""
    return {"steps": STEP_IDS}
