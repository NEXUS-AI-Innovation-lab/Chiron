"""Schémas des analyses IA en arrière-plan (US-131)."""

from datetime import datetime
from typing import Any, Dict, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_serializer, model_validator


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


class ZoneOpinion(BaseModel):
    """Avis du praticien sur une zone suspecte (US-090).

    « retenue » : ajoutée au compte rendu ; « faux_positif » : écartée ;
    `null` retire l'avis.
    """

    avis: Optional[Literal["retenue", "faux_positif"]] = None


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
    # Fusionné dans les zones de `result` ; pas renvoyé tel quel.
    zone_opinions: Optional[Dict[str, Any]] = Field(default=None, exclude=True)

    @model_validator(mode="after")
    def _avis_dans_les_zones(self):
        """Chaque zone de la carte tumorale porte l'avis du praticien."""
        carte = (self.result or {}).get("tumeur")
        if carte and carte.get("zones"):
            avis = self.zone_opinions or {}
            zones = [{**zone, "avis": avis.get(zone.get("nom"))} for zone in carte["zones"]]
            self.result = {**self.result, "tumeur": {**carte, "zones": zones}}
        return self

    @field_serializer("created_at", "started_at", "finished_at")
    def _utc(self, value: Optional[datetime]) -> Optional[str]:
        # Dates enregistrées en UTC sans fuseau : on le précise au navigateur.
        return value.isoformat() + "Z" if value else None


class AnalysisSummary(BaseModel):
    """Dernière analyse d'un dossier, pour la file de travail."""

    id: int
    status: str
    percent: int
