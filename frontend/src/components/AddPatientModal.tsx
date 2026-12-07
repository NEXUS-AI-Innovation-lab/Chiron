import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import CloseIcon from '@mui/icons-material/Close';
import CheckIcon from '@mui/icons-material/Check';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import axios from 'axios';
import { createPatient, type Patient } from '../services/api';

interface AddPatientModalProps {
  onClose: () => void;
  onCreated: (patient: Patient) => void;
}

type Field = 'lastName' | 'firstName' | 'age' | 'birth_date';

/** Âge révolu à une date de naissance (AAAA-MM-JJ), ou null si invalide. */
function ageFrom(birthDate: string, today = new Date()): number | null {
  const birth = new Date(`${birthDate}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  let age = today.getFullYear() - birth.getFullYear();
  const beforeBirthday =
    today.getMonth() < birth.getMonth() ||
    (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/**
 * Création d'un dossier patient (planche 08, US-034).
 *
 * Seuls le nom, le prénom et l'âge sont obligatoires : un formulaire médical
 * qui exige des données dont le praticien ne dispose pas encore le pousse à
 * inventer. L'âge se déduit de la date de naissance quand elle est saisie.
 * Chaque erreur s'affiche sous son champ et dit comment la corriger.
 *
 * Les champs de la maquette absents du dossier (sexe, motif, médecin
 * référent, établissement) ne sont pas proposés : ils ne seraient
 * enregistrés nulle part.
 */
export default function AddPatientModal({ onClose, onCreated }: AddPatientModalProps) {
  const [form, setForm] = useState({
    lastName: '',
    firstName: '',
    age: '',
    birth_date: '',
    family_history: '',
    medical_history: '',
  });
  const [urgent, setUrgent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Un champ n'est jugé qu'après avoir été quitté ou à l'envoi.
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const firstRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const update = (field: keyof typeof form, value: string) =>
    setForm((current) => {
      const next = { ...current, [field]: value };
      // Date de naissance saisie : l'âge en découle (il reste modifiable).
      if (field === 'birth_date') {
        const age = ageFrom(value);
        if (age !== null && age >= 0 && age <= 150) next.age = String(age);
      }
      return next;
    });

  const errors: Partial<Record<Field, string>> = {};
  if (!form.lastName.trim()) errors.lastName = 'Indiquez le nom du patient.';
  if (!form.firstName.trim()) errors.firstName = 'Indiquez le prénom du patient.';
  if (form.birth_date) {
    const age = ageFrom(form.birth_date);
    if (age === null) errors.birth_date = 'Cette date n’existe pas. Format attendu : JJ/MM/AAAA.';
    else if (age < 0) errors.birth_date = 'La date de naissance est dans le futur.';
    else if (age > 150) errors.birth_date = 'Vérifiez l’année : le patient aurait plus de 150 ans.';
  }
  const ageValue = Number(form.age);
  if (!form.age) errors.age = 'Indiquez l’âge, ou la date de naissance.';
  else if (!Number.isInteger(ageValue) || ageValue < 0 || ageValue > 150) errors.age = 'Un âge entre 0 et 150 ans.';

  const shown = (field: Field) => (touched[field] ? errors[field] : undefined);
  const blur = (field: Field) => () => setTouched((current) => ({ ...current, [field]: true }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (Object.keys(errors).length) {
      setTouched({ lastName: true, firstName: true, age: true, birth_date: true });
      // Le curseur va au premier champ à corriger, dans l'ordre de lecture.
      const first = (['lastName', 'firstName', 'birth_date', 'age'] as Field[]).find((field) => errors[field]);
      if (first) document.getElementById(`patient-${first}`)?.focus();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const patient = await createPatient({
        name: `${form.firstName.trim()} ${form.lastName.trim()}`,
        age: ageValue,
        birth_date: form.birth_date || undefined,
        family_history: form.family_history.trim() || undefined,
        medical_history: form.medical_history.trim() || undefined,
        urgent,
      });
      onCreated(patient);
    } catch (cause) {
      const detail = axios.isAxiosError(cause) ? cause.response?.data?.detail : null;
      setError(
        typeof detail === 'string'
          ? `Le dossier n’a pas été créé : ${detail}`
          : 'Le dossier n’a pas été créé : le serveur ne répond pas. Votre saisie est conservée, réessayez.',
      );
    } finally {
      setSaving(false);
    }
  };

  const fieldError = (field: Field) =>
    shown(field) && (
      <p id={`patient-${field}-error`} className="mt-1.5 text-[12px] font-medium text-danger-text">
        {shown(field)}
      </p>
    );

  const required = <span className="text-danger-text" aria-hidden="true"> *</span>;

  return (
    <div className="wg-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="titre-nouveau-patient">
      <form onSubmit={submit} noValidate className="wg-modal max-w-[620px]">
        <div className="wg-modal-head">
          <div>
            <h2 id="titre-nouveau-patient" className="wg-modal-title">Nouveau patient</h2>
            <p className="mt-1 text-[13px] text-muted">Les champs marqués * sont obligatoires.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line text-muted hover:border-line-strong hover:text-ink"
            title="Fermer"
            aria-label="Fermer"
          >
            <CloseIcon fontSize="small" />
          </button>
        </div>

        <div className="wg-modal-body max-h-[65vh] overflow-y-auto">
          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
            <div>
              <label className="wg-label" htmlFor="patient-lastName">Nom{required}</label>
              <input
                id="patient-lastName"
                ref={firstRef}
                required
                autoComplete="off"
                value={form.lastName}
                onChange={(event) => update('lastName', event.target.value)}
                onBlur={blur('lastName')}
                aria-invalid={Boolean(shown('lastName'))}
                aria-describedby={shown('lastName') ? 'patient-lastName-error' : undefined}
                className="wg-input"
              />
              {fieldError('lastName')}
            </div>

            <div>
              <label className="wg-label" htmlFor="patient-firstName">Prénom{required}</label>
              <input
                id="patient-firstName"
                required
                autoComplete="off"
                value={form.firstName}
                onChange={(event) => update('firstName', event.target.value)}
                onBlur={blur('firstName')}
                aria-invalid={Boolean(shown('firstName'))}
                aria-describedby={shown('firstName') ? 'patient-firstName-error' : undefined}
                className="wg-input"
              />
              {fieldError('firstName')}
            </div>

            <div>
              <label className="wg-label" htmlFor="patient-birth_date">Date de naissance</label>
              <input
                id="patient-birth_date"
                type="date"
                value={form.birth_date}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(event) => update('birth_date', event.target.value)}
                onBlur={blur('birth_date')}
                aria-invalid={Boolean(shown('birth_date'))}
                aria-describedby={shown('birth_date') ? 'patient-birth_date-error' : 'patient-birth_date-hint'}
                className="wg-input"
              />
              {fieldError('birth_date') || (
                <p id="patient-birth_date-hint" className="mt-1.5 text-[12px] text-muted">
                  Facultative : elle remplit l’âge.
                </p>
              )}
            </div>

            <div>
              <label className="wg-label" htmlFor="patient-age">Âge{required}</label>
              <input
                id="patient-age"
                required
                inputMode="numeric"
                type="number"
                min="0"
                max="150"
                value={form.age}
                onChange={(event) => update('age', event.target.value)}
                onBlur={blur('age')}
                aria-invalid={Boolean(shown('age'))}
                aria-describedby={shown('age') ? 'patient-age-error' : undefined}
                className="wg-input"
              />
              {fieldError('age')}
            </div>

            <div className="sm:col-span-2">
              <label className="wg-label" htmlFor="patient-family">Antécédents familiaux</label>
              <textarea
                id="patient-family"
                rows={3}
                placeholder="Facultatif"
                value={form.family_history}
                onChange={(event) => update('family_history', event.target.value)}
                className="wg-input"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="wg-label" htmlFor="patient-history">Antécédents médicaux</label>
              <textarea
                id="patient-history"
                rows={3}
                placeholder="Facultatif"
                value={form.medical_history}
                onChange={(event) => update('medical_history', event.target.value)}
                className="wg-input"
              />
            </div>
          </div>

          {/* Urgence (US-024) : le dossier passera en tête de la file. */}
          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-4 hover:border-line-strong">
            <input
              type="checkbox"
              checked={urgent}
              onChange={(event) => setUrgent(event.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--wg-danger)]"
            />
            <span>
              <span className="block text-[14px] font-semibold text-ink">Dossier urgent</span>
              <span className="block text-[13px] text-muted">Il apparaîtra en tête de la file de chaque praticien.</span>
            </span>
          </label>

          <p className="mt-4 flex items-center gap-2.5 rounded-2xl bg-raised px-4 py-3 text-[13px] text-muted">
            <InfoOutlinedIcon sx={{ fontSize: 18 }} />
            Le numéro de dossier sera attribué à la création.
          </p>

          {error && (
            <div className="wg-note wg-note-danger mt-4" role="alert">
              {error}
            </div>
          )}
        </div>

        <div className="wg-modal-foot">
          <button type="button" onClick={onClose} className="wg-btn wg-btn-quiet wg-btn-lg">
            Annuler
          </button>
          <button disabled={saving} className="wg-btn wg-btn-primary wg-btn-lg">
            <CheckIcon fontSize="small" /> {saving ? 'Création…' : 'Créer le dossier'}
          </button>
        </div>
      </form>
    </div>
  );
}
