/**
 * File de travail (planches 02 et 03).
 *
 * Bandeau d'accueil, barre d'actions, puis la file des dossiers patients et
 * la bande d'indicateurs. Toutes les données viennent de `GET /patients`.
 */

import { useEffect, useMemo, useState } from 'react';
import AddIcon from '@mui/icons-material/Add';
import GridViewIcon from '@mui/icons-material/GridView';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import SearchOffIcon from '@mui/icons-material/SearchOff';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import WifiOffIcon from '@mui/icons-material/WifiOff';
import RefreshIcon from '@mui/icons-material/Refresh';
import SwapVertIcon from '@mui/icons-material/SwapVert';

import axios from 'axios';
import { getPatients, type Patient } from '../services/api';
import AddPatientModal from '../components/AddPatientModal';
import UploadMedicalImage from '../components/UploadMedicalImage';
import AppShell from '../components/AppShell';
import PatientCard from '../components/PatientCard';
import PatientTable from '../components/PatientTable';
import { useStoredState } from '../features/patients/useStoredState';
import { matchesQuery } from '../features/patients/search';
import SearchField from '../components/ui/SearchField';
import QueueFilters from '../features/patients/QueueFilters';
import BulkBar from '../features/patients/BulkBar';
import QueueSkeleton from '../features/patients/QueueSkeleton';
import StateCard from '../components/ui/StateCard';
import ChoiceMenu from '../components/ui/ChoiceMenu';
import { QUEUE_SORT_IDS, QUEUE_SORTS, activityTime, type QueueSort } from '../features/patients/activity';
import { aiRunning, progressRank } from '../features/patients/patientStatus';
import {
  STATUS_FILTER_IDS,
  STATUS_FILTERS,
  matchesReviewer,
  matchesStatus,
  type StatusFilter,
} from '../features/patients/filters';
import IndicatorStrip from '../features/patients/IndicatorStrip';
import { indicatorsOf } from '../features/patients/indicators';
import { useAuth } from '../features/auth/authContext';

export default function Dashboard() {
  const { profile } = useAuth();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  // Échec du chargement (US-021) : code HTTP (null sans réponse) et heure.
  const [error, setError] = useState<{ status: number | null; at: Date } | null>(null);
  const [showAddPatient, setShowAddPatient] = useState(false);
  // `true` : import sans dossier choisi ; un nombre : import pour ce dossier.
  const [uploadFor, setUploadFor] = useState<number | true | null>(null);
  // Vue de la file, retenue d'une visite à l'autre (US-026).
  const [view, setView] = useStoredState('chiron_vue_file', 'cartes', ['cartes', 'tableau'] as const);

  const fetchPatients = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getPatients();
      setPatients(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Erreur chargement:', err);
      setError({ status: axios.isAxiosError(err) ? (err.response?.status ?? null) : null, at: new Date() });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPatients();
  }, []);

  // Une analyse IA tourne (US-131) : la file se met à jour d'elle-même,
  // sans l'écran de chargement, jusqu'à ce qu'elle se termine.
  const anyAiRunning = patients.some(aiRunning);
  useEffect(() => {
    if (!anyAiRunning) return;
    const timer = window.setInterval(() => {
      getPatients()
        .then((data) => Array.isArray(data) && setPatients(data))
        .catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [anyAiRunning]);

  const [query, setQuery] = useState('');
  const indicators = useMemo(() => indicatorsOf(patients), [patients]);
  // Les indicateurs comptent toute la file ; la recherche ne filtre que la liste.
  // Filtres (US-022), retenus d'une visite à l'autre comme la vue.
  const [status, setStatus] = useStoredState<StatusFilter>('chiron_filtre_statut', 'tous', STATUS_FILTER_IDS);
  const [reviewer, setReviewer] = useState('tous');
  const myId = profile?.id;

  // Les compteurs des pastilles tiennent compte de la recherche et du
  // relecteur : ils annoncent ce que montrera un clic.
  const narrowed = useMemo(
    () => patients.filter((patient) => matchesQuery(patient, query) && matchesReviewer(patient, reviewer, myId)),
    [patients, query, reviewer, myId],
  );
  const counts = useMemo(
    () =>
      Object.fromEntries(
        STATUS_FILTERS.map((filter) => [filter.id, narrowed.filter((patient) => matchesStatus(patient, filter.id)).length]),
      ) as Record<StatusFilter, number>,
    [narrowed],
  );
  // Tri de la file (US-028). Par défaut : urgents en tête (US-024), puis
  // l'ordre de la file. Tous les tris sont stables.
  const [sortBy, setSortBy] = useStoredState<QueueSort>('chiron_tri_file', 'defaut', QUEUE_SORT_IDS);
  const visible = useMemo(() => {
    const byName = (a: Patient, b: Patient) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });
    // Activité inconnue : traitée comme la plus ancienne.
    const byActivity = (a: Patient, b: Patient) => (activityTime(a) ?? 0) - (activityTime(b) ?? 0);
    const compare: Record<QueueSort, (a: Patient, b: Patient) => number> = {
      defaut: (a, b) => Number(Boolean(b.urgent)) - Number(Boolean(a.urgent)),
      recente: (a, b) => byActivity(b, a),
      ancienne: byActivity,
      nom_az: byName,
      nom_za: (a, b) => byName(b, a),
      avancement: (a, b) => progressRank(a) - progressRank(b),
    };
    return narrowed.filter((patient) => matchesStatus(patient, status)).sort(compare[sortBy]);
  }, [narrowed, status, sortBy]);
  // Sélection pour les actions groupées (US-031). Seuls les dossiers encore
  // affichés comptent : un filtre ne doit jamais cacher un dossier coché.
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const selection = visible.filter((patient) => selectedIds.has(patient.id));
  const selected = new Set(selection.map((patient) => patient.id));
  const toggle = (id: number) =>
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = (ids: number[], checked: boolean) => setSelectedIds(checked ? new Set(ids) : new Set());
  const replacePatients = (updated: Patient[]) => {
    const byId = new Map(updated.map((patient) => [patient.id, patient]));
    setPatients((current) => current.map((patient) => byId.get(patient.id) ?? patient));
  };

  const filtersActive = status !== 'tous' || reviewer !== 'tous';
  const clearAll = () => {
    setQuery('');
    setStatus('tous');
    setReviewer('tous');
  };

  const handlePatientCreated = (patient: Patient) => {
    setPatients((current) => [...current, patient]);
    setShowAddPatient(false);
  };

  // Dossiers qui attendent encore une action : ceux dont le diagnostic n'est
  // pas validé.
  const pending = patients.filter((patient) => !patient.progress?.completed).length;
  const today = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
    .format(new Date())
    .replace(/^./, (first) => first.toUpperCase());

  const subtitle = loading
    ? 'Chargement de votre file…'
    : error
      ? 'Votre file n’a pas pu être chargée.'
      : pending === 0
      ? 'Aucun dossier n’attend d’action de votre part.'
      : `${pending} dossier${pending > 1 ? 's attendent' : ' attend'} une action de votre part.`;

  const actionOptions = {
    onDeleted: fetchPatients,
    onImport: (target: Patient) => setUploadFor(target.id),
    onUpdated: (updated: Patient) =>
      setPatients((current) => current.map((patient) => (patient.id === updated.id ? updated : patient))),
  };

  // Actions de la file, dans l'en-tête des deux vues. Sur le bandeau sombre,
  // l'import prend un contour clair pour rester lisible.
  const headerActions = (onHero: boolean) => (
    <div className="flex flex-wrap items-center gap-3">
      <button
        onClick={() => setUploadFor(true)}
        className={
          onHero
            ? 'wg-btn wg-btn-lg border border-white/30 text-hero-ink hover:bg-white/10'
            : 'wg-btn wg-btn-outline wg-btn-lg'
        }
        title="Importer une lame ou un examen radiologique"
      >
        <CloudUploadOutlinedIcon fontSize="small" /> Importer une imagerie
      </button>
      <button
        onClick={() => setShowAddPatient(true)}
        className="wg-btn wg-btn-primary wg-btn-lg"
        title="Créer un dossier patient"
      >
        <AddIcon fontSize="small" /> Nouveau patient
      </button>
    </div>
  );

  return (
    <AppShell>
      {view === 'cartes' ? (
      /* ---------- Bandeau d'accueil (planche 02) ----------
         Pleine largeur : il sort du conteneur centré de AppShell. */
      <section className="-mx-4 -mt-6 mb-8 bg-hero text-hero-ink md:-mx-10">
        <div className="mx-auto max-w-[1440px] px-4 pb-10 pt-10 md:px-10">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <div>
              <h1 className="text-[32px] font-extrabold leading-tight tracking-[-0.02em]">
                Bonjour {profile?.displayName ?? ''}
              </h1>
              <p className="mt-1 text-[15px] text-hero-muted">{subtitle}</p>
            </div>
            <p className="text-[15px] font-semibold text-hero-muted">{today}</p>
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <SearchField value={query} onChange={setQuery} className="w-full max-w-[560px]" />
            {headerActions(true)}
          </div>
        </div>
      </section>
      ) : (
        /* ---------- En-tête compact de la vue tableau (planche 03) ---------- */
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4 pt-2">
          <div>
            <h1 className="wg-h1">Ma file</h1>
            <p className="mt-1 text-[14px] text-muted">
              {loading || error ? subtitle : `${patients.length} dossier${patients.length > 1 ? 's' : ''} · ${subtitle}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <SearchField value={query} onChange={setQuery} className="w-[440px] max-w-full" />
            {headerActions(false)}
          </div>
        </header>
      )}

      {/* ---------- Barre d'actions ----------
          Masquée quand la file est vide : des filtres à zéro n'aident pas. */}
      {!error && (loading || patients.length > 0) && (
        <div className="mb-5 flex flex-wrap items-center justify-end gap-2">
          <QueueFilters
            status={status}
            onStatus={setStatus}
            counts={loading ? null : counts}
            reviewer={reviewer}
            onReviewer={setReviewer}
            myId={myId}
            filtered={filtersActive || query.trim() !== ''}
            onClear={clearAll}
          />
          {/* Tri et vue restent ensemble si la barre passe sur deux lignes. */}
          <div className="ml-auto flex items-center gap-2">
            <ChoiceMenu
              title="Trier la file"
              label={
                <>
                  <SwapVertIcon sx={{ fontSize: 18 }} aria-hidden="true" />
                  <span className="sr-only">Trier : </span>
                  {QUEUE_SORTS.find((s) => s.id === sortBy)?.label}
                </>
              }
              choices={QUEUE_SORTS}
              value={sortBy}
              onChange={(id) => setSortBy(id as QueueSort)}
              align="right"
            />
            <div className="wg-segmented" role="group" aria-label="Affichage de la file">
              <button type="button" aria-pressed={view === 'cartes'} onClick={() => setView('cartes')}>
                <GridViewIcon sx={{ fontSize: 16 }} /> Cartes
              </button>
              <button type="button" aria-pressed={view === 'tableau'} onClick={() => setView('tableau')}>
                <FormatListBulletedIcon sx={{ fontSize: 16 }} /> Tableau
              </button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <QueueSkeleton view={view} />
      ) : error ? (
        /* ---------- Serveur injoignable (planche 13, US-021) ----------
            Le message dit quoi faire, pas seulement ce qui a échoué. */
        <StateCard
          role="alert"
          tone="danger"
          icon={<WifiOffIcon sx={{ fontSize: 36 }} />}
          title="Impossible de charger vos dossiers"
          actions={
            <button onClick={fetchPatients} className="wg-btn wg-btn-primary wg-btn-lg" autoFocus>
              <RefreshIcon fontSize="small" /> Réessayer
            </button>
          }
          footnote={`${error.status ? `Erreur ${error.status}` : 'Aucune réponse'} · ${error.at.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`}
        >
          {error.status === 401
            ? 'Votre session a expiré. Reconnectez-vous pour retrouver votre file.'
            : error.status && error.status < 500
              ? 'La demande a été refusée par le serveur. Réessayez ; si le problème persiste, prévenez le support informatique.'
              : 'Le serveur n’a pas répondu. Réessayez dans un instant ; si le problème persiste, prévenez le support informatique.'}
        </StateCard>
      ) : (
        <>
          {patients.length === 0 ? (
            /* ---------- File vide (planche 13, US-020) ---------- */
            <StateCard
              icon={<FolderOutlinedIcon sx={{ fontSize: 36 }} />}
              title="Aucun dossier pour le moment"
              actions={
                <>
                  <button onClick={() => setShowAddPatient(true)} className="wg-btn wg-btn-primary wg-btn-lg">
                    <AddIcon fontSize="small" /> Nouveau patient
                  </button>
                  <button onClick={() => setUploadFor(true)} className="wg-btn wg-btn-outline wg-btn-lg">
                    <CloudUploadOutlinedIcon fontSize="small" /> Importer une imagerie
                  </button>
                </>
              }
            >
              Créez un dossier patient, puis importez sa lame ou son examen radiologique.
            </StateCard>
          ) : visible.length === 0 ? (
            /* ---------- Recherche ou filtres sans résultat ---------- */
            <StateCard
              icon={<SearchOffIcon sx={{ fontSize: 36 }} />}
              tone="muted"
              title={
                query.trim()
                  ? `Aucun dossier ne correspond à « ${query.trim()} »${filtersActive ? ' avec ces filtres' : ''}`
                  : 'Aucun dossier ne correspond à ces filtres'
              }
              actions={
                <button onClick={clearAll} className="wg-btn wg-btn-secondary wg-btn-lg">
                  {query.trim() && !filtersActive ? 'Effacer la recherche' : 'Afficher toute la file'}
                </button>
              }
            >
              {query.trim()
                ? 'Vérifiez l’orthographe, ou cherchez par numéro de dossier (P-0042).'
                : 'Élargissez le statut ou le relecteur pour retrouver vos dossiers.'}
            </StateCard>
          ) : view === 'tableau' ? (
            <PatientTable
              patients={visible}
              {...actionOptions}
              selected={selected}
              onToggle={toggle}
              onToggleAll={toggleAll}
            >
              <BulkBar
                selection={selection}
                onClear={() => setSelectedIds(new Set())}
                onUpdated={replacePatients}
                onDeleted={fetchPatients}
              />
            </PatientTable>
          ) : (
            <div className="space-y-3">
              {visible.map((patient) => (
                <PatientCard key={patient.id} patient={patient} {...actionOptions} />
              ))}
            </div>
          )}

          {patients.length > 0 && <IndicatorStrip indicators={indicators} />}
        </>
      )}

      {showAddPatient && (
        <AddPatientModal onClose={() => setShowAddPatient(false)} onCreated={handlePatientCreated} />
      )}
      {uploadFor !== null && (
        <UploadMedicalImage
          patients={patients}
          initialPatientId={uploadFor === true ? undefined : uploadFor}
          onClose={() => setUploadFor(null)}
          onUploaded={fetchPatients}
        />
      )}
    </AppShell>
  );
}
