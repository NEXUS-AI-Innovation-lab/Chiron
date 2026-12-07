/**
 * Filtres de la file (US-022) : par statut du dossier et par relecteur.
 * Les statuts sont ceux des indicateurs (US-035), déduits des données réelles.
 */

import type { Patient } from "../../services/api";

export type StatusFilter = "tous" | "a_demarrer" | "en_cours" | "avis" | "valides" | "urgents";

export const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: "tous", label: "Tous" },
  { id: "a_demarrer", label: "À démarrer" },
  { id: "en_cours", label: "En cours" },
  { id: "avis", label: "Avis attendus" },
  { id: "valides", label: "Validés" },
  { id: "urgents", label: "Urgents" },
];

export const STATUS_FILTER_IDS = STATUS_FILTERS.map((filter) => filter.id);

export function matchesStatus(patient: Patient, filter: StatusFilter): boolean {
  const progress = patient.progress;
  switch (filter) {
    case "a_demarrer":
      return !progress?.step;
    case "en_cours":
      return Boolean(progress?.step) && !progress?.completed;
    case "avis":
      return patient.review_status === "en_attente";
    case "valides":
      return Boolean(progress?.completed);
    case "urgents":
      return Boolean(patient.urgent);
    default:
      return true;
  }
}

/** « tous », « moi », « aucun » (non assigné) ou l'identifiant d'un praticien. */
export type ReviewerFilter = string;

export function matchesReviewer(patient: Patient, filter: ReviewerFilter, myId?: string): boolean {
  if (filter === "tous") return true;
  if (filter === "aucun") return !patient.reviewer;
  const id = filter === "moi" ? myId : filter;
  return patient.reviewer?.id === id;
}
