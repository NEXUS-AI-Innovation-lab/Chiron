/**
 * Cadre commun des écrans de navigation : barre supérieure + contenu.
 *
 * Barre blanche de la charte Chiron (planches 02 et 03, story US-126) :
 * marque écrite à gauche, onglets en pilule, puis à droite le thème et
 * l'identité du praticien connecté, avec la déconnexion dans son menu.
 *
 * Volontairement ABSENT des deux visionneuses (lame et radiologie) : pendant
 * la manipulation d'une image médicale, l'écran doit être entièrement dédié à
 * l'image. Ces pages portent leur propre retour libellé vers la file.
 */

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";

import DarkModeOutlinedIcon from "@mui/icons-material/DarkModeOutlined";
import LightModeOutlinedIcon from "@mui/icons-material/LightModeOutlined";
import LogoutIcon from "@mui/icons-material/Logout";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";

import { useTheme } from "../features/theme/themeContext";
import { useAuth } from "../features/auth/authContext";
import Avatar from "./ui/Avatar";
import Wordmark from "./ui/Wordmark";

interface AppShellProps {
  /**
   * Titre de page optionnel. Les écrans qui composent leur propre en-tête
   * (bandeau de la file) ne le passent pas.
   */
  title?: string;
  /** Actions de l'en-tête optionnel, alignées à droite du titre. */
  actions?: ReactNode;
  children: ReactNode;
}

/**
 * Onglets de la barre. Seuls les écrans qui EXISTENT y figurent : la maquette
 * montre aussi « Patients », « Imagerie » et « Avis demandés », qui n'ont pas
 * encore d'écran. Un onglet qui ne mène nulle part serait un mensonge.
 */
const TABS = [{ to: "/dashboard", label: "Ma file" }];

export default function AppShell({ title, actions, children }: AppShellProps) {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { profile, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const name = profile?.displayName ?? "Utilisateur";

  // Le menu se ferme au clic extérieur et à la touche Échap.
  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    await signOut();
    navigate("/login");
  };

  const themeLabel = theme === "dark" ? "Passer en thème clair" : "Passer en thème sombre";

  return (
    <div className="min-h-screen bg-canvas">
      {/* ---------- Barre supérieure ---------- */}
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center gap-8 px-4 md:px-10">
          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            className="rounded-full px-1"
            title="Revenir à ma file"
          >
            <Wordmark />
          </button>

          <nav aria-label="Navigation principale" className="flex items-center gap-1">
            {TABS.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `inline-flex h-10 items-center rounded-full px-4 text-[15px] font-semibold ${
                    isActive ? "bg-accent-soft text-accent-text" : "text-muted hover:text-ink"
                  }`
                }
              >
                {tab.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-line text-muted hover:border-line-strong hover:text-ink"
              title={themeLabel}
              aria-label={themeLabel}
            >
              {theme === "dark" ? (
                <LightModeOutlinedIcon sx={{ fontSize: 20 }} />
              ) : (
                <DarkModeOutlinedIcon sx={{ fontSize: 20 }} />
              )}
            </button>

            {/* Identité : l'utilisateur doit voir sous quel nom il signe ses
                annotations, c'est une exigence de traçabilité médicale. */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="flex items-center gap-3 rounded-full py-1 pl-1 pr-2 hover:bg-raised"
              >
                <Avatar name={name} size={38} variant="navy" />
                <span className="hidden text-left leading-tight sm:block">
                  <span className="block text-[14px] font-bold text-ink">{name}</span>
                  {profile?.profession && (
                    <span className="block text-[12px] text-muted">{profile.profession}</span>
                  )}
                </span>
                <KeyboardArrowDownIcon sx={{ fontSize: 20 }} className="text-faint" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-[calc(100%+8px)] z-40 w-56 rounded-2xl border border-line bg-surface p-1.5 shadow-[var(--wg-shadow-pop)]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-ink hover:bg-raised"
                  >
                    <LogoutIcon sx={{ fontSize: 18 }} className="text-muted" />
                    Se déconnecter
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ---------- En-tête de page (optionnel) ---------- */}
      {title && (
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-3 px-4 pt-8 md:px-10">
          <h1 className="wg-h1">{title}</h1>
          {actions && <div className="ml-auto flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}

      <main className="mx-auto max-w-[1440px] px-4 py-6 md:px-10">{children}</main>
    </div>
  );
}
