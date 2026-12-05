/**
 * Carte « Analyse IA » du panneau de la visionneuse (planche 05).
 *
 * Deux périmètres : la zone affichée, ou toute la lame (le fond blanc est
 * ignoré). L'analyse tourne sur le serveur : la carte suit son avancement
 * et peut l'annuler (US-131). Terminée, elle liste les zones suspectes du
 * modèle tumoral avec « % ± incertitude » et mène à l'explication de
 * chacune (US-090). Sans carte tumorale (analyse ancienne, modèle
 * injoignable), elle présente les mesures des noyaux.
 */

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import RemoveRedEyeOutlinedIcon from "@mui/icons-material/RemoveRedEyeOutlined";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";

import type { AnalysisJob, AnalysisResult, AnalysisScope, TumorMap, TumorZone } from "./analysisApi";
import { isActive, namedZones, percent, zoneBadge, zoneTitle } from "./analysisApi";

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
  /** Recadre la lame sur une zone. */
  onFocusZone: (zone: TumorZone) => void;
  /** Ouvre l'explication d'une zone (planche 14). */
  onExplainZone: (zone: TumorZone) => void;
}

const STATUS_LABEL: Record<AnalysisJob["status"], string> = {
  en_attente: "En attente",
  en_cours: "En cours",
  terminee: "Terminée",
  echouee: "Échec",
  annulee: "Annulée",
  interrompue: "Interrompue",
};

const fmt = (value: number, digits = 0) =>
  value.toLocaleString("fr-FR", { maximumFractionDigits: digits });

/** « Phikon-v2 · 19 organes » : l'encodeur et l'étendue de l'entraînement. */
function modelLabel(map: TumorMap) {
  const encoder = (map.encodeur ?? "").split("/").pop()?.replace("phikon", "Phikon") || "Modèle";
  const organs = (map.sources ?? []).join(" ").match(/(\d+)\s*organes/);
  return organs ? `${encoder} · ${organs[1]} organes` : encoder;
}

/** Comparaison courte des noyaux d'une zone, pour sa ligne de liste. */
function zoneHint(zone: TumorZone) {
  const surface = `${fmt(zone.surface_mm2, 3)} mm²`;
  if (zone.petite) return `${surface} · trop petite pour conclure`;
  const ex = zone.explication;
  if (ex?.zone.aire_um2 && ex.reference.aire_um2) {
    const ratio = ex.zone.aire_um2 / ex.reference.aire_um2;
    if (ratio >= 1.1) return `${surface} · noyaux ${fmt(ratio, 1)}× plus grands`;
    if (ratio <= 0.9) return `${surface} · noyaux ${fmt(1 / ratio, 1)}× plus petits`;
    return `${surface} · noyaux de taille habituelle`;
  }
  if (zone.statut === "a_verifier") return `${surface} · les modèles divergent`;
  return surface;
}

/** Pastille « 97 % ± 2 », rouge pour une zone suspecte, ambre à vérifier. */
export function ZonePercent({ zone }: { zone: TumorZone }) {
  const tone =
    zone.statut === "suspecte" ? "bg-danger-soft text-danger-text" : "bg-warn-soft text-warn-text";
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-bold ${tone}`}>
      {percent(zone.proba_moy)} ± {Math.round(zone.incertitude * 100)}
    </span>
  );
}

/** Lettre de la zone dans un disque, comme sur la lame. */
export function ZoneDot({ zone }: { zone: TumorZone }) {
  const tone = zone.statut === "suspecte" ? "bg-danger text-white" : "bg-warn text-[#241703]";
  return (
    <span
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${tone}`}
      aria-hidden="true"
    >
      {zoneBadge(zone)}
    </span>
  );
}

function TumorSummary({
  map,
  onFocus,
  onExplain,
}: {
  map: TumorMap;
  onFocus: (zone: TumorZone) => void;
  onExplain: (zone: TumorZone) => void;
}) {
  const zones = map.zones ?? [];
  const first = namedZones(map)[0] ?? zones[0];
  const depistage = map.seuils?.depistage ?? 0.5;
  return (
    <>
      <p className="mb-3 text-[13px] text-muted">
        {fmt(map.cases?.length ?? 0)} cases de {fmt(map.pas_um ?? 0)} µm · échelle{" "}
        {map.mpp_suppose ? "supposée" : "lue"} : {fmt(map.mpp ?? 0.5, 2)} µm/px
      </p>

      {zones.length === 0 ? (
        <p className="mb-3 text-[13px] text-ink">
          Aucune zone au-dessus du seuil de dépistage ({percent(depistage)}).
        </p>
      ) : (
        <ul className="mb-3 space-y-2.5" aria-label="Zones suspectes">
          {zones.map((zone) => {
            const discarded = zone.avis?.valeur === "faux_positif";
            return (
              <li key={zone.nom} className={`flex items-center gap-3 ${discarded ? "opacity-50" : ""}`}>
                <ZoneDot zone={zone} />
                <button
                  type="button"
                  onClick={() => onExplain(zone)}
                  className="min-w-0 flex-1 text-left"
                  title="Voir l'explication de cette zone"
                >
                  <span className="block truncate text-[14px] font-medium text-ink">
                    {zoneTitle(zone)}
                    {zone.avis && (
                      <span className="ml-2 text-[12px] font-semibold text-muted">
                        {discarded ? "faux positif" : "retenue"}
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-[12px] text-muted">{zoneHint(zone)}</span>
                </button>
                <ZonePercent zone={zone} />
                <button
                  type="button"
                  onClick={() => onFocus(zone)}
                  className="shrink-0 rounded-full p-1 text-muted hover:bg-raised hover:text-ink"
                  title="Voir la zone sur la lame"
                  aria-label={`Voir ${zoneTitle(zone)} sur la lame`}
                >
                  <RemoveRedEyeOutlinedIcon sx={{ fontSize: 18 }} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mb-3 rounded-xl bg-canvas px-3 py-2.5 text-[12px] leading-snug text-muted">
        Seuils calibrés : dépistage {percent(depistage)}
        {map.seuils?.alerte_forte !== undefined && <> · alerte forte {percent(map.seuils.alerte_forte)}</>}.
        Le « ± » mesure le désaccord entre 5 modèles.
      </p>
      <p className="mb-3 flex gap-2 rounded-xl bg-warn-soft px-3 py-2.5 text-[12px] leading-snug text-warn-text">
        <WarningAmberRoundedIcon sx={{ fontSize: 16 }} className="mt-px shrink-0" />
        Aide au diagnostic : les pourcentages sont calibrés mais ne remplacent pas votre lecture.
        Modèle de recherche, usage non clinique.
      </p>
      {map.erreur && <p className="wg-note wg-note-danger mb-3">{map.erreur}</p>}
      {first && (
        <button
          type="button"
          onClick={() => onExplain(first)}
          className="flex items-center gap-1.5 text-[13px] font-semibold text-accent-text hover:underline"
        >
          Voir l'explication {first.petite ? "de la petite zone" : `de la zone ${first.nom}`}
          <ArrowForwardIcon sx={{ fontSize: 16 }} />
        </button>
      )}
    </>
  );
}

/** Mesures des noyaux, pour une analyse sans carte tumorale. */
function NucleiResult({ result }: { result: AnalysisResult }) {
  const rows: [string, string][] = [["Noyaux détectés", fmt(result.nuclei)]];
  if (result.density_per_mm2 !== undefined) {
    rows.push(["Densité", `${fmt(result.density_per_mm2)} noyaux / mm²`]);
  } else {
    rows.push(["Densité", `${fmt(result.density_per_mpx)} noyaux / Mpx`]);
  }
  if (result.mean_area_um2) rows.push(["Taille moyenne", `${fmt(result.mean_area_um2, 1)} µm²`]);
  else if (result.mean_area_px) rows.push(["Taille moyenne", `${fmt(result.mean_area_px, 1)} px²`]);
  if (result.analysed_area_mm2 !== undefined) {
    rows.push(["Tissu analysé", `${fmt(result.analysed_area_mm2, 3)} mm²`]);
  }
  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="text-right font-semibold text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      {result.tumeur?.erreur && (
        <p className="mt-3 text-[12px] text-muted">
          Carte tumorale indisponible : {result.tumeur.erreur}.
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
  onExplainZone,
}: AnalysisCardProps) {
  const running = isActive(job);
  const scopeLabel = job?.scope === "lame" ? "toute la lame" : "la zone affichée";
  const result = job?.status === "terminee" ? job.result : null;
  const map = result?.tumeur?.cases ? result.tumeur : null;

  return (
    <section
      aria-labelledby="carte-analyse-ia"
      className="mb-5 rounded-2xl border border-line bg-surface p-4 shadow-[var(--wg-shadow-card)]"
    >
      <h3 id="carte-analyse-ia" className="mb-1.5 flex items-baseline gap-2">
        <span className="text-[16px] font-bold text-ink">Analyse IA</span>
        <span className="ml-auto text-[12px] text-muted">
          {map ? modelLabel(map) : job ? STATUS_LABEL[job.status] : ""}
        </span>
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

      {result && result.tiles_analysed === 0 && (
        <p className="text-[13px] text-muted">
          Aucun tissu détecté dans {result.scope === "zone" ? "cette zone" : "cette lame"} : rien à
          analyser.
        </p>
      )}
      {result && result.tiles_analysed > 0 && map && (
        <TumorSummary map={map} onFocus={onFocusZone} onExplain={onExplainZone} />
      )}
      {result && result.tiles_analysed > 0 && !map && <NucleiResult result={result} />}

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

      {!running && !job && (
        <p className="mb-1 text-[13px] text-muted">
          Détecte les noyaux (InstanSeg) et estime, case par case, la probabilité de tissu
          tumoral (Phikon-v2).
        </p>
      )}
      {!running && (
        <div className={`flex flex-wrap gap-2 ${job ? "mt-4 border-t border-line pt-3" : "mt-3"}`}>
          <button
            type="button"
            onClick={() => onStart("zone")}
            disabled={busy || disabled}
            className={`wg-btn wg-btn-sm ${job ? "wg-btn-secondary" : "wg-btn-primary"}`}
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
    </section>
  );
}
