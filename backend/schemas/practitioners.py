"""Schémas des praticiens (US-127)."""

from typing import Optional

from pydantic import BaseModel, ConfigDict


class PractitionerSchema(BaseModel):
    """Praticien tel que les autres le voient : ni courriel, ni date."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    display_name: str
    profession: Optional[str] = None
