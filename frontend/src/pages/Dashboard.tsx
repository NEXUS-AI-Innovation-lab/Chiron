/**
 * File de travail (planches 02 et 03).
 *
 * Bandeau d'accueil, barre d'actions, puis la file des dossiers patients et
 * la bande d'indicateurs. Toutes les données viennent de `GET /patients`.
 */

import { useEffect, useMemo, useState } from 'react';
import AddIcon from '@mui/icons-material/Add';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';

import { getPatients, type Patient } from '../services/api';
import AddPatientModal from '../components/AddPatientModal';
import UploadMedicalImage from '../components/UploadMedicalImage';
import AppShell from '../components/AppShell';
import PatientCard from '../components/PatientCard';
import IndicatorStrip from '../features/patients/IndicatorStrip';
import { indicatorsOf } from '../features/patients/indicators';
import { useAuth } from '../features/auth/authContext';

export default function Dashboard() {
  const { profile } = useAuth();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAddPatient, setShowAddPatient] = useState(false);
  // `true` : import sans dossier choisi ; un nombre : import pour ce dossier.
  const [uploadFor, setUploadFor] = useState<number | true | null>(null);

  const fetchPatients = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getPatients();
      setPatients(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Erreur chargement:', err);
      setError('Impossible de charger les patients.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPatients();
  }, []);

  const indicators = useMemo(() => indicatorsOf(patients), [patients]);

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

  return (
    <AppShell>
      {/* ---------- Bandeau d'accueil (planche 02) ----------
          Pleine largeur : il sort du conteneur centré de AppShell. */}
      <section className="-mx-4 -mt-6 mb-8 bg-hero text-hero-ink md:-mx-10">
        <div className="mx-auto max-w-[1440px] px-4 pb-10 pt-10 md:px-10">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <div>
              <h1 className="text-[32px] font-extrabold leading-tight tracking-[-0.02em]">
                Bonjour {profile?.displayName ?? ''}
              </h1>
              <p className="mt-1 text-[15px] text-hero-muted">
                {loading
                  ? 'Chargement de votre file…'
                  : pending === 0
                    ? 'Aucun dossier n’attend d’action de votre part.'
                    : `${pending} dossier${pending > 1 ? 's attendent' : ' attend'} une action de votre part.`}
              </p>
            </div>
            <p className="text-[15px] font-semibold text-hero-muted">{today}</p>
          </div>
        </div>
      </section>

      {/* ---------- Barre d'actions ---------- */}
      <div className="mb-5 flex flex-wrap items-center justify-end gap-3">
        <button
          onClick={() => setUploadFor(true)}
          className="wg-btn wg-btn-outline wg-btn-lg"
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

      {loading ? (
        <p className="py-16 text-center text-sm text-muted">Chargement des dossiers…</p>
      ) : error ? (
        <div className="wg-card p-6 text-center">
          <p className="mb-4 text-sm text-danger-text">{error}</p>
          <button onClick={fetchPatients} className="wg-btn wg-btn-secondary">
            Réessayer
          </button>
        </div>
      ) : (
        <>
          {patients.length === 0 ? (
            <div className="wg-card p-12 text-center">
              <p className="mb-1 text-sm font-medium text-ink">Aucun dossier pour le moment</p>
              <p className="mx-auto mb-5 text-[13px] text-muted">
                Créez un dossier patient, puis importez sa lame ou son examen radiologique.
              </p>
              <button onClick={() => setShowAddPatient(true)} className="wg-btn wg-btn-primary">
                <AddIcon fontSize="small" /> Nouveau patient
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {patients.map((patient) => (
                <PatientCard
                  key={patient.id}
                  patient={patient}
                  onDeleted={fetchPatients}
                  onImport={(target) => setUploadFor(target.id)}
                />
              ))}
            </div>
          )}

          <IndicatorStrip indicators={indicators} />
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
