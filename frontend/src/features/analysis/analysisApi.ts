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
