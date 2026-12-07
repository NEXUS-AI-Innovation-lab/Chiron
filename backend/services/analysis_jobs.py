"""Analyses IA en arrière-plan (US-131).

Une analyse est une ligne `analysis_jobs`. Un seul fil d'exécution la
traite, dans l'ordre d'arrivée : InstanSeg tourne sur CPU, deux analyses
en parallèle ne finiraient pas plus tôt. Le praticien peut quitter la page
ou fermer l'onglet : le calcul continue et la progression reste lisible
en base.

Déroulé : télécharger la lame, repérer le tissu sur une vignette, découper
la zone (ou toute la lame) en tuiles de 1024 px, envoyer chaque tuile
contenant du tissu à InstanSeg, et cumuler les noyaux détectés.

Le résultat décrit des noyaux (nombre, densité, taille), mesurés par
InstanSeg. S'y ajoute la carte de chaleur du modèle tumoral (US-090) :
une probabilité calibrée par case de tissu, issue d'un modèle de
recherche, à usage non clinique.
"""

import queue
import threading
import traceback
from datetime import datetime
from typing import List, Optional

import httpx
import numpy as np
from sqlalchemy.orm import Session

import config
import database
import models
from services import slide_processing
from services.tumeur import CarteTumorale
from services.auth import CurrentUser
from services.biopsies import download_biopsy_source
from services.errors import Conflict, Forbidden, InvalidInput, NotFound
from services.patients import get_patient

EN_ATTENTE = "en_attente"
EN_COURS = "en_cours"
TERMINEE = "terminee"
ECHOUEE = "echouee"
ANNULEE = "annulee"
INTERROMPUE = "interrompue"
ACTIFS = (EN_ATTENTE, EN_COURS)

SCOPES = ("zone", "lame")

# Au-delà, les contours des noyaux ne sont plus renvoyés (seule la carte de
# densité l'est) : le navigateur ne saurait pas les afficher.
MAX_POINTS = 20000

_queue: "queue.Queue[int]" = queue.Queue()
_worker: Optional[threading.Thread] = None
_worker_lock = threading.Lock()


class _Annulee(Exception):
    """Le praticien a demandé l'arrêt de l'analyse."""


# --- Création, lecture, annulation ---------------------------------------


def create_job(
    db: Session,
    patient_id: int,
    biopsy_id: int,
    scope: str,
    region: Optional[dict],
    user: CurrentUser,
) -> models.AnalysisJob:
    """Met une analyse en file d'attente et la renvoie."""
    patient = get_patient(db, patient_id)
    if not any(biopsy.id == biopsy_id for biopsy in patient.biopsies):
        raise NotFound("Cette lame n'appartient pas a ce dossier")
    if scope not in SCOPES:
        raise InvalidInput("Périmètre inconnu : « zone » ou « lame »")
    if scope == "zone":
        if not region or min(region.get("width", 0), region.get("height", 0)) < 16:
            raise InvalidInput("Zone à analyser trop petite ou absente")
        region = {key: int(region[key]) for key in ("x", "y", "width", "height")}
    else:
        region = None

    job = models.AnalysisJob(
        patient_id=patient.id,
        biopsy_id=biopsy_id,
        scope=scope,
        region=region,
        status=EN_ATTENTE,
        percent=0,
        message="En attente",
        created_by=user.display_name,
        created_by_id=user.id,
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    _queue.put(job.id)
    return job


def get_job(db: Session, job_id: int) -> models.AnalysisJob:
    job = db.query(models.AnalysisJob).filter(models.AnalysisJob.id == job_id).first()
    if job is None:
        raise NotFound("Analyse introuvable")
    return job


def list_for_patient(
    db: Session, patient_id: int, biopsy_id: Optional[int] = None
) -> List[models.AnalysisJob]:
    """Analyses du dossier, la plus récente en premier."""
    get_patient(db, patient_id)
    query = db.query(models.AnalysisJob).filter(models.AnalysisJob.patient_id == patient_id)
    if biopsy_id is not None:
        query = query.filter(models.AnalysisJob.biopsy_id == biopsy_id)
    return query.order_by(models.AnalysisJob.id.desc()).all()


def cancel_job(db: Session, job_id: int, user: CurrentUser) -> models.AnalysisJob:
    """Annule une analyse en attente, ou demande l'arrêt d'une analyse en cours.

    Réservé à celui qui l'a lancée.
    """
    job = get_job(db, job_id)
    if job.created_by_id and job.created_by_id != user.id:
        raise Forbidden("Seul le praticien qui a lancé l'analyse peut l'annuler.")
    if job.status == EN_ATTENTE:
        job.status = ANNULEE
        job.message = "Annulée"
        job.finished_at = datetime.utcnow()
    elif job.status == EN_COURS:
        job.cancel_requested = True
        job.message = "Arrêt demandé"
    else:
        raise Conflict("Cette analyse est déjà terminée.")
    db.commit()
    db.refresh(job)
    return job


def set_zone_opinion(
    db: Session, job_id: int, nom: str, avis: Optional[str], user: CurrentUser
) -> dict:
    """Enregistre l'avis du praticien sur une zone de la carte tumorale.

    L'avis est signé par l'utilisateur connecté : il trace qui a écarté ou
    retenu une proposition du modèle. Il est rangé à part du résultat, que
    ni la lecture ni l'écriture ne touchent : avec les contours des noyaux,
    il pèse plusieurs Mo.

    :returns: la zone, avec son avis.
    """
    import json

    from sqlalchemy import func
    from sqlalchemy.orm import defer
    from sqlalchemy.orm.attributes import flag_modified

    job = (
        db.query(models.AnalysisJob)
        .options(defer(models.AnalysisJob.result))
        .filter(models.AnalysisJob.id == job_id)
        .first()
    )
    if job is None:
        raise NotFound("Analyse introuvable")
    # Seules les zones sont extraites du résultat, par la base elle-même.
    zones_json = (
        db.query(func.json_extract_path_text(models.AnalysisJob.result, "tumeur", "zones"))
        .filter(models.AnalysisJob.id == job_id)
        .scalar()
    )
    zone = next((z for z in json.loads(zones_json or "[]") if z.get("nom") == nom), None)
    if zone is None:
        raise NotFound("Zone introuvable dans cette analyse")

    avis_zones = dict(job.zone_opinions or {})
    if avis is None:
        avis_zones.pop(nom, None)
    else:
        avis_zones[nom] = {
            "valeur": avis,
            "par": user.display_name,
            "par_id": user.id,
            "le": datetime.utcnow().isoformat() + "Z",
        }
    job.zone_opinions = avis_zones
    flag_modified(job, "zone_opinions")
    db.commit()
    return {**zone, "avis": avis_zones.get(nom)}


# --- Fil d'exécution -----------------------------------------------------


def start_worker() -> None:
    """Démarre le fil d'exécution (une fois) et reprend l'état laissé en base.

    Une analyse « en cours » au démarrage a été coupée par l'arrêt du
    serveur : elle est marquée « interrompue », le praticien la relance.
    Les analyses « en attente » n'avaient pas commencé : elles repartent.
    """
    global _worker
    with _worker_lock:
        if _worker is not None:
            return
        db = database.SessionLocal()
        try:
            for job in db.query(models.AnalysisJob).filter(models.AnalysisJob.status == EN_COURS):
                job.status = INTERROMPUE
                job.message = "Interrompue par un redémarrage du serveur"
                job.finished_at = datetime.utcnow()
            db.commit()
            pending = (
                db.query(models.AnalysisJob.id)
                .filter(models.AnalysisJob.status == EN_ATTENTE)
                .order_by(models.AnalysisJob.id)
                .all()
            )
            for (job_id,) in pending:
                _queue.put(job_id)
        except Exception as error:  # base injoignable : l'API démarre quand même
            print(f"⚠️ Reprise des analyses IA impossible : {error}")
        finally:
            db.close()
        _worker = threading.Thread(target=_loop, name="analyses-ia", daemon=True)
        _worker.start()


def _loop() -> None:
    while True:
        job_id = _queue.get()
        try:
            _run(job_id)
        except Exception:
            traceback.print_exc()
        finally:
            _queue.task_done()


def _progress(db: Session, job: models.AnalysisJob, percent: int, message: str) -> None:
    """Enregistre l'avancement, et lève `_Annulee` si l'arrêt a été demandé."""
    db.refresh(job, ["cancel_requested"])
    if job.cancel_requested:
        raise _Annulee()
    job.percent = max(0, min(99, percent))
    job.message = message
    db.commit()


class _TransportRelance(httpx.HTTPTransport):
    """Renvoie une fois la requête si le service a fermé la connexion réutilisée.

    Entre deux tuiles, une connexion du pool peut rester inactive le temps
    de l'autre modèle ; le service la ferme et la requête suivante échoue
    sans réponse (« Server disconnected »). Les deux appels sont sans effet
    de bord : les renvoyer est sûr.
    """

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        try:
            return super().handle_request(request)
        except httpx.RemoteProtocolError:
            return super().handle_request(request)


def _segment(client: httpx.Client, png: bytes, pixel_size: Optional[float]) -> list:
    """Noyaux d'une tuile, repère de la tuile :
    [(aire en px, contour [x0, y0, x1, y1…], centre x, centre y, intensité)]."""
    # labels=false : la matrice d'étiquettes (une valeur par pixel) pèse
    # plusieurs Mo par tuile et ne sert à rien ici.
    params = {"model": "brightfield_nuclei", "target": "nuclei", "contours": "true", "labels": "false"}
    if pixel_size is not None:
        params["pixel_size"] = pixel_size
    response = client.post(
        "/segment", files={"file": ("tuile.png", png, "image/png")}, params=params
    )
    response.raise_for_status()
    return [
        (
            inst["area_px"],
            inst.get("contour") or [inst["centroid_x"], inst["centroid_y"]],
            inst["centroid_x"],
            inst["centroid_y"],
            inst.get("intensity"),
        )
        for inst in response.json().get("instances", [])
    ]


def _run(job_id: int) -> None:
    db = database.SessionLocal()
    source = None
    try:
        job = db.query(models.AnalysisJob).filter(models.AnalysisJob.id == job_id).first()
        if job is None or job.status != EN_ATTENTE:
            return  # supprimée ou annulée entre-temps
        job.status = EN_COURS
        job.started_at = datetime.utcnow()
        job.message = "Récupération de la lame"
        db.commit()

        try:
            biopsy = db.query(models.Biopsy).filter(models.Biopsy.id == job.biopsy_id).first()
            if biopsy is None:
                raise NotFound("Lame supprimée")
            source = download_biopsy_source(biopsy.patient, "chiron-job", biopsy.image_url)
            _progress(db, job, 2, "Repérage du tissu")

            largeur, hauteur, pixel_size = slide_processing.dimensions(source)
            if job.scope == "zone":
                region = job.region
                x = max(0, min(region["x"], largeur - 1))
                y = max(0, min(region["y"], hauteur - 1))
                w = max(1, min(region["width"], largeur - x))
                h = max(1, min(region["height"], hauteur - y))
            else:
                x, y, w, h = 0, 0, largeur, hauteur
            masque, echelle = slide_processing.masque_tissu(source)
            liste = list(slide_processing.tuiles(x, y, w, h, masque, echelle))

            image = slide_processing.ouvrir(source)
            grid, points, aires = [], [], []
            # (centre x, centre y, aire px, intensité) de chaque noyau, repère
            # de la lame : sert à expliquer les zones suspectes.
            mesures = []
            total = len(liste)
            with httpx.Client(
                base_url=config.INSTANSEG_URL, timeout=300.0, transport=_TransportRelance()
            ) as client, httpx.Client(
                base_url=config.TUMEUR_URL, timeout=600.0, transport=_TransportRelance()
            ) as client_tumeur:
                carte, indisponible = CarteTumorale.ouvrir(client_tumeur, (x, y), pixel_size)
                for index, (tx, ty, tl, th) in enumerate(liste):
                    _progress(
                        db, job, 5 + int(94 * index / max(total, 1)),
                        f"Analyse des tuiles ({index + 1} sur {total})",
                    )
                    noyaux = _segment(client, slide_processing.tuile_png(image, tx, ty, tl, th), pixel_size)
                    if carte is not None:
                        carte.evaluer_tuile(image, tx, ty, tl, th, slide_processing.region_png_bordee)
                    grid.append({"x": tx, "y": ty, "w": tl, "h": th, "count": len(noyaux)})
                    aires.extend(noyau[0] for noyau in noyaux)
                    mesures.extend((tx + cx, ty + cy, aire, inten) for aire, _c, cx, cy, inten in noyaux)
                    if len(points) <= MAX_POINTS:
                        # Contours ramenés dans le repère de la lame.
                        points.extend(
                            [round(v + (tx if i % 2 == 0 else ty)) for i, v in enumerate(contour)]
                            for _a, contour, *_reste in noyaux
                        )

            job.result = _bilan(job.scope, (x, y, w, h), grid, points, aires, pixel_size, total)
            job.result["tumeur"] = carte.bilan(mesures) if carte is not None else {"erreur": indisponible}
            job.status = TERMINEE
            job.percent = 100
            job.message = "Terminée"
        except _Annulee:
            job.status = ANNULEE
            job.message = "Annulée"
        except Exception as error:
            traceback.print_exc()
            db.rollback()
            job.status = ECHOUEE
            job.message = f"Échec : {error}"[:500]
        job.finished_at = datetime.utcnow()
        db.commit()
    finally:
        if source is not None:
            source.unlink(missing_ok=True)
        db.close()


def _bilan(scope, region, grid, points, aires, pixel_size, total) -> dict:
    """Résultat présenté au praticien : des mesures, sans interprétation."""
    x, y, w, h = region
    noyaux = int(sum(cell["count"] for cell in grid))
    surface_px = float(sum(cell["w"] * cell["h"] for cell in grid))
    result = {
        "scope": scope,
        "region": {"x": x, "y": y, "width": w, "height": h},
        "tiles_analysed": total,
        "nuclei": noyaux,
        "pixel_size_um": pixel_size,
        "density_per_mpx": round(noyaux / surface_px * 1e6) if surface_px else 0,
        "mean_area_px": round(float(np.mean(aires)), 1) if aires else None,
        "grid": grid,
        # Contour de chaque noyau [x0, y0, x1, y1…], gardés s'ils restent affichables.
        "contours": points if len(points) <= MAX_POINTS else None,
    }
    if pixel_size:
        surface_mm2 = surface_px * (pixel_size / 1000.0) ** 2
        result["analysed_area_mm2"] = round(surface_mm2, 3)
        result["density_per_mm2"] = round(noyaux / surface_mm2) if surface_mm2 else 0
        result["mean_area_um2"] = (
            round(float(np.mean(aires)) * pixel_size**2, 1) if aires else None
        )
    return result
