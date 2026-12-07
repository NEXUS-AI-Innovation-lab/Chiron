/** Indicateurs de la file (story US-035), calculés sur les dossiers chargés. */

import type { Patient } from "../../services/api";

export interface Indicator {
  value: number;
  label: string;
}

export function indicatorsOf(patients: Patient[]): Indicator[] {
  const running = patients.filter((patient) => patient.progress?.step && !patient.progress.completed).length;
  const validated = patients.filter((patient) => patient.progress?.completed).length;
  const toStart = patients.filter((patient) => !patient.progress?.step).length;
  return [
    { value: patients.length, label: `dossier${patients.length > 1 ? "s" : ""} suivi${patients.length > 1 ? "s" : ""}` },
    { value: toStart, label: "à démarrer" },
    { value: running, label: `analyse${running > 1 ? "s" : ""} en cours` },
    { value: validated, label: `validé${validated > 1 ? "s" : ""}` },
  ];
}
