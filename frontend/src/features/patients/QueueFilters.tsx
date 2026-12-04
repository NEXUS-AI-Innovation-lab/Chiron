/**
 * Barre de filtres de la file (US-022) : statut du dossier, relecteur, et
 * un bouton pour tout effacer dès qu'un filtre est actif.
 */

import CloseIcon from "@mui/icons-material/Close";

import ChoiceMenu from "../../components/ui/ChoiceMenu";
import Avatar from "../../components/ui/Avatar";
import { STATUS_FILTERS, type ReviewerFilter, type StatusFilter } from "./filters";
import { usePractitioners } from "./usePractitioners";

interface QueueFiltersProps {
  status: StatusFilter;
  onStatus: (status: StatusFilter) => void;
  /** `null` pendant le chargement : un « 0 » serait faux (US-019). */
  counts: Record<StatusFilter, number> | null;
  reviewer: ReviewerFilter;
  onReviewer: (reviewer: ReviewerFilter) => void;
  myId?: string;
  /** Un filtre ou une recherche est actif : affiche « Effacer les filtres ». */
  filtered: boolean;
  onClear: () => void;
}

export default function QueueFilters({
  status,
  onStatus,
  counts,
  reviewer,
  onReviewer,
  myId,
  filtered,
  onClear,
}: QueueFiltersProps) {
  const { practitioners } = usePractitioners();
  const others = (practitioners ?? []).filter((p) => p.id !== myId);

  const choices = [
    { id: "tous", label: "Tous les relecteurs" },
    { id: "moi", label: "Moi" },
    { id: "aucun", label: "Non assigné" },
    ...others.map((p) => ({ id: p.id, label: p.display_name, icon: <Avatar name={p.display_name} size={22} /> })),
  ];
  const current =
    reviewer === "tous"
      ? "tous"
      : reviewer === "moi"
        ? "moi"
        : reviewer === "aucun"
          ? "non assigné"
          : (others.find((p) => p.id === reviewer)?.display_name ?? "…");

  return (
    <div className="mr-auto flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Filtrer par statut" className="flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((filter) => (
          <button
            key={filter.id}
            type="button"
            className="wg-filter"
            aria-pressed={status === filter.id}
            onClick={() => onStatus(filter.id)}
          >
            {filter.label} {counts && <span className="wg-filter-count">{counts[filter.id]}</span>}
          </button>
        ))}
      </div>

      <ChoiceMenu
        title="Filtrer par relecteur"
        label={
          <>
            Relecteur : <strong className="font-semibold">{current}</strong>
          </>
        }
        choices={choices}
        value={reviewer}
        onChange={onReviewer}
        active={reviewer !== "tous"}
      />

      {filtered && (
        <button type="button" onClick={onClear} className="wg-btn wg-btn-quiet wg-btn-sm">
          <CloseIcon sx={{ fontSize: 16 }} /> Effacer les filtres
        </button>
      )}
    </div>
  );
}
