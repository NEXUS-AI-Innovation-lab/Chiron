/**
 * Menu « … » d'une ligne : regroupe les actions secondaires d'un dossier
 * pour que la ligne ne montre qu'UNE action principale.
 *
 * Clavier : Entrée ou Espace ouvrent, Échap ferme et rend le focus au bouton.
 */

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import MoreHorizIcon from "@mui/icons-material/MoreHoriz";

export interface ActionItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  /** Action destructive : texte rouge. */
  danger?: boolean;
  disabled?: boolean;
  /** Trait de séparation au-dessus de l'entrée. */
  separated?: boolean;
}

interface ActionMenuProps {
  items: ActionItem[];
  /** Nom accessible du bouton (« Actions pour Amélie Fontaine »). */
  label: string;
}

export default function ActionMenu({ items, label }: ActionMenuProps) {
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
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        className="flex h-9 w-9 items-center justify-center rounded-full text-faint hover:bg-raised hover:text-ink"
      >
        <MoreHorizIcon sx={{ fontSize: 20 }} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+6px)] z-30 w-64 rounded-2xl border border-line bg-surface p-1.5 shadow-[var(--wg-shadow-pop)]"
        >
          {items.map((item) => (
            <div key={item.label}>
              {item.separated && <div className="mx-2 my-1 h-px bg-line" />}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium disabled:cursor-not-allowed disabled:opacity-45 ${
                  item.danger ? "text-danger-text hover:bg-danger-soft" : "text-ink hover:bg-raised"
                }`}
              >
                {item.icon && <span className="flex text-current opacity-80">{item.icon}</span>}
                {item.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
