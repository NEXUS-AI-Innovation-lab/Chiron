"""Schémas des tracés et des zones exportées d'une lame."""

from typing import Dict, List, Optional

from pydantic import BaseModel


class DrawingSchema(BaseModel):
    """Annotation dessinée sur une extraction (rectangle, cercle, texte, tracé...).

    Attention : `w` et `h` changent de sens selon `type` (piège B4).
    """

    type: str
    x: float
    y: float
    w: Optional[float] = 0
    h: Optional[float] = 0
    radius: Optional[float] = 0
    text: Optional[str] = ""
    points: Optional[List[Dict[str, float]]] = []
    author: Optional[str] = "Inconnu"


class ZoneExport(BaseModel):
    """Zone à exporter (US-132), en pixels de la pleine résolution de la lame."""

    biopsy_id: int
    x: int
    y: int
    width: int
    height: int
    label: Optional[str] = None
