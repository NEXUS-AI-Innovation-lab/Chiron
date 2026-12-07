/**
 * Dernière activité d'un dossier (US-028) : « il y a 2 h », et repérage des
 * dossiers qui dorment, sans activité depuis une semaine et non validés.
 */

import type { Patient } from "../../services/api";

/** Au-delà, un dossier non validé est signalé comme endormi. */
export const DORMANT_DAYS = 7;

const DAY = 86_400_000;
const relative = new Intl.RelativeTimeFormat("fr", { numeric: "auto", style: "short" });

export function activityTime(patient: Patient): number | null {
  if (!patient.last_activity) return null;
  const time = Date.parse(patient.last_activity);
  return Number.isNaN(time) ? null : time;
}

/** « à l'instant », « il y a 2 h », « hier », « il y a 9 j ». */
export function relativeActivity(patient: Patient, now = Date.now()): string | null {
  const time = activityTime(patient);
  if (time === null) return null;
  const minutes = Math.round((now - time) / 60_000);
  if (minutes < 1) return "à l’instant";
  if (minutes < 60) return relative.format(-minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return relative.format(-hours, "hour");
  return relative.format(-Math.round(hours / 24), "day");
}

export function dormantDays(patient: Patient, now = Date.now()): number | null {
  const time = activityTime(patient);
  if (time === null || patient.progress?.completed) return null;
  const days = Math.floor((now - time) / DAY);
  return days >= DORMANT_DAYS ? days : null;
}

export type QueueSort = "defaut" | "recente" | "ancienne" | "nom_az" | "nom_za" | "avancement";

export const QUEUE_SORTS: { id: QueueSort; label: string }[] = [
  { id: "defaut", label: "Urgents d’abord" },
  { id: "recente", label: "Activité la plus récente" },
  { id: "ancienne", label: "Activité la plus ancienne" },
  { id: "nom_az", label: "Nom, de A à Z" },
  { id: "nom_za", label: "Nom, de Z à A" },
  { id: "avancement", label: "Avancement, le moins avancé d’abord" },
];

export const QUEUE_SORT_IDS = QUEUE_SORTS.map((sort) => sort.id);
