"""Machine à états du compte rendu anatomopathologique d'un dossier patient.

Un seul compte rendu par dossier (US-130), quel que soit le nombre de lames.
Toute la logique métier vit ici : le routeur ne fait que traduire les
exceptions en réponses HTTP. Les règles de transition sont appliquées
côté serveur — le client ne peut pas les contourner.
"""

from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

import models

from .constants import (
    FIRST_STEP,
    LAST_STEP,
    REQUIRED_FIELDS,
    STEP_IDS,
    STEP_LABELS,
    step_position,
)
from .schemas import StepStateSchema, WorkflowStateSchema


class WorkflowError(Exception):
    """Erreur métier du workflow, traduite en HTTP par le routeur."""

    def __init__(self, code: str, message: str, details: Optional[Any] = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details


def _is_filled(value: Any) -> bool:
    """Une valeur compte comme saisie si elle n'est ni vide ni nulle."""
    if value is None:
        return False
    if isinstance(value, (list, dict, str)):
        return len(value) > 0
    return True


def get_or_create_state(db: Session, patient: models.Patient) -> models.WorkflowState:
    """Compte rendu du dossier, créé vide (4 étapes) au premier accès."""
    if patient.workflow is not None:
        return patient.workflow

    state = models.WorkflowState(patient_id=patient.id, current_step=FIRST_STEP)
    for index, step in enumerate(STEP_IDS):
        state.steps.append(models.WorkflowStepState(step=step, position=index + 1, data={}))
    db.add(state)
    db.commit()
    db.refresh(state)
    return state


def _step_state(state: models.WorkflowState, step: str) -> models.WorkflowStepState:
    for step_state in state.steps:
        if step_state.step == step:
            return step_state
    raise WorkflowError("unknown_step", "Étape inconnue : {}".format(step))


def max_reached_position(state: models.WorkflowState) -> int:
    """Rang le plus avancé accessible : la première étape non encore validée."""
    validated = {s.position for s in state.steps if s.validated_at is not None}
    consecutive = 0
    for position in range(1, len(STEP_IDS) + 1):
        if position not in validated:
            break
        consecutive = position
    return min(consecutive + 1, len(STEP_IDS))


def _missing_required(step: str, data: Dict[str, Any]) -> List[str]:
    return [
        field for field in REQUIRED_FIELDS[step] if not _is_filled(data.get(field))
    ]


def save_step(
    db: Session,
    patient: models.Patient,
    step: str,
    data: Dict[str, Any],
    validated_by: str,
    validate_step: bool,
) -> models.WorkflowState:
    """Enregistre une étape, éventuellement en la validant.

    Une étape ne peut être validée que si toutes celles qui la précèdent le
    sont : c'est le blocage de transition, appliqué côté serveur.
    `validated_by` est le nom de l'utilisateur connecté, lu dans son jeton :
    le navigateur ne choisit pas qui signe.
    """
    if step not in STEP_IDS:
        raise WorkflowError("unknown_step", "Étape inconnue : {}".format(step))
    if not isinstance(data, dict):
        raise WorkflowError("invalid_payload", "Le champ `data` doit être un objet.")

    state = get_or_create_state(db, patient)
    target = _step_state(state, step)
    position = step_position(step)
    reachable = max_reached_position(state)

    if position > reachable:
        raise WorkflowError(
            "step_locked",
            "Cette étape n'est pas encore accessible : validez d'abord les précédentes.",
            {"max_reached_position": reachable},
        )

    if validate_step:
        missing = _missing_required(step, data)
        if missing:
            raise WorkflowError(
                "missing_fields",
                "Des champs obligatoires ne sont pas renseignés.",
                {"missing": missing},
            )

    target.data = dict(data)
    target.updated_at = datetime.utcnow()

    if validate_step:
        target.validated_at = datetime.utcnow()
        target.validated_by = validated_by
        # L'étape courante avance d'un seul cran : aucun saut possible.
        if position < len(STEP_IDS):
            state.current_step = STEP_IDS[position]
            state.completed_at = None
        else:
            state.current_step = LAST_STEP
            state.completed_at = datetime.utcnow()

    state.updated_at = datetime.utcnow()

    db.commit()
    db.refresh(state)
    return state


def goto_step(
    db: Session, patient: models.Patient, step: str
) -> models.WorkflowState:
    """Repositionne l'étape courante sur une étape déjà accessible."""
    if step not in STEP_IDS:
        raise WorkflowError("unknown_step", "Étape inconnue : {}".format(step))

    state = get_or_create_state(db, patient)
    position = step_position(step)
    reachable = max_reached_position(state)

    if position > reachable:
        raise WorkflowError(
            "step_locked",
            "Étape inaccessible : les étapes précédentes ne sont pas validées.",
            {"max_reached_position": reachable},
        )

    state.current_step = step
    state.updated_at = datetime.utcnow()

    db.commit()
    db.refresh(state)
    return state


def to_schema(state: models.WorkflowState) -> WorkflowStateSchema:
    """Sérialise l'état pour le frontend."""
    steps = [
        StepStateSchema(
            step=s.step,
            position=s.position,
            label=STEP_LABELS.get(s.step, s.step),
            data=s.data or {},
            validated_at=s.validated_at,
            validated_by=s.validated_by,
        )
        for s in sorted(state.steps, key=lambda item: item.position)
    ]

    return WorkflowStateSchema(
        patient_id=state.patient_id,
        current_step=state.current_step,
        current_position=step_position(state.current_step),
        step_count=len(STEP_IDS),
        is_complete=state.completed_at is not None,
        completed_at=state.completed_at,
        steps=steps,
        max_reached_position=max_reached_position(state),
    )
