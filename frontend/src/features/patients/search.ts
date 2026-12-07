/**
 * Recherche dans la file (US-025) : par nom ou numéro de dossier, sans tenir
 * compte des majuscules ni des accents (« amelie » trouve « Amélie »).
 */

import type { Patient } from "../../services/api";

export function normalize(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/** Chaque mot saisi doit se retrouver dans le nom ou le numéro de dossier. */
export function matchesQuery(patient: Patient, query: string): boolean {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = normalize(`${patient.name} ${patient.folder_id}`);
  return words.every((word) => haystack.includes(word));
}
