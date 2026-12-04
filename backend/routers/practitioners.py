"""Routes des praticiens (US-127)."""

from typing import List

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

import database
from schemas.practitioners import PractitionerSchema
from services import practitioners

router = APIRouter(tags=["practitioners"])


@router.get("/practitioners", response_model=List[PractitionerSchema])
def get_practitioners(db: Session = Depends(database.get_db)):
    """Praticiens à qui confier la relecture d'un dossier."""
    return practitioners.list_practitioners(db)
