"""Avancement des imports de lame, lu par le front pendant le traitement.

Une fois le fichier reçu, le serveur le stocke puis le découpe en tuiles :
plusieurs minutes sur une grosse lame. Sans suivi, la fenêtre d'import
restait figée à 100 % (US-039).

Le front choisit un identifiant d'import, l'envoie avec le fichier, puis
interroge `GET /imports/{id}`. L'avancement est gardé en mémoire : il ne
vaut que pour le processus qui traite l'import (un seul worker uvicorn),
et chaque entrée est rattachée à l'utilisateur qui l'a lancée.
"""

import threading
import time
from typing import Dict, Optional, Tuple

# Part de chaque étape dans l'avancement côté serveur (0 à 100).
STORAGE_SHARE = 15  # copie vers le stockage objet
TILING_SHARE = 85  # découpage en tuiles, de loin le plus long

# Une entrée oubliée (onglet fermé, erreur) disparaît au bout d'une heure.
_TTL_SECONDS = 3600

_lock = threading.Lock()
_entries: Dict[Tuple[str, str], dict] = {}


def _purge(now: float) -> None:
    expired = [key for key, entry in _entries.items() if now - entry["updated"] > _TTL_SECONDS]
    for key in expired:
        del _entries[key]


def start(user_id: str, import_id: str) -> None:
    """Ouvre le suivi d'un import, à 0 %."""
    now = time.monotonic()
    with _lock:
        _purge(now)
        _entries[(user_id, import_id)] = {"phase": "stockage", "percent": 0, "updated": now}


def update(user_id: str, import_id: str, phase: str, percent: float) -> None:
    """Met à jour l'avancement. Le pourcentage ne recule jamais."""
    with _lock:
        entry = _entries.get((user_id, import_id))
        if entry is None:
            return
        entry["phase"] = phase
        entry["percent"] = max(entry["percent"], min(100, int(percent)))
        entry["updated"] = time.monotonic()


def finish(user_id: str, import_id: str) -> None:
    """Ferme le suivi : l'import est terminé ou a échoué."""
    with _lock:
        _entries.pop((user_id, import_id), None)


def get(user_id: str, import_id: str) -> Optional[dict]:
    """Avancement d'un import de cet utilisateur, ou None s'il est inconnu."""
    with _lock:
        entry = _entries.get((user_id, import_id))
        if entry is None:
            return None
        return {"phase": entry["phase"], "percent": entry["percent"]}


class Tracker:
    """Rapporteur d'avancement d'un import, passé aux étapes longues."""

    def __init__(self, user_id: str, import_id: str):
        self.user_id = user_id
        self.import_id = import_id
        self._storage_total = 1
        self._storage_sent = 0
        self._storage_lock = threading.Lock()

    def set_file_size(self, size: int) -> None:
        """Taille de la lame reçue : base du suivi de l'envoi au stockage."""
        self._storage_total = max(1, size)

    def storage_bytes(self, sent: int) -> None:
        """Rappel de boto3 : `sent` octets de plus envoyés au stockage."""
        with self._storage_lock:
            self._storage_sent += sent
            ratio = min(1.0, self._storage_sent / self._storage_total)
        update(self.user_id, self.import_id, "stockage", ratio * STORAGE_SHARE)

    def tiling(self, percent: float) -> None:
        """Rappel de pyvips : découpage avancé à `percent` %."""
        update(
            self.user_id,
            self.import_id,
            "decoupage",
            STORAGE_SHARE + percent * TILING_SHARE / 100,
        )
