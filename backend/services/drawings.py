"""Tracés dessinés sur une lame entière (US-130).

Chaque praticien ne modifie que ses propres tracés : l'enregistrement
remplace les tracés de l'utilisateur connecté et laisse ceux des confrères
intacts, même si le navigateur les renvoie.
"""

from datetime import datetime
from typing import List

from sqlalchemy.orm import Session

import models
from schemas.extractions import DrawingSchema
from services.auth import CurrentUser
from services.errors import NotFound


def _get_biopsy(db: Session, biopsy_id: int) -> models.Biopsy:
    biopsy = db.query(models.Biopsy).filter(models.Biopsy.id == biopsy_id).first()
    if biopsy is None:
        raise NotFound("Lame introuvable")
    return biopsy


def _to_dict(drawing: models.Drawing, user: CurrentUser) -> dict:
    return {
        "id": drawing.id,
        "type": drawing.type,
        "x": drawing.x,
        "y": drawing.y,
        "w": drawing.w,
        "h": drawing.h,
        "radius": drawing.radius,
        "text": drawing.text,
        "points": drawing.points,
        "author": drawing.author,
        "mine": drawing.author_id == user.id,
    }


def list_for_biopsy(db: Session, biopsy_id: int, user: CurrentUser) -> List[dict]:
    """Tous les tracés de la lame, avec l'indication `mine` pour l'utilisateur."""
    return [_to_dict(drawing, user) for drawing in _get_biopsy(db, biopsy_id).drawings]


def replace_mine(
    db: Session, biopsy_id: int, drawings: List[DrawingSchema], user: CurrentUser
) -> List[dict]:
    """Remplace les tracés de l'utilisateur connecté sur la lame.

    L'auteur affiché et son identifiant viennent du jeton, jamais du corps
    de la requête.
    """
    biopsy = _get_biopsy(db, biopsy_id)
    db.query(models.Drawing).filter(
        models.Drawing.biopsy_id == biopsy.id, models.Drawing.author_id == user.id
    ).delete(synchronize_session=False)
    for drawing in drawings:
        db.add(
            models.Drawing(
                biopsy_id=biopsy.id,
                type=drawing.type,
                x=drawing.x,
                y=drawing.y,
                w=drawing.w,
                h=drawing.h,
                radius=drawing.radius,
                text=drawing.text,
                points=drawing.points,
                author=user.display_name,
                author_id=user.id,
            )
        )
    # Un tracé est une activité du dossier (US-028).
    if biopsy.patient is not None:
        biopsy.patient.updated_at = datetime.utcnow()
    db.commit()
    db.expire(biopsy, ["drawings"])
    return list_for_biopsy(db, biopsy_id, user)
