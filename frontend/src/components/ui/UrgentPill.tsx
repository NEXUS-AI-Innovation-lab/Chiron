/**
 * Pastille « Urgent » d'un dossier (US-024). Le mot est toujours écrit :
 * l'urgence ne repose jamais sur la seule couleur.
 */

import PriorityHighIcon from "@mui/icons-material/PriorityHigh";

export default function UrgentPill() {
  return (
    <span className="inline-flex h-[22px] shrink-0 items-center gap-0.5 rounded-full bg-danger-soft pl-1.5 pr-2.5 text-[12px] font-bold text-danger-text">
      <PriorityHighIcon sx={{ fontSize: 14 }} />
      Urgent
    </span>
  );
}
