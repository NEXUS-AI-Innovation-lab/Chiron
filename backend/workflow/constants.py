"""Définition des étapes du compte rendu.

Les étapes sont décrites ici et nulle part ailleurs : ordre et libellé.
"""

from typing import Dict, List

# Ordre du workflow. L'identifiant est celui utilisé par le frontend
# (`features/workflow/steps.ts`) et stocké en base.
STEP_IDS: List[str] = ["prelevement", "preparation", "microscopie", "diagnostic"]

STEP_LABELS: Dict[str, str] = {
    "prelevement": "Prélèvement",
    "preparation": "Préparation",
    "microscopie": "Microscopie",
    "diagnostic": "Diagnostic",
}

FIRST_STEP = STEP_IDS[0]
LAST_STEP = STEP_IDS[-1]


def step_position(step: str) -> int:
    """Rang 1-based d'une étape. Lève `ValueError` si l'étape est inconnue."""
    return STEP_IDS.index(step) + 1


# Champs exigés par Chiron pour valider une étape, indépendamment d'OLGA.
# Vide aujourd'hui : aucun formulaire OLGA ne marque de champ obligatoire.
# Le moteur applique la règle dès qu'une entrée est ajoutée ici.
REQUIRED_FIELDS: Dict[str, List[str]] = {step: [] for step in STEP_IDS}
