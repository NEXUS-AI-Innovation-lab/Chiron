/**
 * Pastille ronde aux initiales (patient, praticien).
 *
 * La teinte est tirée du nom : un même patient garde la même couleur d'un
 * écran à l'autre, ce qui aide à le repérer dans une longue file. La couleur
 * reste décorative : le nom est toujours écrit à côté.
 */

import { initialsOf, toneOf } from "./avatarTone";

interface AvatarProps {
  name: string;
  /** Diamètre en pixels. */
  size?: number;
  /** « navy » : praticien connecté (planche 00, avatar RO). */
  variant?: "tone" | "navy";
  className?: string;
}

export default function Avatar({ name, size = 40, variant = "tone", className = "" }: AvatarProps) {
  const tone = toneOf(name);
  const style =
    variant === "navy"
      ? { background: "var(--wg-hero)", color: "var(--wg-hero-ink)" }
      : { background: `var(--wg-tone-${tone}-bg)`, color: `var(--wg-tone-${tone}-ink)` };

  return (
    <span
      aria-hidden="true"
      className={`wg-avatar ${className}`}
      style={{ ...style, width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {initialsOf(name) || "?"}
    </span>
  );
}
