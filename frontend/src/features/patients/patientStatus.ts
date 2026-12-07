/**
 * Lecture de l'état d'un dossier patient, à partir des seules données
 * renvoyées par le backend. Rien n'est inventé : sans analyse ouverte, le
 * dossier est « à démarrer », quelle que soit son ancienneté.
 */

import { WORKFLOW_STEPS } from "../workflow/steps";
import type { StepState } from "../../components/ui/StepTrack";
import type { Biopsy, Patient } from "../../services/api";

export type StatusTone = "accent" | "warn" | "danger" | "muted" | "ink";

export interface PatientStatus {
  /** États des 4 étapes, pour la frise. */
  steps: StepState[];
  /** Phrase courte sous le nom (« Préparation en cours »). */
  label: string;
  tone: StatusTone;
  /** Libellé court pour la vue tableau (« Préparation », « Validé »). */
  short: string;
}

export const slideCount = (patient: Patient) => patient.biopsies?.length ?? 0;
/** Nom lisible d'une lame : le fichier importé, sans dossier ni extension. */
export const slideName = (biopsy: Biopsy) =>
  (biopsy.image_url.split("/").pop() ?? biopsy.image_url).replace(/\.dzi$/i, "");
/** État de la dernière analyse IA, pour la file (US-131) ; `null` sans analyse à signaler. */
export function aiAnalysisLabel(patient: Patient): string | null {
  const job = patient.ai_analysis;
  switch (job?.status) {
    case "en_attente":
      return "Analyse IA en attente";
    case "en_cours":
      return `Analyse IA en cours · ${job.percent} %`;
    case "terminee":
      return "Analyse IA terminée";
    case "interrompue":
      return "Analyse IA interrompue";
    case "echouee":
      return "Analyse IA en échec";
    default:
      return null;
  }
}

/** Une analyse IA du dossier tourne encore sur le serveur. */
export const aiRunning = (patient: Patient) =>
  patient.ai_analysis?.status === "en_attente" || patient.ai_analysis?.status === "en_cours";

export const examCount = (patient: Patient) => patient.radiology_studies?.length ?? 0;
export const hasImaging = (patient: Patient) => slideCount(patient) + examCount(patient) > 0;

export function statusOf(patient: Patient): PatientStatus {
  const progress = patient.progress;
  const position = progress?.step
    ? WORKFLOW_STEPS.findIndex((step) => step.id === progress.step)
    : -1;

  if (progress?.completed) {
    return { steps: ["done", "done", "done", "done"], label: "Diagnostic validé", tone: "accent", short: "Validé" };
  }

  // Avis demandé à un confrère (US-100) : l'étape en cours attend sa réponse.
  if (patient.review_status === "en_attente") {
    const at = Math.max(position, 0);
    const steps = WORKFLOW_STEPS.map((_, index): StepState =>
      index < at ? "done" : index === at ? "waiting" : "upcoming",
    );
    const who = patient.reviewer?.display_name;
    return { steps, label: who ? `Avis attendu de ${who}` : "Avis attendu", tone: "warn", short: "Avis attendu" };
  }

  if (position >= 0) {
    const steps = WORKFLOW_STEPS.map((_, index): StepState =>
      index < position ? "done" : index === position ? "current" : "upcoming",
    );
    const step = WORKFLOW_STEPS[position].label;
    return { steps, label: `${step} en cours`, tone: "accent", short: step };
  }

  // Aucune analyse ouverte : la première étape reste à saisir.
  const steps: StepState[] = ["current", "upcoming", "upcoming", "upcoming"];
  return hasImaging(patient)
    ? { steps, label: "Analyse à démarrer", tone: "ink", short: "À démarrer" }
    : { steps, label: "Imagerie à importer", tone: "muted", short: "À démarrer" };
}

/** Classe de couleur du texte pour une tonalité. */
export const toneText: Record<StatusTone, string> = {
  accent: "text-accent-text",
  warn: "text-warn-text",
  danger: "text-danger-text",
  muted: "text-muted",
  ink: "text-ink",
};

/** « 2 lames », « 1 radio » : pluriels écrits en toutes lettres. */
export const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`;

/**
 * Rang d'avancement, pour trier : 0 sans analyse, 1 à 4 selon l'étape en
 * cours, 5 quand le diagnostic est validé.
 */
export function progressRank(patient: Patient): number {
  const progress = patient.progress;
  if (progress?.completed) return WORKFLOW_STEPS.length + 1;
  if (!progress?.step) return 0;
  return WORKFLOW_STEPS.findIndex((step) => step.id === progress.step) + 1;
}

/** « 2 lames, 1 radio », ou « Aucune ». */
export function imagingSummary(patient: Patient): string {
  const parts = [];
  if (slideCount(patient)) parts.push(plural(slideCount(patient), "lame"));
  if (examCount(patient)) parts.push(plural(examCount(patient), "radio"));
  return parts.length ? parts.join(", ") : "Aucune";
}
