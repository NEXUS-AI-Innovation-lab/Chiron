/**
 * Dernière activité d'un dossier (US-028). Un dossier qui dort est écrit en
 * ambre, avec une horloge et le nombre de jours : jamais par la couleur seule.
 */

import BedtimeOutlinedIcon from "@mui/icons-material/BedtimeOutlined";

import type { Patient } from "../../services/api";
import { dormantDays, relativeActivity } from "./activity";

export default function ActivityNote({ patient, className = "" }: { patient: Patient; className?: string }) {
  const dormant = dormantDays(patient);
  if (dormant !== null) {
    return (
      <span
        className={`inline-flex items-center gap-1 font-semibold text-warn-text ${className}`}
        title="Dossier non validé, sans activité depuis plus d’une semaine"
      >
        <BedtimeOutlinedIcon sx={{ fontSize: 14 }} />
        Sans activité depuis {dormant} j
      </span>
    );
  }
  const text = relativeActivity(patient);
  return <span className={`text-muted ${className}`}>{text ? `Actif ${text}` : "Activité inconnue"}</span>;
}
