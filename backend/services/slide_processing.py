"""Traitements d'image sur les lames, avec PyVips.

Fonctions pures et SYNCHRONES : pas de base de données, pas de réseau. Elles
peuvent durer plusieurs minutes sur une grosse lame, donc les appelants
asynchrones doivent les exécuter via `run_in_threadpool` (sinon toute l'API
gèle pendant le traitement).
"""

from pathlib import Path
from typing import Callable, Optional, Tuple

import pyvips

# Au-delà de ces bornes, la valeur lue n'est pas une vraie résolution de
# scanner : un TIFF sans tag de résolution ou un PNG à 72 dpi en donnent une.
TAILLE_PIXEL_MIN_UM = 0.05
TAILLE_PIXEL_MAX_UM = 5.0


def tile_to_dzi(
    source_path: Path,
    output_base: Path,
    on_progress: Optional[Callable[[float], None]] = None,
) -> None:
    """Découpe une lame en tuiles DZI de 256 px (crée `<base>.dzi` et `<base>_files/`).

    Lecture séquentielle : la lame n'est jamais chargée entièrement en RAM.
    `on_progress` reçoit l'avancement en % (0 à 100), rapporté par pyvips.
    """
    image = pyvips.Image.new_from_file(str(source_path), access="sequential")
    if on_progress is not None:
        image.set_progress(True)
        image.signal_connect("eval", lambda _image, progress: on_progress(progress.percent))
    image.dzsave(
        str(output_base),
        tile_size=256,
        overlap=1,
        suffix=".jpg",
    )


def lire_taille_pixel(image: "pyvips.Image") -> Optional[float]:
    """Taille d'un pixel de la lame en µm, ou None si elle n'est pas renseignée.

    InstanSeg a été entraîné à ~0,5 µm/px. Sans cette valeur, il suppose que
    toute image est à cette échelle : sur une lame ×40 (0,25 µm/px), les noyaux
    lui paraissent deux fois trop gros et la segmentation se dégrade sans
    erreur visible.
    """
    taille = None
    if "openslide.mpp-x" in image.get_fields():
        # .svs et autres formats OpenSlide : valeur donnée par le scanner.
        try:
            taille = float(image.get("openslide.mpp-x"))
        except ValueError:
            taille = None
    elif image.xres > 0:
        # TIFF / OME-TIFF : PyVips expose la résolution en pixels par mm.
        taille = 1000.0 / image.xres

    if taille is None or not TAILLE_PIXEL_MIN_UM <= taille <= TAILLE_PIXEL_MAX_UM:
        return None
    return taille


def borner_region(
    source_path: Path, x: int, y: int, width: int, height: int
) -> Tuple[int, int, int, int, Optional[float]]:
    """Ouvre la lame et borne la région demandée à ses dimensions réelles.

    Une zone demandée hors de la lame est ramenée à l'intérieur (la fenêtre
    glisse) au lieu d'être tronquée à zéro : extract_area refuse une largeur
    ou une hauteur nulle et fait échouer la requête avec une 500 opaque.

    :returns: (x, y, largeur, hauteur, taille_pixel_um)
    """
    image = pyvips.Image.new_from_file(str(source_path), access="sequential")
    largeur = max(1, min(width, image.width))
    hauteur = max(1, min(height, image.height))
    x = max(0, min(x, image.width - largeur))
    y = max(0, min(y, image.height - hauteur))
    return x, y, largeur, hauteur, lire_taille_pixel(image)


def extraire_png(source_path: Path, x: int, y: int, largeur: int, hauteur: int) -> bytes:
    """Découpe la région et l'encode en PNG (entrée attendue par InstanSeg)."""
    image = pyvips.Image.new_from_file(str(source_path), access="sequential")
    return image.extract_area(x, y, largeur, hauteur).write_to_buffer(".png")


def save_region_as_tiff(
    source_path: Path, x: int, y: int, width: int, height: int, output_path: str
) -> None:
    """Enregistre une région de la lame en TIFF pyramidal (zone exportée).

    La région doit tenir dans la lame : la borner d'abord avec `borner_region`.
    """
    image = pyvips.Image.new_from_file(str(source_path), access="sequential")
    safe_x = max(0, min(x, image.width))
    safe_y = max(0, min(y, image.height))
    region = image.extract_area(safe_x, safe_y, width, height)
    region.tiffsave(
        output_path,
        compression="jpeg",
        Q=90,
        tile=True,
        pyramid=True,
        bigtiff=True,
    )


# --- Analyse IA en arrière-plan (US-131) ---------------------------------

# Côté d'une tuile envoyée à InstanSeg : assez petite pour l'inférence CPU.
TUILE_ANALYSE_PX = 1024
# Largeur de la vignette qui sert à repérer le tissu.
VIGNETTE_PX = 1024
# Un pixel de vignette plus clair que ce seuil (0-255) est du fond de lame.
SEUIL_FOND = 215
# Part de tissu minimale pour qu'une tuile soit analysée.
PART_TISSU_MIN = 0.05


def dimensions(source_path: Path) -> Tuple[int, int, Optional[float]]:
    """(largeur, hauteur, taille de pixel en µm ou None) de la lame."""
    image = pyvips.Image.new_from_file(str(source_path))
    return image.width, image.height, lire_taille_pixel(image)


def masque_tissu(source_path: Path):
    """Vignette binaire du tissu (True) et son échelle par rapport à la lame.

    Une lame numérisée est surtout du verre blanc : seules les zones plus
    sombres que `SEUIL_FOND` portent des cellules. Les bords noirs de
    certains scanners ne sont pas du tissu non plus.

    :returns: (masque numpy 2D, échelle vignette / lame)
    """
    import numpy as np

    vignette = pyvips.Image.thumbnail(str(source_path), VIGNETTE_PX, height=VIGNETTE_PX)
    if vignette.hasalpha():
        vignette = vignette.flatten(background=[255, 255, 255])
    gris = vignette.colourspace("b-w")[0]
    pixels = np.ndarray(
        buffer=gris.write_to_memory(), dtype=np.uint8, shape=[gris.height, gris.width]
    )
    largeur, _hauteur, _ = dimensions(source_path)
    return (pixels < SEUIL_FOND) & (pixels > 20), gris.width / largeur


def tuiles(
    x: int, y: int, largeur: int, hauteur: int, masque=None, echelle: float = 1.0
):
    """Tuiles (x, y, l, h) couvrant la région, celles sans tissu exclues."""
    pas = TUILE_ANALYSE_PX
    for ty in range(y, y + hauteur, pas):
        for tx in range(x, x + largeur, pas):
            tl = min(pas, x + largeur - tx)
            th = min(pas, y + hauteur - ty)
            if masque is not None:
                x0, y0 = int(tx * echelle), int(ty * echelle)
                x1 = max(x0 + 1, int((tx + tl) * echelle))
                y1 = max(y0 + 1, int((ty + th) * echelle))
                zone = masque[y0:y1, x0:x1]
                if zone.size == 0 or zone.mean() < PART_TISSU_MIN:
                    continue
            yield tx, ty, tl, th


def ouvrir(source_path: Path) -> "pyvips.Image":
    """Lame ouverte en accès aléatoire, pour en découper des tuiles."""
    return pyvips.Image.new_from_file(str(source_path))


def tuile_png(image: "pyvips.Image", x: int, y: int, largeur: int, hauteur: int) -> bytes:
    """Une tuile de la lame, encodée en PNG pour InstanSeg."""
    tuile = image.extract_area(x, y, largeur, hauteur)
    if tuile.bands > 3:
        tuile = tuile.extract_band(0, n=3)
    return tuile.write_to_buffer(".png")


def region_png_bordee(image: "pyvips.Image", x: int, y: int, largeur: int, hauteur: int) -> bytes:
    """Une région PNG qui peut déborder de la lame : le débord est blanc.

    Le modèle tumoral juge chaque case avec son contexte (93 µm) : au bord
    de la lame, ce contexte sort de l'image et doit valoir du verre blanc.
    """
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(image.width, x + largeur), min(image.height, y + hauteur)
    if x1 <= x0 or y1 <= y0:
        fond = pyvips.Image.black(largeur, hauteur, bands=3) + 255
        return fond.cast("uchar").write_to_buffer(".png")
    morceau = image.extract_area(x0, y0, x1 - x0, y1 - y0)
    if morceau.hasalpha():
        morceau = morceau.flatten(background=[255, 255, 255])
    if morceau.bands > 3:
        morceau = morceau.extract_band(0, n=3)
    morceau = morceau.embed(
        x0 - x, y0 - y, largeur, hauteur, extend="background", background=[255, 255, 255]
    )
    return morceau.cast("uchar").write_to_buffer(".png")
