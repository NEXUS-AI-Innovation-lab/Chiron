/**
 * Zones exportées d'un dossier, dans le panneau de la visionneuse (US-132).
 *
 * Exporter une zone n'est plus un passage obligé : on annote et on rédige
 * le compte rendu directement sur la lame. L'export sert à transmettre une
 * région précise ou à la garder à part. Il part du rectangle sélectionné.
 */

import { useEffect, useState } from "react";
import axios from "axios";
import CropFreeIcon from "@mui/icons-material/CropFree";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";

import { API_URL } from "../../services/http";

export interface ExportedZone {
  id: number;
  filename: string;
  biopsy_id: number | null;
  roi: { x: number; y: number; w: number; h: number };
  owner: string | null;
  owner_id: string | null;
  created_at: string | null;
}

export interface ZoneRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ZonesCardProps {
  patientId: number | null;
  folderId: string;
  biopsyId: number | null;
  /** Rectangle sélectionné sur la lame, ou `null`. */
  selection: ZoneRegion | null;
  /** Utilisateur connecté, pour savoir quelles zones il peut supprimer. */
  me: { id: string; displayName: string } | null;
  onOpen: (zone: ExportedZone) => void;
}

const detail = (cause: unknown, fallback: string) =>
  axios.isAxiosError(cause) && typeof cause.response?.data?.detail === "string"
    ? cause.response.data.detail
    : fallback;

export default function ZonesCard({ patientId, folderId, biopsyId, selection, me, onOpen }: ZonesCardProps) {
  const [zones, setZones] = useState<ExportedZone[]>([]);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    axios
      .get<ExportedZone[]>(`${API_URL}/patients/${encodeURIComponent(folderId)}/extractions`)
      .then((response) => active && setZones(response.data))
      .catch(() => active && setError("Impossible de lire les zones exportées."));
    return () => {
      active = false;
    };
  }, [folderId]);

  const exportZone = async () => {
    if (!patientId || !biopsyId || !selection) return;
    setBusy(true);
    setError(null);
    try {
      const response = await axios.post<ExportedZone>(`${API_URL}/patients/${patientId}/zones`, {
        biopsy_id: biopsyId,
        ...selection,
        label: label.trim() || null,
      });
      setZones((previous) => [...previous, response.data]);
      setLabel("");
    } catch (cause) {
      setError(detail(cause, "L'export de la zone a échoué. Aucune zone n'a été enregistrée."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (zone: ExportedZone) => {
    if (!window.confirm(`Supprimer la zone « ${zone.filename} » ? Son image sera effacée.`)) return;
    setError(null);
    try {
      await axios.delete(`${API_URL}/extractions/${zone.id}`);
      setZones((previous) => previous.filter((item) => item.id !== zone.id));
    } catch (cause) {
      setError(detail(cause, "La zone n'a pas pu être supprimée."));
    }
  };

  const isMine = (zone: ExportedZone) =>
    Boolean(me) && (zone.owner_id ? zone.owner_id === me!.id : zone.owner === me!.displayName);

  return (
    <section
      aria-labelledby="carte-zones"
      className="mb-5 rounded-2xl border border-line bg-surface p-4 shadow-[var(--wg-shadow-card)]"
    >
      <h3 id="carte-zones" className="wg-panel-section mb-3 flex items-center gap-2">
        <CropFreeIcon sx={{ fontSize: 18 }} className="text-muted" /> Zones exportées
        <span className="ml-auto text-[12px] font-medium text-muted">{zones.length}</span>
      </h3>

      {zones.length > 0 && (
        <ul className="mb-3 space-y-1.5">
          {zones.map((zone) => (
            <li key={zone.id} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpen(zone)}
                className="min-w-0 flex-1 rounded-lg px-2 py-1 text-left hover:bg-raised"
                title="Recadrer la lame sur cette zone"
              >
                <span className="block truncate text-[13px] font-medium text-ink">{zone.filename}</span>
                <span className="block truncate text-[12px] text-muted">
                  Exportée par {zone.owner ?? "un auteur inconnu"}
                  {zone.biopsy_id && zone.biopsy_id !== biopsyId ? " · autre lame" : ""}
                </span>
              </button>
              {isMine(zone) && (
                <button
                  type="button"
                  onClick={() => void remove(zone)}
                  className="wg-btn wg-btn-danger-quiet wg-btn-icon wg-btn-sm"
                  title="Supprimer ma zone exportée"
                  aria-label={`Supprimer la zone ${zone.filename}`}
                >
                  <DeleteOutlineIcon fontSize="small" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {selection ? (
        <div className="flex gap-2">
          <label htmlFor="zone-label" className="sr-only">
            Nom de la zone
          </label>
          <input
            id="zone-label"
            type="text"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder={`Zone ${zones.length + 1}`}
            className="wg-input min-w-0 flex-1"
          />
          <button
            type="button"
            onClick={() => void exportZone()}
            disabled={busy || !patientId || !biopsyId}
            className="wg-btn wg-btn-secondary shrink-0"
          >
            {busy ? "Export…" : "Exporter cette zone"}
          </button>
        </div>
      ) : (
        <p className="text-[12px] text-muted">
          Pour exporter une zone, encadrez-la avec l'outil rectangle puis sélectionnez-la.
        </p>
      )}

      {error && <p className="wg-note wg-note-danger mt-3">{error}</p>}
    </section>
  );
}
