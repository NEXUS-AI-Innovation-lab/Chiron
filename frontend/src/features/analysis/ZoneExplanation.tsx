/**
 * Explication d'une zone suspecte (planche 14, US-090).
 *
 * La probabilité vient du modèle tumoral ; l'explication, des noyaux
 * détectés par InstanSeg dans la zone, comparés à ceux du tissu non
 * suspect de la même lame. Comparer à la même lame neutralise les
 * différences de coloration et de scanner d'un laboratoire à l'autre.
 */

import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";

import type { NucleiMeasures, TumorMap, TumorZone } from "./analysisApi";
import { percent } from "./analysisApi";
import { ratioChip } from "./zoneReport";

const fmt = (value: number, digits = 0) =>
  value.toLocaleString("fr-FR", { maximumFractionDigits: digits, minimumFractionDigits: digits });

/** Accord des 5 modèles, d'après l'écart-type de leurs probabilités. */
function agreement(zone: TumorZone, limit: number) {
  if (zone.petite) return "zone trop petite pour conclure";
  if (zone.incertitude <= 0.1) return "les 5 modèles sont d'accord";
  if (zone.incertitude <= limit) return "les 5 modèles divergent un peu";
  return "les 5 modèles divergent : à vérifier";
}

/** Barre des seuils : la position de la zone entre 0 et 100 %. */
function ThresholdBar({ value, screening, alert }: { value: number; screening: number; alert?: number }) {
  const marks = [screening, ...(alert !== undefined ? [alert] : [])];
  return (
    <div className="mt-4">
      {alert !== undefined && (
        <div className="relative mb-2 h-4 text-[11px] text-muted">
          <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${alert * 100}%` }}>
            alerte forte {percent(alert)}
          </span>
        </div>
      )}
      <div
        className="relative h-1.5 rounded-full"
        style={{ background: "linear-gradient(to right, #2e3c55, #d9a24f 50%, #c94b4b)" }}
        role="img"
        aria-label={`${percent(value)} sur une échelle où le dépistage commence à ${percent(screening)}`}
      >
        {marks.map((mark) => (
          <span
            key={mark}
            className="absolute -top-0.5 h-2.5 w-[3px] bg-white"
            style={{ left: `calc(${mark * 100}% - 1.5px)` }}
          />
        ))}
        <span
          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-danger bg-white"
          style={{ left: `${value * 100}%` }}
        />
      </div>
      {/* Les deux seuils sont proches : le dépistage s'écrit sous la barre,
          l'alerte forte au-dessus, pour ne jamais se chevaucher. */}
      <div className="relative mt-2 h-4 text-[11px] text-muted">
        <span className="absolute left-0">0 %</span>
        <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${screening * 100}%` }}>
          dépistage {percent(screening)}
        </span>
        <span className="absolute right-0">100 %</span>
      </div>
    </div>
  );
}

interface Metric {
  label: string;
  zone: number;
  reference: number;
  unit: string;
  digits: number;
  /** Pastille : « ×1,7 », « ÷2,7 », « plus claire »… */
  chip: string;
  /** L'écart va dans le sens d'un tissu tumoral. */
  notable: boolean;
}

function metrics(zone: NucleiMeasures, reference: NucleiMeasures): Metric[] {
  const out: Metric[] = [];
  if (zone.aire_um2 && reference.aire_um2) {
    out.push({
      label: "Taille des noyaux",
      zone: zone.aire_um2,
      reference: reference.aire_um2,
      unit: " µm²",
      digits: 1,
      chip: ratioChip(zone.aire_um2, reference.aire_um2),
      notable: zone.aire_um2 / reference.aire_um2 >= 1.15,
    });
  }
  if (zone.cv_aire && reference.cv_aire) {
    out.push({
      label: "Pléomorphisme (CV des tailles)",
      zone: zone.cv_aire,
      reference: reference.cv_aire,
      unit: "",
      digits: 2,
      chip: ratioChip(zone.cv_aire, reference.cv_aire),
      notable: zone.cv_aire / reference.cv_aire >= 1.15,
    });
  }
  if (zone.densite_mm2 && reference.densite_mm2) {
    out.push({
      label: "Densité de noyaux",
      zone: zone.densite_mm2,
      reference: reference.densite_mm2,
      unit: " /mm²",
      digits: 0,
      chip: ratioChip(zone.densite_mm2, reference.densite_mm2),
      notable: Math.abs(Math.log(zone.densite_mm2 / reference.densite_mm2)) >= Math.log(1.15),
    });
  }
  if (zone.intensite && reference.intensite) {
    const ratio = zone.intensite / reference.intensite;
    out.push({
      label: "Chromatine (intensité)",
      zone: zone.intensite,
      reference: reference.intensite,
      unit: "",
      digits: 2,
      chip: ratio < 0.95 ? "plus claire" : ratio > 1.05 ? "plus sombre" : "comparable",
      notable: ratio > 1.05 || ratio < 0.95,
    });
  }
  return out;
}

/** Résumé en une phrase des écarts relevés. */
function verdict(zone: NucleiMeasures, reference: NucleiMeasures) {
  const parts: string[] = [];
  if (zone.aire_um2 && reference.aire_um2 && zone.aire_um2 / reference.aire_um2 >= 1.15) {
    parts.push("agrandis");
  }
  if (zone.cv_aire && reference.cv_aire && zone.cv_aire / reference.cv_aire >= 1.15) {
    parts.push("inégaux");
  }
  if (zone.densite_mm2 && reference.densite_mm2) {
    const ratio = zone.densite_mm2 / reference.densite_mm2;
    if (ratio <= 0.87) parts.push("moins serrés");
    if (ratio >= 1.15) parts.push("plus serrés");
  }
  if (parts.length === 0) {
    return "Les noyaux ressemblent à ceux du tissu voisin : la probabilité tient à l'aspect d'ensemble du tissu. Seule votre lecture confirme.";
  }
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} et ${parts.at(-1)}` : parts[0];
  const favour = parts.includes("agrandis") || parts.includes("inégaux");
  return `Noyaux ${list}${
    favour ? " : des critères en faveur d'un tissu tumoral" : ""
  }. Seule votre lecture confirme.`;
}

export default function ZoneExplanation({ zone, map }: { zone: TumorZone; map: TumorMap }) {
  const suspect = zone.statut === "suspecte";
  const screening = map.seuils?.depistage ?? 0.5;
  const ex = zone.explication;
  const rows = ex ? metrics(ex.zone, ex.reference) : [];

  return (
    <>
      <section
        className={`rounded-2xl px-4 py-4 ${suspect ? "bg-danger-soft" : "bg-warn-soft"}`}
        aria-label="Probabilité de la zone"
      >
        <p className={`flex items-baseline gap-2 ${suspect ? "text-danger-text" : "text-warn-text"}`}>
          <span className="text-[34px] font-bold leading-none">{percent(zone.proba_moy)}</span>
          <span className="text-[14px] font-semibold">± {Math.round(zone.incertitude * 100)} %</span>
        </p>
        <p className={`mt-2 text-[13px] ${suspect ? "text-danger-text" : "text-warn-text"}`}>
          Probabilité calibrée de tissu tumoral · {fmt(zone.surface_mm2, 3)} mm² ({zone.cases} case
          {zone.cases > 1 ? "s" : ""} de {fmt(map.pas_um ?? 0)} µm) · {agreement(zone, map.incertitude_max ?? 0.3)}.
        </p>
        <ThresholdBar value={zone.proba_moy} screening={screening} alert={map.seuils?.alerte_forte} />
      </section>

      <h3 className="mb-1.5 mt-6 text-[16px] font-bold text-ink">Pourquoi cette zone ?</h3>
      {!ex ? (
        <p className="text-[13px] text-muted">
          Cette analyse ne conserve pas le détail des noyaux. Relancez l'analyse pour comparer les
          noyaux de la zone à ceux du tissu non suspect.
        </p>
      ) : (
        <>
          <p className="mb-4 text-[13px] text-muted">
            Mesures InstanSeg sur {fmt(ex.zone.noyaux)} noyaux de la zone, comparées aux{" "}
            {fmt(ex.reference.noyaux)} noyaux du tissu non suspect de cette même lame.
          </p>

          {rows.length > 0 && (
            <div className="rounded-2xl border border-line px-4 py-4">
              <p className="mb-3 flex items-center gap-4 text-[12px] text-muted">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-danger" />
                  {zone.petite ? "Petite zone" : `Zone ${zone.nom}`}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#c3ccd8]" /> Tissu non suspect
                </span>
              </p>
              <ul className="space-y-4">
                {rows.map((row) => {
                  const max = Math.max(row.zone, row.reference) || 1;
                  return (
                    <li key={row.label}>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="text-[14px] font-medium text-ink">{row.label}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${
                            row.notable ? "bg-danger-soft text-danger-text" : "bg-raised text-muted"
                          }`}
                        >
                          {row.chip}
                        </span>
                      </div>
                      {[
                        { value: row.zone, color: "bg-danger" },
                        { value: row.reference, color: "bg-[#c3ccd8]" },
                      ].map((bar, index) => (
                        <div key={index} className="flex items-center gap-3">
                          <div className="h-1.5 flex-1 rounded-full">
                            <div
                              className={`h-full rounded-full ${bar.color}`}
                              style={{ width: `${(bar.value / max) * 100}%` }}
                            />
                          </div>
                          <span className="w-[76px] shrink-0 text-[12px] text-muted">
                            {fmt(bar.value, row.digits)}
                            {row.unit}
                          </span>
                        </div>
                      ))}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <p className="mt-4 flex gap-2 rounded-xl bg-warn-soft px-3 py-2.5 text-[13px] leading-snug text-warn-text">
            <WarningAmberRoundedIcon sx={{ fontSize: 17 }} className="mt-px shrink-0" />
            {verdict(ex.zone, ex.reference)}
          </p>
        </>
      )}

      {zone.avis && (
        <p className="wg-note mt-4">
          {zone.avis.valeur === "retenue" ? "Retenue au compte rendu" : "Écartée comme faux positif"} par{" "}
          {zone.avis.par}, le {new Date(zone.avis.le).toLocaleDateString("fr-FR")}.
        </p>
      )}
    </>
  );
}

