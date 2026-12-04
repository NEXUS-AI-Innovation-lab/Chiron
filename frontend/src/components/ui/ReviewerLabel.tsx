/** Relecteur d'un dossier, ou « Non assigné » (US-127). */

import type { Practitioner } from "../../services/api";
import Avatar from "./Avatar";

export default function ReviewerLabel({ reviewer, size = 24 }: { reviewer?: Practitioner | null; size?: number }) {
  if (!reviewer) return <span className="text-[13px] text-faint">Non assigné</span>;
  return (
    <span className="inline-flex min-w-0 items-center gap-2 text-[13px] text-ink">
      <Avatar name={reviewer.display_name} size={size} />
      <span className="truncate">{reviewer.display_name}</span>
    </span>
  );
}
