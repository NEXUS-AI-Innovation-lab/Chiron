"""Schémas des lames de biopsie."""

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict


class BiopsySchema(BaseModel):
    """Lame telle que renvoyée au frontend (`image_url` = chemin du .dzi)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    image_url: Optional[str] = None
    status: str
    # Date d'import (US-046) ; vide pour les lames antérieures.
    created_at: Optional[datetime] = None


class ImportProgressSchema(BaseModel):
    """Avancement du traitement d'une lame, côté serveur (US-039).

    `phase` : « stockage » puis « decoupage ». `percent` : de 0 à 100 sur
    l'ensemble du traitement serveur (l'envoi du fichier n'en fait pas partie).
    """

    phase: str
    percent: int
