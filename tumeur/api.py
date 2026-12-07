"""Service du modèle tumoral de Chiron (US-090).

Le modèle est celui du notebook « détection de tumeurs » : l'encodeur
Phikon-v2 (owkin/phikon-v2, ViT-L figé) résume chaque case de tissu en un
vecteur de 1024 valeurs, puis un ensemble de 5 petites têtes entraînées sur
PCam, CRC-VAL-HE-7K et PanNuke en tire une probabilité calibrée
(temperature scaling) et une incertitude (désaccord entre les têtes).

Le backend envoie une image et la liste des centres des cases à évaluer ;
chaque case est vue avec son contexte de 93 µm, comme à l'entraînement.

Modèle de recherche : usage non clinique.
"""

import io
import json
import logging
import os
import threading
import time
from pathlib import Path
from typing import Optional

import numpy as np
import torch
from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from PIL import Image
from torch import nn

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger(__name__)

MODELE = Path(os.getenv("TETE_PATH", "modele/chiron_tete_phikonv2.pt"))
TAILLE_LOT = int(os.getenv("TAILLE_LOT", "16"))

# Part de tissu demandée pour évaluer une case (valeurs du notebook) : au
# centre de la case, et dans son contexte.
PART_CENTRE_MIN = 0.3
SEUIL_SATURATION = 20

app = FastAPI(title="Chiron · modèle tumoral", version="1.0.0")


class TeteClassif(nn.Module):
    """Même architecture qu'à l'entraînement, pour relire les poids."""

    def __init__(self, dim_entree: int = 1024, dim_cachee: Optional[int] = 256):
        super().__init__()
        if dim_cachee is None:
            self.reseau = nn.Linear(dim_entree, 1)
        else:
            self.reseau = nn.Sequential(
                nn.Linear(dim_entree, dim_cachee), nn.ReLU(), nn.Dropout(0.3), nn.Linear(dim_cachee, 1)
            )

    def forward(self, x):
        return self.reseau(x).squeeze(1)


# --- Chargement -----------------------------------------------------------

_paquet = torch.load(MODELE, map_location="cpu", weights_only=True)
CONFIG: dict = _paquet["config"]
_moyenne = _paquet["moyenne"].float()
_ecart = _paquet["ecart"].float()
_tetes = []
for etat in _paquet["tetes"]:
    tete = TeteClassif(CONFIG["dim_entree"], CONFIG["dim_cachee"])
    tete.load_state_dict(etat)
    tete.eval()
    _tetes.append(tete)
_mean = torch.tensor(CONFIG["image_mean"]).view(3, 1, 1)
_std = torch.tensor(CONFIG["image_std"]).view(3, 1, 1)
logger.info("Tête « %s » chargée : %d modèles, T = %.3f", CONFIG["nom"], len(_tetes), CONFIG["temperature"])

# L'encodeur (1,2 Go) est téléchargé au premier appel puis gardé en cache
# (volume monté sur HF_HOME) : le service démarre sans attendre.
_encodeur = None
_verrou = threading.Lock()


def encodeur():
    global _encodeur
    with _verrou:
        if _encodeur is None:
            from transformers import AutoModel

            debut = time.perf_counter()
            _encodeur = AutoModel.from_pretrained(CONFIG["encodeur"])
            _encodeur.eval()
            logger.info("Encodeur %s prêt en %.0f s", CONFIG["encodeur"], time.perf_counter() - debut)
    return _encodeur


# --- Calcul ---------------------------------------------------------------


def _tissu(rgb: np.ndarray) -> np.ndarray:
    """Pixels de tissu : saturation HSV au-dessus du fond de verre."""
    hsv = np.asarray(Image.fromarray(rgb).convert("HSV"))
    return hsv[..., 1] > SEUIL_SATURATION


def _vers_tenseur(fenetre: np.ndarray) -> torch.Tensor:
    taille = CONFIG["taille_entree"]
    image = Image.fromarray(fenetre).resize((taille, taille), Image.BICUBIC)
    tenseur = torch.from_numpy(np.asarray(image, dtype=np.float32) / 255.0).permute(2, 0, 1)
    return (tenseur - _mean) / _std


@torch.inference_mode()
def _probabilites(fenetres: list[np.ndarray]) -> tuple[np.ndarray, np.ndarray]:
    """Probabilité calibrée et incertitude de chaque fenêtre."""
    modele = encodeur()
    vecteurs = []
    for debut in range(0, len(fenetres), TAILLE_LOT):
        lot = torch.stack([_vers_tenseur(f) for f in fenetres[debut : debut + TAILLE_LOT]])
        vecteurs.append(modele(pixel_values=lot).last_hidden_state[:, 0, :].float())
    X = torch.cat(vecteurs)
    borne = CONFIG["borne_z"]
    X = torch.clamp((X - _moyenne) / _ecart, -borne, borne)
    logits = torch.stack([tete(X) for tete in _tetes]) / CONFIG["temperature"]
    proba = torch.sigmoid(logits.mean(0))
    incertitude = torch.sigmoid(logits).std(0) if len(_tetes) > 1 else torch.zeros_like(proba)
    return proba.numpy(), incertitude.numpy()


# --- Routes ---------------------------------------------------------------


@app.get("/health")
def health():
    return {
        "status": "ok",
        "modele": CONFIG["nom"],
        "encodeur": CONFIG["encodeur"],
        "encodeur_charge": _encodeur is not None,
    }


@app.get("/config")
def config():
    """Réglages du modèle utiles au backend (échelles, seuils)."""
    return CONFIG


@app.post("/predire")
async def predire(
    file: UploadFile = File(...),
    centres: str = Form(..., description="JSON [[x, y], …] : centres des cases, repère de l'image"),
    mpp: float = Query(..., gt=0, description="Taille d'un pixel de l'image, en µm"),
):
    """Probabilité de tissu tumoral de chaque case.

    Chaque case est jugée sur une fenêtre de `tuile_um` (93 µm) centrée sur
    elle. Une case sans assez de tissu renvoie `null`. L'image doit couvrir
    la fenêtre de chaque case : le backend l'élargit d'une demi-fenêtre et
    complète en blanc hors de la lame.
    """
    try:
        rgb = np.asarray(Image.open(io.BytesIO(await file.read())).convert("RGB"))
        points = json.loads(centres)
    except Exception as erreur:
        raise HTTPException(status_code=400, detail=f"Entrée illisible : {erreur}") from erreur

    cote = max(8, round(CONFIG["tuile_um"] / mpp))
    centre = max(2, round(CONFIG["centre_um"] / mpp))
    marge = max(cote, 0)
    # Bordure blanche : une fenêtre au bord de l'image reste complète.
    bordee = np.pad(rgb, ((marge, marge), (marge, marge), (0, 0)), constant_values=255)
    tissu = _tissu(bordee)

    retenues, fenetres = [], []
    for index, (cx, cy) in enumerate(points):
        x0 = int(round(cx)) + marge - cote // 2
        y0 = int(round(cy)) + marge - cote // 2
        if x0 < 0 or y0 < 0 or x0 + cote > bordee.shape[1] or y0 + cote > bordee.shape[0]:
            continue
        cx0, cy0 = x0 + (cote - centre) // 2, y0 + (cote - centre) // 2
        if tissu[cy0 : cy0 + centre, cx0 : cx0 + centre].mean() < PART_CENTRE_MIN:
            continue
        if tissu[y0 : y0 + cote, x0 : x0 + cote].mean() < CONFIG["part_contexte_min"]:
            continue
        retenues.append(index)
        fenetres.append(bordee[y0 : y0 + cote, x0 : x0 + cote])

    resultats: list[Optional[list[float]]] = [None] * len(points)
    debut = time.perf_counter()
    if fenetres:
        proba, incertitude = _probabilites(fenetres)
        for k, index in enumerate(retenues):
            resultats[index] = [round(float(proba[k]), 4), round(float(incertitude[k]), 4)]
    return {
        "cote_px": cote,
        "cases_evaluees": len(fenetres),
        "duree_s": round(time.perf_counter() - debut, 2),
        "resultats": resultats,
    }
