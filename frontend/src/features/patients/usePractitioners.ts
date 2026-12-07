/**
 * Liste des praticiens (relecteurs possibles, US-127), chargée une fois et
 * partagée par toutes les lignes de la file.
 */

import { useEffect, useState } from "react";
import { getPractitioners, type Practitioner } from "../../services/api";

let cache: Promise<Practitioner[]> | null = null;

export function usePractitioners(enabled = true) {
  const [practitioners, setPractitioners] = useState<Practitioner[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    cache ??= getPractitioners();
    cache
      .then((list) => alive && setPractitioners(list))
      .catch(() => {
        cache = null; // nouvel essai à la prochaine ouverture
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [enabled]);

  return { practitioners, failed };
}
