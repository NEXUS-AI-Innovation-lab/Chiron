/**
 * File de travail en tableau (planche 03, story US-026).
 *
 * Même file que la vue cartes, mêmes actions, mais plus de lignes à l'écran.
 * Un clic sur un en-tête trie la colonne ; un second clic inverse le sens.
 * Le sens est annoncé aux lecteurs d'écran par `aria-sort`.
 */

import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';

import type { Patient } from '../services/api';
import Avatar from './ui/Avatar';
import StepTrack from './ui/StepTrack';
import ActionMenu from './ui/ActionMenu';
import UrgentPill from './ui/UrgentPill';
import ReviewerLabel from './ui/ReviewerLabel';
import ActivityNote from '../features/patients/ActivityNote';
import { activityTime } from '../features/patients/activity';
import { examCount, imagingSummary, progressRank, slideCount, statusOf, toneText } from '../features/patients/patientStatus';
import { usePatientActions, type PatientActionsOptions } from '../features/patients/usePatientActions';

export type TableSortKey = 'name' | 'progress' | 'imaging' | 'reviewer' | 'activity';
type Direction = 'asc' | 'desc';

const COMPARE: Record<TableSortKey, (a: Patient, b: Patient) => number> = {
  name: (a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }),
  progress: (a, b) => progressRank(a) - progressRank(b),
  imaging: (a, b) => slideCount(a) + examCount(a) - (slideCount(b) + examCount(b)),
  // Activité inconnue : la plus ancienne.
  activity: (a, b) => (activityTime(a) ?? 0) - (activityTime(b) ?? 0),
  // « Non assigné » en dernier dans l'ordre croissant.
  reviewer: (a, b) =>
    (a.reviewer?.display_name ?? '\uffff').localeCompare(b.reviewer?.display_name ?? '\uffff', 'fr', { sensitivity: 'base' }),
};

function PatientRow({ patient, ...options }: { patient: Patient } & PatientActionsOptions) {
  const { primary, menu, erreur, clearErreur, dialogs } = usePatientActions(patient, options);
  const status = statusOf(patient);

  return (
    <>
      <tr className="border-t border-line hover:bg-raised/50">
        <td className="py-3.5 pl-6 pr-4">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={patient.name} size={34} />
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-2">
                <p className="truncate text-[14px] font-bold text-ink">{patient.name}</p>
                {patient.urgent && <UrgentPill />}
              </div>
              <p className="truncate text-[12px] text-muted">
                <span className="wg-id">{patient.folder_id}</span> · {patient.age} ans
              </p>
            </div>
          </div>
        </td>
        <td className="px-4 py-3.5">
          <div className="flex items-center gap-3">
            <StepTrack states={status.steps} variant="compact" />
            <span className={`text-[14px] font-medium ${status.tone === 'accent' ? 'text-ink' : toneText[status.tone]}`}>
              {status.short}
            </span>
          </div>
        </td>
        <td className="px-4 py-3.5 text-[14px] text-ink">{imagingSummary(patient)}</td>
        <td className="px-4 py-3.5">
          <ReviewerLabel reviewer={patient.reviewer} />
        </td>
        <td className="px-4 py-3.5 text-[13px]">
          <ActivityNote patient={patient} />
        </td>
        <td className="py-3.5 pl-4 pr-4">
          <div className="flex items-center justify-end gap-1">
            <button type="button" onClick={primary.run} className="wg-btn wg-btn-outline wg-btn-sm">
              {primary.label} <ArrowForwardIcon sx={{ fontSize: 16 }} />
            </button>
            <ActionMenu items={menu} label={`Autres actions pour ${patient.name}`} />
            {dialogs}
          </div>
        </td>
      </tr>
      {erreur && (
        <tr>
          <td colSpan={6} className="px-6 pb-3">
            <div className="wg-note wg-note-danger">
              <p className="flex-1">{erreur}</p>
              <button type="button" onClick={clearErreur} className="shrink-0 font-semibold" aria-label="Masquer le message">
                ✕
              </button>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function SortHeader({
  label,
  column,
  sort,
  onSort,
  className = '',
}: {
  label: string;
  column: TableSortKey;
  sort: { key: TableSortKey; dir: Direction } | null;
  onSort: (key: TableSortKey) => void;
  className?: string;
}) {
  const active = sort?.key === column;
  const Icon = sort?.dir === 'desc' ? ArrowDownwardIcon : ArrowUpwardIcon;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`px-4 py-3 font-semibold ${className}`}
    >
      <button type="button" onClick={() => onSort(column)} className="inline-flex items-center gap-1 hover:text-ink">
        {label}
        {active && <Icon sx={{ fontSize: 14 }} />}
      </button>
    </th>
  );
}

interface PatientTableProps extends PatientActionsOptions {
  patients: Patient[];
  /** Contenu ajouté sous l'en-tête (barre de sélection, par exemple). */
  children?: ReactNode;
}

export default function PatientTable({ patients, children, ...options }: PatientTableProps) {
  const [sort, setSort] = useState<{ key: TableSortKey; dir: Direction } | null>(null);

  const rows = useMemo(() => {
    if (!sort) return patients;
    const sign = sort.dir === 'asc' ? 1 : -1;
    return [...patients].sort((a, b) => sign * COMPARE[sort.key](a, b));
  }, [patients, sort]);

  const onSort = (key: TableSortKey) =>
    setSort((current) =>
      current?.key === key ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' },
    );

  return (
    <div className="wg-card overflow-x-auto p-0">
      {children}
      <table className="w-full min-w-[1140px] border-collapse text-left">
        <thead>
          <tr className="text-[13px] text-muted">
            <SortHeader label="Patient" column="name" sort={sort} onSort={onSort} className="pl-6" />
            <SortHeader label="Avancement" column="progress" sort={sort} onSort={onSort} />
            <SortHeader label="Imagerie" column="imaging" sort={sort} onSort={onSort} />
            <SortHeader label="Relecteur" column="reviewer" sort={sort} onSort={onSort} />
            <SortHeader label="Dernière activité" column="activity" sort={sort} onSort={onSort} />
            <th scope="col" className="px-4 py-3">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((patient) => (
            <PatientRow key={patient.id} patient={patient} {...options} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
