/**
 * Dernière analyse IA d'une lame, suivie tant qu'elle tourne (US-131).
 *
 * Rouvrir la lame retrouve l'analyse là où le serveur en est : la barre de
 * progression reprend, elle ne repart pas de zéro.
 */

import { useCallback, useEffect, useState } from "react";
import axios from "axios";

import {
  cancelAnalysis,
  getAnalysis,
  isActive,
  listAnalyses,
  startAnalysis,
  type AnalysisJob,
  type AnalysisRegion,
  type AnalysisScope,
} from "./analysisApi";

/** Intervalle de suivi d'une analyse en cours. */
const POLL_MS = 2000;

export interface UseAnalysisResult {
  job: AnalysisJob | null;
  /** Requête en cours (lancement, annulation). */
  busy: boolean;
  error: string | null;
  start: (scope: AnalysisScope, region: AnalysisRegion | null) => Promise<void>;
  cancel: () => Promise<void>;
  /** Remplace l'analyse affichée (après un avis sur une zone, par exemple). */
  replace: (job: AnalysisJob) => void;
}

const detail = (cause: unknown, fallback: string) =>
  axios.isAxiosError(cause) && typeof cause.response?.data?.detail === "string"
    ? cause.response.data.detail
    : fallback;

export function useAnalysis(patientId: number | null, biopsyId: number | null): UseAnalysisResult {
  // L'analyse est rangée avec la lame qu'elle concerne : changer de lame
  // n'affiche jamais le résultat de la précédente.
  const [entry, setEntry] = useState<{ biopsyId: number; job: AnalysisJob | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const job = entry && entry.biopsyId === biopsyId ? entry.job : null;

  useEffect(() => {
    if (!patientId || !biopsyId) return;
    let active = true;
    listAnalyses(patientId, biopsyId)
      .then((jobs) => active && setEntry({ biopsyId, job: jobs[0] ?? null }))
      .catch(() => active && setError("Impossible de lire les analyses de cette lame."));
    return () => {
      active = false;
    };
  }, [patientId, biopsyId]);

  const running = isActive(job);
  const jobId = job?.id;
  useEffect(() => {
    if (!running || !jobId || !biopsyId) return;
    const timer = window.setInterval(() => {
      getAnalysis(jobId)
        .then((fresh) => setEntry({ biopsyId, job: fresh }))
        .catch(() => undefined); // coupure passagère : on réessaie au prochain tour
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [running, jobId, biopsyId]);

  const start = useCallback(
    async (scope: AnalysisScope, region: AnalysisRegion | null) => {
      if (!patientId || !biopsyId) return;
      setBusy(true);
      setError(null);
      try {
        const created = await startAnalysis(patientId, biopsyId, scope, region);
        setEntry({ biopsyId, job: created });
      } catch (cause) {
        setError(detail(cause, "L'analyse n'a pas pu être lancée."));
      } finally {
        setBusy(false);
      }
    },
    [patientId, biopsyId],
  );

  const cancel = useCallback(async () => {
    if (!job || !biopsyId) return;
    setBusy(true);
    setError(null);
    try {
      setEntry({ biopsyId, job: await cancelAnalysis(job.id) });
    } catch (cause) {
      setError(detail(cause, "L'analyse n'a pas pu être annulée."));
    } finally {
      setBusy(false);
    }
  }, [job, biopsyId]);

  const replace = useCallback(
    (fresh: AnalysisJob) => setEntry({ biopsyId: fresh.biopsy_id, job: fresh }),
    [],
  );

  return { job, busy, error, start, cancel, replace };
}
