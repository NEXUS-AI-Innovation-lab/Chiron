/**
 * Bouton à menu de choix unique (« Relecteur : tous ▾ »). Les entrées sont
 * des `menuitemradio` : le choix courant est annoncé aux lecteurs d'écran.
 * Échap ferme le menu et rend le focus au bouton.
 */

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import CheckIcon from "@mui/icons-material/Check";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";

export interface Choice {
  id: string;
  label: string;
  icon?: ReactNode;
}

interface ChoiceMenuProps {
  /** Texte du bouton, préfixe compris (« Relecteur : tous »). */
  label: ReactNode;
  /** Nom accessible du menu. */
  title: string;
  choices: Choice[];
  value: string;
  onChange: (id: string) => void;
  /** Bouton en état actif (un filtre autre que « tous » est choisi). */
  active?: boolean;
  /** Côté d'ouverture du menu. */
  align?: "left" | "right";
}

export default function ChoiceMenu({
  label,
  title,
  choices,
  value,
  onChange,
  active = false,
  align = "left",
}: ChoiceMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-pressed={active}
        className="wg-filter pr-3"
      >
        {label}
        <KeyboardArrowDownIcon sx={{ fontSize: 18 }} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={title}
          className={`absolute ${align === "right" ? "right-0" : "left-0"} top-[calc(100%+6px)] z-30 max-h-80 w-64 overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-[var(--wg-shadow-pop)]`}
        >
          {choices.map((choice) => (
            <button
              key={choice.id}
              type="button"
              role="menuitemradio"
              aria-checked={choice.id === value}
              onClick={() => {
                onChange(choice.id);
                setOpen(false);
                buttonRef.current?.focus();
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-ink hover:bg-raised"
            >
              {choice.icon && <span className="flex shrink-0">{choice.icon}</span>}
              <span className="min-w-0 flex-1 truncate">{choice.label}</span>
              {choice.id === value && <CheckIcon sx={{ fontSize: 18 }} className="text-accent-text" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
