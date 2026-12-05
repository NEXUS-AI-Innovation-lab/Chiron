"""Carte de chaleur du modèle tumoral pendant une analyse IA (US-090).

Le modèle (service `tumeur`) juge des cases de tissu de taille fixe en
microns. Les cases forment une grille unique sur la région analysée, quelle
que soit la tuile qui les a envoyées : les zones suspectes peuvent ainsi
s'étendre sur plusieurs tuiles.

Si le service est injoignable, l'analyse des noyaux continue sans carte.
"""

import json
import math
from collections import deque
from typing import Dict, List, Optional, Tuple

import httpx
import numpy as np

import config

# Taille de pixel supposée quand la lame n'en déclare pas (×20 courant).
MPP_PAR_DEFAUT = 0.5


class CarteTumorale:
    """Accumule les probabilités du modèle case par case."""

    def __init__(self, client: httpx.Client, reglages: dict, origine: Tuple[int, int], mpp: Optional[float]):
        self.client = client
        self.reglages = reglages
        self.origine = origine
        self.mpp_suppose = mpp is None
        self.mpp = mpp or MPP_PAR_DEFAUT
        # Pas de la grille : la fenêtre du modèle par défaut (93 µm). Plus
        # fin (31 µm, comme à l'entraînement) multiplie le calcul par 9.
        pas_um = config.TUMEUR_PAS_UM or reglages["tuile_um"]
        self.pas_um = pas_um
        self.pas = max(4, round(pas_um / self.mpp))
        self.cote = max(8, round(reglages["tuile_um"] / self.mpp))
        self.cases: Dict[Tuple[int, int], Tuple[float, float]] = {}
        self.erreur: Optional[str] = None

    @classmethod
    def ouvrir(cls, client: httpx.Client, origine, mpp) -> Tuple[Optional["CarteTumorale"], Optional[str]]:
        """La carte, ou la raison pour laquelle le modèle n'est pas disponible."""
        try:
            reponse = client.get("/config", timeout=10.0)
            reponse.raise_for_status()
            return cls(client, reponse.json(), origine, mpp), None
        except Exception as erreur:  # service arrêté, pas encore construit…
            return None, f"Modèle tumoral injoignable ({type(erreur).__name__})"

    def _indices(self, debut: int, longueur: int, origine: int) -> range:
        """Cases dont le centre tombe dans [debut, debut + longueur)."""
        premier = math.ceil((debut - origine) / self.pas - 0.5)
        dernier = math.ceil((debut + longueur - origine) / self.pas - 0.5)
        return range(max(0, premier), max(0, dernier))

    def evaluer_tuile(self, image, tx: int, ty: int, tl: int, th: int, lire_png) -> None:
        """Évalue les cases de la tuile. Une erreur arrête la carte, pas l'analyse."""
        if self.erreur:
            return
        ox, oy = self.origine
        colonnes = self._indices(tx, tl, ox)
        lignes = self._indices(ty, th, oy)
        if not colonnes or not lignes:
            return
        marge = self.cote
        rx, ry = tx - marge, ty - marge
        cles, centres = [], []
        for gy in lignes:
            for gx in colonnes:
                cx = ox + (gx + 0.5) * self.pas
                cy = oy + (gy + 0.5) * self.pas
                cles.append((gx, gy))
                centres.append([round(cx - rx, 1), round(cy - ry, 1)])
        try:
            png = lire_png(image, rx, ry, tl + 2 * marge, th + 2 * marge)
            reponse = self.client.post(
                "/predire",
                files={"file": ("tuile.png", png, "image/png")},
                data={"centres": json.dumps(centres)},
                params={"mpp": self.mpp},
            )
            reponse.raise_for_status()
            for cle, valeur in zip(cles, reponse.json()["resultats"]):
                if valeur is not None:
                    self.cases[cle] = (float(valeur[0]), float(valeur[1]))
        except Exception as erreur:
            self.erreur = f"Carte tumorale interrompue : {erreur}"[:300]

    def bilan(self) -> dict:
        seuils = self.reglages.get("seuils_calibres", {})
        zones, petites = _zones(
            self.cases,
            seuil=seuils.get("depistage", 0.5),
            min_cases=self._min_cases(),
            incertitude_max=self.reglages.get("incertitude_a_verifier", 0.3),
        )
        ox, oy = self.origine
        surface_case_mm2 = (self.pas * self.mpp / 1000.0) ** 2
        for zone in zones + petites:
            c0, l0, c1, l1 = zone.pop("grille")
            zone["bbox"] = {
                "x": ox + c0 * self.pas,
                "y": oy + l0 * self.pas,
                "width": (c1 - c0 + 1) * self.pas,
                "height": (l1 - l0 + 1) * self.pas,
            }
            zone["surface_mm2"] = round(zone["cases"] * surface_case_mm2, 4)
        return {
            "modele": self.reglages.get("nom"),
            "encodeur": self.reglages.get("encodeur"),
            "pas_px": self.pas,
            "pas_um": round(self.pas_um, 1),
            "mpp_suppose": self.mpp_suppose,
            "origine": {"x": ox, "y": oy},
            "seuils": seuils,
            # [colonne, ligne, probabilité calibrée, incertitude]
            "cases": [[gx, gy, round(p, 3), round(u, 3)] for (gx, gy), (p, u) in sorted(self.cases.items())],
            "zones": zones,
            "petites_zones": len(petites),
            "erreur": self.erreur,
        }

    def _min_cases(self) -> int:
        """Taille minimale d'une zone, ramenée à la taille des cases.

        Le notebook l'exprime en cases de 31 µm (4 cases) : avec des cases
        plus grandes, une seule peut déjà suffire.
        """
        min_cases = self.reglages.get("taille_min_zone_cases", 4)
        centre_um = self.reglages.get("centre_um", self.pas_um)
        return max(1, math.ceil(min_cases * (centre_um / self.pas_um) ** 2 - 1e-9))


def _lisser(cases: Dict[Tuple[int, int], Tuple[float, float]]) -> Dict[Tuple[int, int], float]:
    """Moyenne 3×3 des probabilités, en ignorant les cases sans tissu."""
    lisse = {}
    for (gx, gy) in cases:
        voisines = [
            cases[(gx + dx, gy + dy)][0]
            for dy in (-1, 0, 1)
            for dx in (-1, 0, 1)
            if (gx + dx, gy + dy) in cases
        ]
        lisse[(gx, gy)] = float(np.mean(voisines))
    return lisse


def _zones(cases, seuil: float, min_cases: int, incertitude_max: float) -> Tuple[List[dict], List[dict]]:
    """Zones suspectes : cases contiguës dont la probabilité lissée dépasse le seuil."""
    lisse = _lisser(cases)
    restantes = {cle for cle, p in lisse.items() if p >= seuil}
    groupes = []
    while restantes:
        depart = restantes.pop()
        groupe, file = [depart], deque([depart])
        while file:
            gx, gy = file.popleft()
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                voisine = (gx + dx, gy + dy)
                if voisine in restantes:
                    restantes.remove(voisine)
                    groupe.append(voisine)
                    file.append(voisine)
        groupes.append(groupe)

    zones, petites = [], []
    for groupe in groupes:
        probas = [cases[c][0] for c in groupe]
        incertitudes = [cases[c][1] for c in groupe]
        colonnes = [c[0] for c in groupe]
        lignes = [c[1] for c in groupe]
        zone = {
            "cases": len(groupe),
            "proba_moy": round(float(np.mean(probas)), 3),
            "proba_max": round(float(np.max(probas)), 3),
            "incertitude": round(float(np.mean(incertitudes)), 3),
            "grille": (min(colonnes), min(lignes), max(colonnes), max(lignes)),
            # Cases de la zone, pour en tracer le contour exact sur la lame.
            "cellules": sorted([list(c) for c in groupe]),
        }
        zone["statut"] = "a_verifier" if zone["incertitude"] > incertitude_max else "suspecte"
        (zones if len(groupe) >= min_cases else petites).append(zone)

    zones.sort(key=lambda z: -z["proba_moy"] * z["cases"])
    for rang, zone in enumerate(zones):
        zone["nom"] = _nom(rang)
    return zones, petites


def _nom(rang: int) -> str:
    """A, B, … Z, puis AA, AB…"""
    nom = ""
    rang += 1
    while rang:
        rang, reste = divmod(rang - 1, 26)
        nom = chr(65 + reste) + nom
    return nom
