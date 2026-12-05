/**
 * Frise d'avancement des étapes.
 *
 * Encode trois états distincts — validée, en cours, verrouillée — pour que
 * le pathologiste voie d'un coup d'œil où en est le dossier et pourquoi une
 * étape n'est pas encore accessible.
 *
 * Les étapes déjà atteintes sont cliquables : c'est le seul moyen simple de
 * revenir corriger une saisie sans dérouler tout le parcours à l'envers.
 *
 * L'état n'est jamais porté par la seule couleur (un pastillage vert/gris
 * serait illisible pour un daltonien) : une coche, un point central ou un
 * anneau vide l'indiquent aussi, et l'infobulle l'énonce en toutes lettres.
 */

import CheckIcon from "@mui/icons-material/Check";

import type { WorkflowState } from "../workflowApi";

interface WorkflowStepperProps {
  state: WorkflowState;
  /** Ouvre une étape déjà accessible. */
  onSelect?: (stepId: string) => void;
  disabled?: boolean;
}

export default function WorkflowStepper({
  state,
  onSelect,
  disabled = false,
}: WorkflowStepperProps) {
  const last = state.steps.length - 1;
  return (
    <ol className="mb-5 flex items-start" aria-label="Avancement du dossier">
      {state.steps.map((step, index) => {
        const isValidated = step.validated_at !== null;
        const isCurrent = step.step === state.current_step;
        const isReachable = step.position <= state.max_reached_position;
        const isLocked = !isReachable;
        const canOpen = Boolean(onSelect) && isReachable && !isCurrent && !disabled;
        const nextReached = index < last && state.steps[index + 1].position <= state.max_reached_position;

        // Pastilles reliées (planche 05) : coche pleine pour une étape
        // validée, anneau à point central pour l'étape en cours, anneau vide
        // pour une étape à venir. La forme porte l'état, pas seulement la
        // couleur.
        const dot = isValidated
          ? "border-accent bg-accent text-white"
          : isCurrent
            ? "border-accent bg-surface"
            : isLocked
              ? "border-line-strong bg-surface"
              : "border-accent/60 bg-surface";

        return (
          <li key={step.step} className="relative flex-1">
            {/* Trait vers l'étape suivante */}
            {index < last && (
              <span
                aria-hidden="true"
                className={`absolute left-1/2 top-[11px] h-[2px] w-full ${nextReached ? "bg-accent" : "bg-line"}`}
              />
            )}
            <button
              type="button"
              onClick={canOpen ? () => onSelect?.(step.step) : undefined}
              disabled={!canOpen}
              aria-current={isCurrent ? "step" : undefined}
              title={
                isLocked
                  ? "Validez les étapes précédentes pour accéder à celle-ci"
                  : isCurrent
                    ? "Étape en cours"
                    : "Ouvrir cette étape"
              }
              className={`relative flex w-full flex-col items-center rounded-lg px-1 pb-1 text-center ${
                canOpen ? "cursor-pointer hover:bg-raised" : "cursor-default"
              }`}
            >
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${dot}`}
                aria-hidden="true"
              >
                {isValidated ? (
                  <CheckIcon sx={{ fontSize: 14 }} />
                ) : isCurrent ? (
                  <span className="h-2 w-2 rounded-full bg-accent" />
                ) : null}
              </span>
              <span
                className={`mt-2 block w-full truncate text-[12px] ${
                  isCurrent ? "font-semibold text-ink" : isLocked ? "text-faint" : "text-muted"
                }`}
              >
                {step.label}
              </span>
              {isValidated && step.validated_by && (
                <span className="block w-full truncate text-[11px] text-faint">{step.validated_by}</span>
              )}
              <span className="sr-only">
                {isValidated ? " (validée)" : isCurrent ? " (en cours)" : isLocked ? " (verrouillée)" : ""}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
