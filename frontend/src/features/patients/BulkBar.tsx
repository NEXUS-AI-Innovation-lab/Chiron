/**
 * Actions groupées sur les dossiers cochés (US-031) : barre sombre en tête
 * du tableau. Chaque dossier est traité à part : si certains échouent, le
 * message les nomme un par un, avec la raison donnée par le serveur.
 */

import { useState } from "react";
import axios from "axios";
import CloseIcon from "@mui/icons-material/Close";
import PriorityHighIcon from "@mui/icons-material/PriorityHigh";
import PersonOutlineIcon from "@mui/icons-material/PersonOutline";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";

import { deletePatient, updatePatient, type Patient } from "../../services/api";
import ReviewerDialog from "../../components/ReviewerDialog";
import { plural } from "./patientStatus";

interface BulkBarProps {
  selection: Patient[];
  onClear: () => void;
  /** Dossiers modifiés avec succès, à remplacer dans la file. */
  onUpdated: (patients: Patient[]) => void;
  /** Des dossiers ont été supprimés : la file se recharge. */
  onDeleted: () => void;
}

type Outcome = { tone: "accent" | "danger"; text: string };

const reason = (cause: unknown) =>
  axios.isAxiosError(cause) && typeof cause.response?.data?.detail === "string"
    ? cause.response.data.detail
    : "serveur injoignable";

export default function BulkBar({ selection, onClear, onUpdated, onDeleted }: BulkBarProps) {
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [askReviewer, setAskReviewer] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const count = selection.length;
  const allUrgent = selection.every((patient) => patient.urgent);
  const reviewers = new Set(selection.map((patient) => patient.reviewer?.id ?? null));
  const sharedReviewer = reviewers.size === 1 ? [...reviewers][0] : null;

  /**
   * Applique `action` à chaque dossier, sans s'arrêter au premier échec.
   * Renvoie les dossiers réussis ; les échecs sont décrits dans `outcome`.
   */
  const run = async <T,>(action: (patient: Patient) => Promise<T>, success: (done: number) => string) => {
    setBusy(true);
    setOutcome(null);
    const results = await Promise.allSettled(selection.map(action));
    const done = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
    const failures = results.flatMap((result, index) =>
      result.status === "rejected" ? [`${selection[index].name} (${reason(result.reason)})`] : [],
    );
    setOutcome(
      failures.length
        ? {
            tone: "danger",
            text:
              `${done.length ? `${success(done.length)} ` : ""}` +
              `${failures.length > 1 ? "Ces dossiers n’ont" : "Ce dossier n’a"} pas pu être traité${failures.length > 1 ? "s" : ""} : ${failures.join(" ; ")}.`,
          }
        : { tone: "accent", text: success(done.length) },
    );
    setBusy(false);
    return { done, failed: failures.length };
  };

  const setUrgent = async (urgent: boolean) => {
    const { done } = await run(
      (patient) => updatePatient(patient.id, { urgent }),
      (n) => `${plural(n, "dossier")} ${urgent ? "signalé" : "retiré"}${n > 1 ? "s" : ""}${urgent ? " urgent" + (n > 1 ? "s" : "") : " des urgences"}.`,
    );
    onUpdated(done);
  };

  const setReviewer = async (reviewerId: string | null) => {
    setAskReviewer(false);
    const { done } = await run(
      (patient) => updatePatient(patient.id, { reviewer_id: reviewerId }),
      (n) => `Relecteur ${reviewerId ? "assigné" : "retiré"} sur ${plural(n, "dossier")}.`,
    );
    onUpdated(done);
  };

  const remove = async () => {
    setConfirmDelete(false);
    const { done, failed } = await run(
      (patient) => deletePatient(patient.id),
      (n) => `${plural(n, "dossier")} supprimé${n > 1 ? "s" : ""}.`,
    );
    if (done.length) onDeleted();
    if (!failed) onClear();
  };

  const heroButton =
    "wg-btn wg-btn-sm border border-white/25 text-hero-ink hover:bg-white/10 disabled:opacity-50";

  return (
    <>
      {count > 0 && (
        <div
          role="region"
          aria-label="Actions sur la sélection"
          className="flex flex-wrap items-center gap-2 bg-hero px-6 py-3 text-hero-ink"
        >
          <p className="mr-2 text-[14px] font-bold" aria-live="polite">
            {plural(count, "dossier")} sélectionné{count > 1 ? "s" : ""}
          </p>
          <button type="button" disabled={busy} onClick={() => setUrgent(!allUrgent)} className={heroButton}>
            <PriorityHighIcon sx={{ fontSize: 16 }} /> {allUrgent ? "Retirer l’urgence" : "Signaler urgent"}
          </button>
          <button type="button" disabled={busy} onClick={() => setAskReviewer(true)} className={heroButton}>
            <PersonOutlineIcon sx={{ fontSize: 16 }} /> Assigner un relecteur
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
            className="wg-btn wg-btn-sm border border-white/25 text-[#ffb4b4] hover:bg-white/10 disabled:opacity-50"
          >
            <DeleteOutlineIcon sx={{ fontSize: 16 }} /> Supprimer
          </button>
          {busy && <span className="text-[13px] text-hero-muted">Traitement en cours…</span>}
          <button
            type="button"
            onClick={onClear}
            className="ml-auto inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] font-semibold text-hero-muted hover:text-hero-ink"
          >
            <CloseIcon sx={{ fontSize: 16 }} /> Désélectionner
          </button>
        </div>
      )}

      {outcome && (
        <div className={`wg-note ${outcome.tone === "danger" ? "wg-note-danger" : "wg-note-accent"} mx-6 mt-3`} role="status">
          <p className="flex-1">{outcome.text}</p>
          <button type="button" onClick={() => setOutcome(null)} className="shrink-0 font-semibold" aria-label="Masquer le message">
            ✕
          </button>
        </div>
      )}

      {askReviewer && (
        <ReviewerDialog
          subtitle={plural(count, "dossier")}
          currentId={sharedReviewer}
          onClose={() => setAskReviewer(false)}
          onSave={setReviewer}
        />
      )}

      {confirmDelete && (
        <div className="wg-modal-backdrop" style={{ zIndex: 60 }} role="dialog" aria-modal="true" aria-labelledby="titre-suppression">
          <div className="wg-modal max-w-sm">
            <div className="wg-modal-body">
              <h2 id="titre-suppression" className="wg-modal-title">
                Supprimer {plural(count, "dossier")} ?
              </h2>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">
                Leurs lames, extractions, annotations et avancements seront définitivement supprimés. Les
                études DICOM restent dans Orthanc.
              </p>
              <ul className="mt-3 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 text-[13px] text-ink">
                {selection.map((patient) => (
                  <li key={patient.id}>{patient.name}</li>
                ))}
              </ul>
            </div>
            <div className="wg-modal-foot">
              <button type="button" onClick={() => setConfirmDelete(false)} className="wg-btn wg-btn-secondary">
                Annuler
              </button>
              <button type="button" onClick={remove} autoFocus className="wg-btn wg-btn-danger">
                Supprimer définitivement
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
