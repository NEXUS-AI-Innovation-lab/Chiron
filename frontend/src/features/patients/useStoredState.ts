/**
 * État React mémorisé dans localStorage : la file rouvre la vue, le filtre ou
 * le tri choisis la dernière fois.
 */

import { useEffect, useState } from "react";

export function useStoredState<T extends string>(key: string, initial: T, allowed: readonly T[]) {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key) as T | null;
      return stored && allowed.includes(stored) ? stored : initial;
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* stockage indisponible : le choix vaut pour la session */
    }
  }, [key, value]);

  return [value, setValue] as const;
}
