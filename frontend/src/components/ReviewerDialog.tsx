/**
 * Choix du relecteur d'un dossier (US-127).
 *
 * Liste les praticiens qui se sont déjà connectés ; « Non assigné » retire
 * le relecteur actuel.
 */

import { useState } from "react";
import CloseIcon from "@mui/icons-material/Close";

import Avatar from "./ui/Avatar";
import { usePractitioners } from "../features/patients/usePractitioners";

interface ReviewerDialogProps {
  /** Ce qui est concerné : un nom de patient, ou « 3 dossiers ». */
  subtitle: string;
  /** Relecteur actuel, présélectionné ; `null` si aucun ou s'ils diffèrent. */
  currentId: string | null;
  onClose: () => void;
  /** Enregistre le choix ; `null` retire le relecteur. */
  onSave: (reviewerId: string | null) => Promise<void>;
  /**
   * « relecteur » : assigner ou retirer (US-127) ; « avis » : demander l'avis
   * d'un confrère, qui ne peut être ni personne ni soi-même (US-100).
   */
  mode?: "relecteur" | "avis";
  /** Praticien à exclure de la liste (l'utilisateur, pour une demande d'avis). */
  excludeId?: string;
}

export default function ReviewerDialog({
  subtitle,
  currentId,
  onClose,
  onSave,
  mode = "relecteur",
  excludeId,
}: ReviewerDialogProps) {
  const { practitioners: all, failed } = usePractitioners();
  const practitioners = all?.filter((p) => p.id !== excludeId) ?? null;
  const asking = mode === "avis";
  const [choice, setChoice] = useState<string | null>(asking && currentId === excludeId ? null : currentId);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await onSave(choice);
    } finally {
      setSaving(false);
    }
  };

  const option = (id: string | null, label: string, detail?: string | null) => (
    <label
      key={id ?? "aucun"}
      className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3 ${
        choice === id ? "border-accent bg-accent-soft" : "border-line hover:border-line-strong"
      }`}
    >
      <input
        type="radio"
        name="relecteur"
        checked={choice === id}
        onChange={() => setChoice(id)}
        className="h-4 w-4 shrink-0 accent-[var(--wg-accent)]"
      />
      {id ? (
        <Avatar name={label} size={32} />
      ) : (
        <span className="h-8 w-8 shrink-0 rounded-full border-2 border-dashed border-line-strong" />
      )}
      <span className="min-w-0">
        <span className="block truncate text-[14px] font-semibold text-ink">{label}</span>
        {detail && <span className="block truncate text-[12px] text-muted">{detail}</span>}
      </span>
    </label>
  );

  return (
    <div className="wg-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="titre-relecteur">
      <div className="wg-modal max-w-md">
        <div className="wg-modal-head">
          <div className="min-w-0">
            <h2 id="titre-relecteur" className="wg-modal-title">
              {asking ? "Demander un avis" : "Relecteur du dossier"}
            </h2>
            <p className="truncate text-[13px] text-muted">
              {asking ? `${subtitle} · le confrère choisi devient relecteur` : subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="wg-btn wg-btn-quiet wg-btn-icon wg-btn-sm"
            title="Fermer"
            aria-label="Fermer"
          >
            <CloseIcon fontSize="small" />
          </button>
        </div>

        <div className="wg-modal-body max-h-[50vh] space-y-2 overflow-y-auto">
          {failed ? (
            <p className="wg-note wg-note-danger">La liste des praticiens n’a pas pu être chargée.</p>
          ) : practitioners === null ? (
            <p className="py-6 text-center text-[13px] text-muted">Chargement des praticiens…</p>
          ) : (
            <>
              {!asking && option(null, "Non assigné", "Personne n’est chargé de relire ce dossier")}
              {practitioners.map((p) => option(p.id, p.display_name, p.profession))}
              {practitioners.length <= (asking ? 0 : 1) && (
                <p className="px-1 pt-2 text-[12px] text-muted">
                  Un praticien apparaît ici après sa première connexion à Chiron.
                </p>
              )}
            </>
          )}
        </div>

        <div className="wg-modal-foot">
          <button type="button" onClick={onClose} className="wg-btn wg-btn-secondary">
            Annuler
          </button>
          <button
            type="button"
            onClick={save}
            disabled={
              saving ||
              failed ||
              practitioners === null ||
              (asking ? choice === null : choice === currentId)
            }
            className="wg-btn wg-btn-primary"
          >
            {saving ? "Enregistrement…" : asking ? "Demander l’avis" : "Enregistrer"}
          </button>
        </div>
      </div>
    </div>
  );
}
