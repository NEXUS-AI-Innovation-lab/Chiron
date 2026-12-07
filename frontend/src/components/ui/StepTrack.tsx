/**
 * Frise des 4 étapes du dossier (Prélèvement → Diagnostic), planche 00.
 *
 * Quatre états, jamais portés par la seule couleur :
 *   fait     : pastille verte pleine avec une coche ;
 *   en cours : anneau vert avec un point ;
 *   attente  : pastille ambrée avec une horloge (un avis est attendu) ;
 *   à venir  : anneau gris vide.
 * Le libellé de l'étape en cours est en gras, et l'ensemble est résumé en
 * toutes lettres pour les lecteurs d'écran.
 */

import CheckIcon from "@mui/icons-material/Check";
import ScheduleIcon from "@mui/icons-material/Schedule";

import { WORKFLOW_STEPS } from "../../features/workflow/steps";

export type StepState = "done" | "current" | "waiting" | "upcoming";

interface StepTrackProps {
  states: StepState[];
  /** « full » : libellés sous les pastilles ; « compact » : pastilles seules. */
  variant?: "full" | "compact";
  className?: string;
}

const STATE_WORDS: Record<StepState, string> = {
  done: "validée",
  current: "en cours",
  waiting: "en attente d'un avis",
  upcoming: "à venir",
};

function Dot({ state, size }: { state: StepState; size: number }) {
  const icon = Math.round(size * 0.62);
  if (state === "done") {
    return (
      <span
        className="flex shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink"
        style={{ width: size, height: size }}
      >
        <CheckIcon sx={{ fontSize: icon }} />
      </span>
    );
  }
  if (state === "current") {
    return (
      <span
        className="flex shrink-0 items-center justify-center rounded-full border-2 border-accent bg-surface"
        style={{ width: size, height: size }}
      >
        <span className="rounded-full bg-accent" style={{ width: size * 0.38, height: size * 0.38 }} />
      </span>
    );
  }
  if (state === "waiting") {
    return (
      <span
        className="flex shrink-0 items-center justify-center rounded-full border-2 border-warn bg-warn-soft text-warn-text"
        style={{ width: size, height: size }}
      >
        <ScheduleIcon sx={{ fontSize: icon - 2 }} />
      </span>
    );
  }
  return (
    <span
      className="block shrink-0 rounded-full border-2 border-line-strong bg-surface"
      style={{ width: size, height: size }}
    />
  );
}

export default function StepTrack({ states, variant = "full", className = "" }: StepTrackProps) {
  const summary = WORKFLOW_STEPS.map((step, index) => `${step.label} ${STATE_WORDS[states[index]]}`).join(", ");

  if (variant === "compact") {
    return (
      <span role="img" aria-label={summary} className={`inline-flex items-center ${className}`}>
        {states.map((state, index) => (
          <span key={index} className="flex items-center">
            {index > 0 && (
              <span
                className={`h-[2px] w-2 ${state === "done" || states[index - 1] === "done" ? "bg-accent" : "bg-line-strong"}`}
              />
            )}
            <Dot state={state} size={18} />
          </span>
        ))}
      </span>
    );
  }

  return (
    <ol aria-label={summary} className={`grid grid-cols-4 ${className}`}>
      {WORKFLOW_STEPS.map((step, index) => {
        const state = states[index];
        // Le trait qui MÈNE à une étape est vert si l'étape précédente est faite.
        const lineIn = index > 0 && states[index - 1] === "done";
        return (
          <li key={step.id} className="relative flex flex-col items-center gap-2" aria-hidden="true">
            {index > 0 && (
              <span
                className={`absolute right-1/2 top-[11px] h-[2px] w-full -translate-y-1/2 ${lineIn ? "bg-accent" : "bg-line"}`}
              />
            )}
            <span className="relative z-[1]">
              <Dot state={state} size={22} />
            </span>
            <span
              className={`whitespace-nowrap text-[13px] ${
                state === "current"
                  ? "font-bold text-ink"
                  : state === "waiting"
                    ? "font-semibold text-warn-text"
                    : state === "done"
                      ? "font-medium text-ink"
                      : "text-faint"
              }`}
            >
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
