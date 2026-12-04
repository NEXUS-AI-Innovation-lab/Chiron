/**
 * Champ de recherche de la file (US-025). La touche « / » y place le
 * curseur depuis n'importe où dans la page, Échap le vide.
 */

import { useEffect, useRef } from "react";
import SearchIcon from "@mui/icons-material/Search";
import CloseIcon from "@mui/icons-material/Close";

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export default function SearchField({ value, onChange, className = "" }: SearchFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = target.closest("input, textarea, select, [contenteditable='true']");
      if (event.key === "/" && !typing) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div role="search" className={`relative ${className}`}>
      <SearchIcon
        sx={{ fontSize: 20 }}
        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-faint"
      />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            onChange("");
          }
        }}
        placeholder="Rechercher un patient ou un n° de dossier"
        aria-label="Rechercher un patient par nom ou numéro de dossier"
        className="h-12 w-full rounded-full border border-line bg-surface pl-11 pr-20 text-[15px] text-ink placeholder:text-faint focus:border-accent focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
          aria-label="Effacer la recherche"
          title="Effacer la recherche"
          className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-raised hover:text-ink"
        >
          <CloseIcon sx={{ fontSize: 18 }} />
        </button>
      ) : (
        <kbd
          aria-hidden="true"
          className="absolute right-4 top-1/2 -translate-y-1/2 rounded-md border border-line px-1.5 text-[12px] font-semibold text-faint"
        >
          /
        </kbd>
      )}
    </div>
  );
}
