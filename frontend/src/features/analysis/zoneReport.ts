/**
 * Formulations partagées d'une zone suspecte (US-090) : rapport entre deux
 * mesures, et phrase versée au compte rendu.
 */

import type { TumorMap, TumorZone } from "./analysisApi";
import { percent } from "./analysisApi";

const fmt = (value: number, digits = 0) =>
  value.toLocaleString("fr-FR", { maximumFractionDigits: digits, minimumFractionDigits: digits });

/** « ×1,7 » si la zone dépasse la référence, « ÷2,7 » sinon, « comparable » à 5 % près. */
export function ratioChip(zone: number, reference: number) {
  const ratio = zone / reference;
  if (Math.abs(ratio - 1) < 0.05) return "comparable";
  return ratio >= 1 ? `×${fmt(ratio, 1)}` : `÷${fmt(1 / ratio, 1)}`;
}

/** Phrase ajoutée aux observations microscopiques du compte rendu. */
export function zoneReportLine(zone: TumorZone, map: TumorMap) {
  const name = zone.petite ? "Petite zone" : `Zone ${zone.nom}`;
  const parts = [
    `probabilité calibrée ${percent(zone.proba_moy)} ± ${Math.round(zone.incertitude * 100)}`,
    `${fmt(zone.surface_mm2, 3)} mm²`,
  ];
  const ex = zone.explication;
  const size = ex?.zone.aire_um2 && ex.reference.aire_um2 ? ratioChip(ex.zone.aire_um2, ex.reference.aire_um2) : null;
  if (ex && size && size !== "comparable") {
    parts.push(
      `noyaux ${size} en taille par rapport au tissu non suspect`,
    );
  }
  const model = (map.encodeur ?? "modèle tumoral").split("/").pop();
  return `${name} signalée par l'analyse IA (${model}, modèle de recherche) : ${parts.join(", ")}.`;
}
