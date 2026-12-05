/**
 * Dossier patient dans la file, en ligne (planche 02 « File de travail, vue
 * cartes », story US-033).
 *
 * De gauche à droite : qui est le patient, ce que contient son dossier, où en
 * est l'analyse (frise des 4 étapes), puis UNE action principale, celle qui
 * fait avancer le dossier. Les autres actions sont dans le menu « … ».
 */

import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import BiotechOutlinedIcon from '@mui/icons-material/BiotechOutlined';
import CropFreeIcon from '@mui/icons-material/CropFree';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';

import type { Patient } from '../services/api';
import Avatar from './ui/Avatar';
import StepTrack from './ui/StepTrack';
import ActionMenu from './ui/ActionMenu';
import UrgentPill from './ui/UrgentPill';
import ReviewerLabel from './ui/ReviewerLabel';
import ActivityNote from '../features/patients/ActivityNote';
import { aiAnalysisLabel, examCount, plural, slideCount, statusOf, toneText } from '../features/patients/patientStatus';
import SmartToyOutlinedIcon from '@mui/icons-material/SmartToyOutlined';
import { usePatientActions, type PatientActionsOptions } from '../features/patients/usePatientActions';

interface PatientCardProps extends PatientActionsOptions {
  patient: Patient;
}

const PatientCard = ({ patient, ...options }: PatientCardProps) => {
  const { primary, menu, erreur, clearErreur, dialogs } = usePatientActions(patient, options);
  const status = statusOf(patient);
  const slides = slideCount(patient);
  const exams = examCount(patient);
  const aiLabel = aiAnalysisLabel(patient);

  return (
    <article className="wg-card px-6 py-5" aria-label={`Dossier de ${patient.name}`}>
      <div className="grid items-center gap-x-6 gap-y-4 lg:grid-cols-[minmax(220px,1fr)_160px_minmax(360px,1.6fr)_230px]">
        {/* ---------- Identité ---------- */}
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={patient.name} size={48} />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="wg-h3 truncate">{patient.name}</h3>
              {patient.urgent && <UrgentPill />}
            </div>
            <p className="truncate text-[13px] text-muted">
              <span className="wg-id">{patient.folder_id}</span> · {patient.age} ans
            </p>
            <p className={`truncate text-[13px] font-semibold ${toneText[status.tone]}`}>{status.label}</p>
            <p className="truncate text-[12px]">
              <ActivityNote patient={patient} />
            </p>
          </div>
        </div>

        {/* ---------- Composition du dossier ---------- */}
        <div className="space-y-1 text-[13px] text-ink">
          {slides === 0 && exams === 0 ? (
            <p className="flex items-center gap-2 text-faint">
              <ImageOutlinedIcon sx={{ fontSize: 16 }} /> Aucune imagerie
            </p>
          ) : (
            <>
              {slides > 0 && (
                <p className="flex items-center gap-2">
                  <BiotechOutlinedIcon sx={{ fontSize: 16 }} className="text-muted" /> {plural(slides, 'lame')}
                </p>
              )}
              {exams > 0 && (
                <p className="flex items-center gap-2">
                  <CropFreeIcon sx={{ fontSize: 16 }} className="text-muted" /> {plural(exams, 'radio')}
                </p>
              )}
            </>
          )}
          {aiLabel && (
            <p className="flex items-center gap-2">
              <SmartToyOutlinedIcon sx={{ fontSize: 16 }} className="text-muted" /> {aiLabel}
            </p>
          )}
          <div className="pt-1" title="Relecteur du dossier">
            <ReviewerLabel reviewer={patient.reviewer} size={20} />
          </div>
        </div>

        {/* ---------- Avancement ---------- */}
        <StepTrack states={status.steps} />

        {/* ---------- Action ---------- */}
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={primary.run} className={`wg-btn wg-btn-lg ${primary.style}`}>
            {primary.label} <ArrowForwardIcon sx={{ fontSize: 18 }} />
          </button>
          <ActionMenu items={menu} label={`Autres actions pour ${patient.name}`} />
        </div>
      </div>

      {erreur && (
        <div className="wg-note wg-note-danger mt-4">
          <p className="flex-1">{erreur}</p>
          <button type="button" onClick={clearErreur} className="shrink-0 font-semibold" aria-label="Masquer le message">
            ✕
          </button>
        </div>
      )}

      {dialogs}
    </article>
  );
};

export default PatientCard;
