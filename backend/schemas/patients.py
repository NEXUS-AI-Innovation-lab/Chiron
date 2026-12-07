"""Schémas des dossiers patients."""

from typing import List, Optional

from pydantic import BaseModel, ConfigDict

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
