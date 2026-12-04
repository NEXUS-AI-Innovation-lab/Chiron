"""Route du compte de l'utilisateur connecté."""

from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

import database

from routers.dependencies import require_user
from services import practitioners
from services.auth import CurrentUser

router = APIRouter(tags=["account"])


class MeSchema(BaseModel):
    id: str
    email: str
    full_name: str
    display_name: str
    profession: Optional[str] = None


@router.get("/me", response_model=MeSchema)
def get_me(user: CurrentUser = Depends(require_user), db: Session = Depends(database.get_db)):
    """Identité lue dans le jeton : sert au frontend à vérifier la session.

    Inscrit aussi le praticien dans la liste des relecteurs (US-127).
    """
    practitioners.register(db, user)
    return MeSchema(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        display_name=user.display_name,
        profession=user.profession,
    )
