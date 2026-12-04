/**
 * Carte d'état de la file (planche 13) : file vide, recherche sans
 * résultat, erreur. Une pastille d'icône, un titre, une phrase qui dit quoi
 * faire, puis les actions.
 */

import type { ReactNode } from "react";

interface StateCardProps {
  icon: ReactNode;
  tone?: "accent" | "danger" | "muted";
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  /** Détail technique discret (code d'erreur, heure). */
  footnote?: ReactNode;
  role?: "status" | "alert";
}

const TONES = {
  accent: "bg-accent-soft text-accent-text",
  danger: "bg-danger-soft text-danger-text",
  muted: "bg-raised text-muted",
};

export default function StateCard({ icon, tone = "accent", title, children, actions, footnote, role = "status" }: StateCardProps) {
  return (
    <div className="wg-card px-6 py-14 text-center" role={role}>
      <span className={`mx-auto mb-5 flex h-[84px] w-[84px] items-center justify-center rounded-full ${TONES[tone]}`}>
        {icon}
      </span>
      <h2 className="wg-h2 mb-2">{title}</h2>
      <p className="mx-auto mb-6 max-w-[380px] text-[14px] leading-relaxed text-muted">{children}</p>
      {actions && <div className="flex flex-wrap items-center justify-center gap-3">{actions}</div>}
      {footnote && (
        <p className="mx-auto mt-4 text-[12px] text-faint">
          <span className="wg-id">{footnote}</span>
        </p>
      )}
    </div>
  );
}
