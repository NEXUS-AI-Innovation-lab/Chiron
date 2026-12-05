"""Schémas des analyses IA en arrière-plan (US-131)."""

from datetime import datetime
from typing import Any, Dict, Optional

from pydantic import BaseModel, ConfigDict, field_serializer


class AnalysisRegion(BaseModel):
    """Région de la lame, en pixels de la pleine résolution."""

    x: int
    y: int
    width: int
    height: int


class AnalysisCreate(BaseModel):
    """Lancement d'une analyse : `scope` « zone » (avec `region`) ou « lame »."""

    biopsy_id: int
    scope: str
    region: Optional[AnalysisRegion] = None


class AnalysisJobSchema(BaseModel):
    """État d'une analyse. `result` n'est renseigné qu'une fois terminée."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    patient_id: int
    biopsy_id: int
    scope: str
    region: Optional[Dict[str, int]] = None
    status: str
    percent: int
    message: Optional[str] = None
    result: Optional[Dict[str, Any]] = None
    created_by: Optional[str] = None
    created_by_id: Optional[str] = None
    created_at: datetime
    started_at: Optional[datetime] = None
    finished_at: Optional[datetime] = None

    @field_serializer("created_at", "started_at", "finished_at")
    def _utc(self, value: Optional[datetime]) -> Optional[str]:
        # Dates enregistrées en UTC sans fuseau : on le précise au navigateur.
        return value.isoformat() + "Z" if value else None


class AnalysisSummary(BaseModel):
    """Dernière analyse d'un dossier, pour la file de travail."""

    id: int
    status: str
    percent: int
