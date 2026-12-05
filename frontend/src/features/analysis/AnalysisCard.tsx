/**
 * Carte « Analyse IA » du panneau de la visionneuse (planche 05, US-131).
 *
 * Deux périmètres : la zone affichée, ou toute la lame (le fond blanc est
 * ignoré). L'analyse tourne sur le serveur : la carte suit son avancement
 * et peut l'annuler. Le résultat réunit une mesure des noyaux (InstanSeg,
 * sans interprétation) et la carte du modèle tumoral (US-090) : des zones
 * suspectes et leur probabilité, issues d'un modèle de recherche.
 */

import SmartToyIcon from "@mui/icons-material/SmartToy";

import type {
  AnalysisJob,
  AnalysisRegion,
  AnalysisResult,
  AnalysisScope,
  TumorMap,
} from "./analysisApi";
import { isActive } from "./analysisApi";

interface AnalysisCardProps {
  job: AnalysisJob | null;
  busy: boolean;
  error: string | null;
  /** Lame inconnue (ouverte sans son dossier) : pas d'analyse possible. */
  disabled: boolean;
  /** L'utilisateur connecté a lancé l'analyse affichée. */
  mine: boolean;
  onStart: (scope: AnalysisScope) => void;
  onCancel: () => void;
  /** Recadre la lame sur une zone suspecte. */
  onFocusZone: (region: AnalysisRegion) => void;
}

const STATUS_LABEL: Record<AnalysisJob["status"], string> = {
  en_attente: "En attente",
  en_cours: "En cours",
  terminee: "Terminée",
  echouee: "Échec",
  annulee: "Annulée",
  interrompue: "Interrompue",
};

const fmt = (value: number) => value.toLocaleString("fr-FR");

function Result({ result }: { result: AnalysisResult }) {
  if (result.tiles_analysed === 0) {
    return (
      <p className="text-[13px] text-muted">
        Aucun tissu détecté dans {result.scope === "zone" ? "cette zone" : "cette lame"} : rien à
        analyser.
      </p>
    );
  }
  const rows: [string, string][] = [["Noyaux détectés", fmt(result.nuclei)]];
  if (result.density_per_mm2 !== undefined) {
    rows.push(["Densité", `${fmt(result.density_per_mm2)} noyaux / mm²`]);
  } else {
    rows.push(["Densité", `${fmt(result.density_per_mpx)} noyaux / Mpx`]);
  }
  if (result.mean_area_um2) rows.push(["Taille moyenne", `${fmt(result.mean_area_um2)} µm²`]);
  else if (result.mean_area_px) rows.push(["Taille moyenne", `${fmt(result.mean_area_px)} px²`]);
  if (result.analysed_area_mm2 !== undefined) {
    rows.push(["Tissu analysé", `${fmt(result.analysed_area_mm2)} mm²`]);
  }
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted">{label}</dt>
          <dd className="text-right font-semibold text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const pct = (value: number) => `${Math.round(value * 100)} %`;

/** Zones suspectes de la carte tumorale, de la plus marquée à la moins marquée. */
function TumorZones({ map, onFocus }: { map: TumorMap; onFocus: (region: AnalysisRegion) => void }) {
  if (!map.cases) {
    return (
      <p className="text-[12px] text-muted">
        Carte tumorale indisponible : {map.erreur ?? "le modèle n'a pas tourné"}.
      </p>
    );
  }
  const zones = map.zones ?? [];
  return (
    <>
      {zones.length === 0 ? (
        <p className="text-[13px] text-muted">
          Aucune zone au-dessus du seuil de {pct(map.seuils?.depistage ?? 0.5)} sur{" "}
          {map.cases.length.toLocaleString("fr-FR")} cases de tissu.
        </p>
      ) : (
        <ul className="space-y-1" aria-label="Zones suspectes">
          {zones.map((zone) => (
            <li key={zone.nom}>
              <button
                type="button"
                onClick={() => onFocus(zone.bbox)}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-raised"
                title="Recadrer la lame sur cette zone"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#22d3ee] text-[12px] font-bold text-ink">
                  {zone.nom}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-ink">
                    {pct(zone.proba_moy)}
                    {zone.statut === "a_verifier" && (
                      <span className="ml-2 text-[12px] font-medium text-warn-text">à vérifier</span>
                    )}
                  </span>
                  <span className="block text-[12px] text-muted">
                    {zone.surface_mm2.toLocaleString("fr-FR")} mm² · max {pct(zone.proba_max)} · ±{" "}
                    {pct(zone.incertitude)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {map.erreur && <p className="wg-note wg-note-danger mt-2">{map.erreur}</p>}
      {map.mpp_suppose && (
        <p className="mt-2 text-[11px] text-muted">
          La lame ne déclare pas sa résolution : 0,5 µm par pixel supposé.
        </p>
      )}
    </>
  );
}

export default function AnalysisCard({
  job,
  busy,
  error,
  disabled,
  mine,
  onStart,
  onCancel,
  onFocusZone,
}: AnalysisCardProps) {
  const running = isActive(job);
  const scopeLabel = job?.scope === "lame" ? "toute la lame" : "la zone affichée";

  return (
    <section
      aria-labelledby="carte-analyse-ia"
      className="mb-5 rounded-2xl border border-line bg-surface p-4 shadow-[var(--wg-shadow-card)]"
    >
      <h3 id="carte-analyse-ia" className="wg-panel-section mb-3 flex items-center gap-2">
        <SmartToyIcon sx={{ fontSize: 18 }} className="text-accent-text" /> Analyse IA
        {job && (
          <span className="ml-auto text-[12px] font-medium text-muted">
            {STATUS_LABEL[job.status]}
          </span>
        )}
      </h3>

      {running && job && (
        <>
          <p className="mb-2 text-[13px] text-muted">
            Analyse de {scopeLabel}, lancée par {job.created_by ?? "un confrère"}. Elle continue sur
            le serveur si vous quittez la page.
          </p>
          <div className="flex items-center gap-3">
            <div
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised"
              role="progressbar"
              aria-label="Avancement de l'analyse IA"
              aria-valuenow={job.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuetext={`${job.percent} % · ${job.message ?? ""}`}
            >
              <div className="h-full bg-accent transition-all" style={{ width: `${job.percent}%` }} />
            </div>
            <span className="w-11 shrink-0 text-right text-[13px] font-bold text-ink">
              {job.percent} %
            </span>
          </div>
          <p className="mt-1.5 text-[12px] text-muted" aria-live="polite">
            {job.message}
          </p>
          {mine && (
            <button
              type="button"
              onClick={onCancel}
              disabled={busy || job.message === "Arrêt demandé"}
              className="wg-btn wg-btn-secondary wg-btn-sm mt-3"
            >
              Annuler l'analyse
            </button>
          )}
        </>
      )}

      {job?.status === "terminee" && job.result && (
        <>
          <p className="mb-3 text-[12px] text-muted">
            Analyse de {scopeLabel} par {job.created_by ?? "un confrère"}.
          </p>
          <Result result={job.result} />
          {job.result.tumeur && job.result.tiles_analysed > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <h4 className="mb-2 text-[13px] font-semibold text-ink">Zones suspectes</h4>
              <TumorZones map={job.result.tumeur} onFocus={onFocusZone} />
            </div>
          )}
        </>
      )}

      {job && ["echouee", "annulee", "interrompue"].includes(job.status) && (
        <p className="mb-1 text-[13px] text-muted">
          {job.status === "interrompue"
            ? "Le serveur a redémarré pendant le calcul. Relancez l'analyse."
            : job.status === "annulee"
              ? "Analyse annulée."
              : job.message}
        </p>
      )}

      {error && <p className="wg-note wg-note-danger mt-3">{error}</p>}

      {!running && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onStart("zone")}
            disabled={busy || disabled}
            className="wg-btn wg-btn-primary wg-btn-sm"
          >
            {job ? "Relancer sur la zone affichée" : "Analyser la zone affichée"}
          </button>
          <button
            type="button"
            onClick={() => onStart("lame")}
            disabled={busy || disabled}
            className="wg-btn wg-btn-secondary wg-btn-sm"
          >
            {job ? "Relancer sur toute la lame" : "Analyser toute la lame"}
          </button>
        </div>
      )}

      <p className="mt-3 text-[11px] leading-snug text-faint">
        Noyaux détectés par InstanSeg ; zones suspectes estimées par un modèle de recherche
        (Phikon-v2). Usage non clinique : une aide à la lecture, pas un diagnostic.
      </p>
    </section>
  );
}
