/**
 * Analyses IA en arrière-plan (US-131).
 *
 * Le serveur met l'analyse en file et répond aussitôt ; le navigateur suit
 * ensuite son avancement. Fermer l'onglet n'arrête rien.
 */

import axios from "axios";

import { API_URL } from "../../services/http";

export type AnalysisStatus =
  | "en_attente"
  | "en_cours"
  | "terminee"
  | "echouee"
  | "annulee"
  | "interrompue";

export type AnalysisScope = "zone" | "lame";

export interface AnalysisRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Nombre de noyaux d'une tuile analysée, pour la carte de densité. */
export interface DensityCell {
  x: number;
  y: number;
  w: number;
  h: number;
  count: number;
}

/** Mesures sur les noyaux : jamais une probabilité de cancer. */
export interface AnalysisResult {
  scope: AnalysisScope;
  region: AnalysisRegion;
  tiles_analysed: number;
  nuclei: number;
  pixel_size_um: number | null;
  density_per_mpx: number;
  mean_area_px: number | null;
  analysed_area_mm2?: number;
  density_per_mm2?: number;
  mean_area_um2?: number | null;
  grid: DensityCell[];
  /**
   * Contour de chaque noyau, à plat : [x0, y0, x1, y1…] dans le repère de la
   * lame. Absents s'ils sont trop nombreux pour être affichés.
   */
  contours?: number[][] | null;
  /** Centres des noyaux, dans les analyses antérieures aux contours. */
  points?: [number, number][] | null;
  /** Absente des analyses antérieures au modèle tumoral. */
  tumeur?: TumorMap;
}

/** Zone suspecte : cases contiguës au-dessus du seuil de dépistage (US-090). */
export interface TumorZone {
  nom: string;
  /** « a_verifier » : les modèles de l'ensemble divergent sur cette zone. */
  statut: "suspecte" | "a_verifier";
  cases: number;
  proba_moy: number;
  proba_max: number;
  incertitude: number;
  surface_mm2: number;
  bbox: AnalysisRegion;
  /** [colonne, ligne] des cases de la zone, sur la grille de la carte. */
  cellules?: [number, number][];
}

/**
 * Carte de chaleur du modèle tumoral (Phikon-v2 et tête entraînée) :
 * une probabilité calibrée par case de tissu. Modèle de recherche, usage
 * non clinique. `erreur` seul : le modèle n'a pas pu tourner.
 */
export interface TumorMap {
  erreur: string | null;
  modele?: string;
  encodeur?: string;
  pas_px?: number;
  pas_um?: number;
  /** La lame ne déclare pas sa taille de pixel : 0,5 µm supposé. */
  mpp_suppose?: boolean;
  origine?: { x: number; y: number };
  seuils?: { depistage: number; alerte_forte?: number };
  /** [colonne, ligne, probabilité, incertitude] */
  cases?: [number, number, number, number][];
  zones?: TumorZone[];
  petites_zones?: number;
}

export interface AnalysisJob {
  id: number;
  patient_id: number;
  biopsy_id: number;
  scope: AnalysisScope;
  region: AnalysisRegion | null;
  status: AnalysisStatus;
  percent: number;
  message: string | null;
  result: AnalysisResult | null;
  created_by: string | null;
  created_by_id: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export const isActive = (job: AnalysisJob | null | undefined) =>
  job?.status === "en_attente" || job?.status === "en_cours";

export async function startAnalysis(
  patientId: number,
  biopsyId: number,
  scope: AnalysisScope,
  region: AnalysisRegion | null,
): Promise<AnalysisJob> {
  const response = await axios.post<AnalysisJob>(`${API_URL}/patients/${patientId}/analyses`, {
    biopsy_id: biopsyId,
    scope,
    region,
  });
  return response.data;
}

/** Analyses d'une lame du dossier, la plus récente en premier. */
export async function listAnalyses(patientId: number, biopsyId: number): Promise<AnalysisJob[]> {
  const response = await axios.get<AnalysisJob[]>(`${API_URL}/patients/${patientId}/analyses`, {
    params: { biopsy_id: biopsyId },
  });
  return response.data;
}

export async function getAnalysis(jobId: number): Promise<AnalysisJob> {
  const response = await axios.get<AnalysisJob>(`${API_URL}/analyses/${jobId}`);
  return response.data;
}

export async function cancelAnalysis(jobId: number): Promise<AnalysisJob> {
  const response = await axios.post<AnalysisJob>(`${API_URL}/analyses/${jobId}/cancel`);
  return response.data;
}

/**
 * Noyaux à dessiner sur la lame, à plat : un contour [x0, y0, x1, y1…], ou
 * pour les analyses antérieures aux contours, le seul centre [x, y].
 * `null` pour une analyse de toute la lame (trop de noyaux : carte de densité).
 */
export function aiNucleiOutlines(result: AnalysisResult): number[][] | null {
  if (result.scope !== "zone") return null;
  return result.contours ?? result.points ?? null;
}

/** Vrai si l'analyse porte une carte tumorale affichable. */
export const hasTumorMap = (result: AnalysisResult | null | undefined) =>
  Boolean(result?.tumeur?.cases && result.tumeur.cases.length > 0);

/**
 * Couleur d'une probabilité, du violet sombre (faible) au jaune (forte),
 * à la manière de la palette « inferno » du notebook.
 */
const INFERNO: [number, number, number][] = [
  [0, 0, 4],
  [87, 16, 110],
  [188, 55, 84],
  [249, 142, 9],
  [252, 255, 164],
];

export function tumorColor(probability: number): string {
  const t = Math.min(1, Math.max(0, probability)) * (INFERNO.length - 1);
  const i = Math.min(INFERNO.length - 2, Math.floor(t));
  const f = t - i;
  const [r, g, b] = INFERNO[i].map((c, k) => Math.round(c + (INFERNO[i + 1][k] - c) * f));
  return `rgb(${r}, ${g}, ${b})`;
}

/** Dégradé CSS de la légende, assorti à `tumorColor`. */
export const TUMOR_GRADIENT = `linear-gradient(to right, ${INFERNO.map(
  ([r, g, b], k) => `rgb(${r}, ${g}, ${b}) ${(k / (INFERNO.length - 1)) * 100}%`,
).join(", ")})`;
