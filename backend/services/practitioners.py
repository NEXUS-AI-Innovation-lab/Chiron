"""Praticiens connus de l'application (US-127)."""

from datetime import datetime, timezone
from typing import List

from sqlalchemy.orm import Session

import models
from services.auth import CurrentUser


def register(db: Session, user: CurrentUser) -> models.Practitioner:
    """Crée ou met à jour la fiche du praticien connecté.

    Le nom et la profession suivent le compte Supabase : un changement fait
    dans le compte apparaît ici à la connexion suivante.
    """
    practitioner = db.get(models.Practitioner, user.id)
    if practitioner is None:
        practitioner = models.Practitioner(id=user.id)
        db.add(practitioner)
    practitioner.display_name = user.display_name
    practitioner.email = user.email
    practitioner.profession = user.profession
    # UTC sans fuseau, comme les autres dates de la base (colonnes sans fuseau).
    practitioner.last_seen_at = datetime.now(timezone.utc).replace(tzinfo=None)
    db.commit()
    return practitioner


def list_practitioners(db: Session) -> List[models.Practitioner]:
    """Tous les praticiens, par ordre alphabétique."""
    return db.query(models.Practitioner).order_by(models.Practitioner.display_name).all()
