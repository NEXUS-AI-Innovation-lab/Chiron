/** Initiales et teinte des avatars (voir Avatar.tsx). */

/** Initiales : première lettre des deux premiers mots, en capitales. */
export function initialsOf(name: string): string {
  const words = name
    .replace(/^(dr|pr)\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}

/** Teinte stable (1 à 6) calculée à partir du nom. */
export function toneOf(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (hash % 6) + 1;
}
