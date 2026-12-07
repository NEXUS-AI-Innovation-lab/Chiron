/**
 * Bande d'indicateurs au pied de la file (planche 02, story US-035).
 *
 * Uniquement des comptes tirés des dossiers réellement chargés : aucun
 * taux de « cas sains » ni de « cas critiques » qui ne serait pas écrit en
 * base. Chaque chiffre est suivi de son libellé, pas d'une simple couleur.
 */

import type { Indicator } from "./indicators";

export default function IndicatorStrip({ indicators }: { indicators: Indicator[] }) {
  return (
    <section
      aria-label="Indicateurs de suivi"
      className="mt-10 flex flex-wrap items-baseline gap-x-8 gap-y-2 border-t border-line pt-5 text-[14px]"
    >
      <h2 className="font-semibold text-muted">Vue d'ensemble</h2>
      {indicators.map((indicator) => (
        <p key={indicator.label} className="flex items-baseline gap-2 text-muted">
          <span className="font-bold text-ink">{indicator.value}</span> {indicator.label}
        </p>
      ))}
    </section>
  );
}
