"""Appels HTTP vers Orthanc, le PACS qui stocke les examens DICOM.

Fonctions synchrones (bibliothèque `requests`) : les appelants asynchrones
doivent les exécuter via `run_in_threadpool`.
"""

from typing import Any, Dict, List

import requests

import config

_AUTH = (config.ORTHANC_USER, config.ORTHANC_PASSWORD)


def upload_instance(fileobj) -> requests.Response:
    """Envoie un fichier DICOM brut. Orthanc répond 200 ou 202 s'il l'accepte."""
    return requests.post(
        f"{config.ORTHANC_URL}/instances",
        data=fileobj,
        auth=_AUTH,
        timeout=300,
    )


def get_study(study_id: str) -> Dict[str, Any]:
    """Détail d'une étude (contient les tags date et description)."""
    return requests.get(
        f"{config.ORTHANC_URL}/studies/{study_id}", auth=_AUTH, timeout=60
    ).json()


def search_studies(**filters: str) -> List[Dict[str, Any]]:
    """QIDO-RS : cherche des études par le plugin DICOMweb d'Orthanc.

    Les filtres sont des noms de tags DICOM (ex. `StudyInstanceUID="1.2..."`).
    La réponse est du JSON DICOM : une liste d'études, chacune indexée par
    code de tag hexadécimal (`0020000D`...). Sans résultat : liste vide.
    """
    response = requests.get(
        f"{config.ORTHANC_URL}/dicom-web/studies",
        params=filters,
        auth=_AUTH,
        timeout=60,
    )
    if response.status_code == 204:  # QIDO-RS : 204 = aucun résultat
        return []
    response.raise_for_status()
    return response.json()


def get_series(series_id: str) -> Dict[str, Any]:
    """Détail d'une série (contient le tag de modalité : CT, MR, ...)."""
    return requests.get(
        f"{config.ORTHANC_URL}/series/{series_id}", auth=_AUTH, timeout=60
    ).json()
