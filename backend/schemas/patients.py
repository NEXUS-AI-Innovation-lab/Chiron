"""Schémas des dossiers patients."""

from datetime import datetime, timezone
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, field_serializer

from schemas.analysis import AnalysisSummary
from schemas.biopsies import BiopsySchema
from schemas.practitioners import PractitionerSchema
from schemas.radiology import RadiologySchema


class PatientProgress(BaseModel):
    """Avancement du dossier, déduit de ses dossiers d'analyse.

    * `step` : étape en cours du dossier d'analyse le plus avancé
      (`None` si aucune analyse n'est ouverte) ;
    * `completed` : le diagnostic de ce dossier d'analyse est validé ;
    * `analyses` : nombre de dossiers d'analyse ouverts.
    """

    step: Optional[str] = None
    completed: bool = False
    analyses: int = 0


class PatientSchema(BaseModel):
    """Dossier patient complet, avec ses lames et ses examens radiologiques."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    age: int
    folder_id: str
    birth_date: Optional[str] = None
    family_history: Optional[str] = None
    medical_history: Optional[str] = None
    biopsies: List[BiopsySchema] = []
    radiology_studies: List[RadiologySchema] = []
    urgent: bool = False
    reviewer: Optional[PractitionerSchema] = None
    progress: PatientProgress = PatientProgress()
    # Demande d'avis (US-100) : None, "en_attente" ou "rendu".
    review_status: Optional[str] = None
    review_requested_at: Optional[datetime] = None
    created_at: Optional[datetime] = None
    # Dernière activité connue du dossier (US-028), calculée par le service.
    last_activity: Optional[datetime] = None
    # Dernière analyse IA du dossier (US-131), pour la file.
    ai_analysis: Optional[AnalysisSummary] = None

    @field_serializer("created_at", "last_activity", "review_requested_at")
    def _utc(self, value: Optional[datetime]) -> Optional[str]:
        """La base stocke de l'UTC sans fuseau : on le dit explicitement,
        sinon le navigateur lirait l'heure comme locale."""
        if value is None:
            return None
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()


class PatientCreate(BaseModel):
    """Corps de `POST /patients`. Le `folder_id` est généré par le serveur."""

    name: str
    age: int
    birth_date: Optional[str] = None
    family_history: Optional[str] = None
    medical_history: Optional[str] = None
    urgent: bool = False


class PatientUpdate(BaseModel):
    """Corps de `PATCH /patients/{id}` : seuls les champs envoyés changent."""

    urgent: Optional[bool] = None
    # `null` explicite : retire le relecteur. Absent : ne change rien.
    reviewer_id: Optional[str] = None


class ReviewRequest(BaseModel):
    """Corps de `POST /patients/{id}/avis` : à qui demander l'avis."""

    reviewer_id: str
