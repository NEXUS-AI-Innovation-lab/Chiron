import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, ReactNode } from 'react';
import CloseIcon from '@mui/icons-material/Close';
import CheckIcon from '@mui/icons-material/Check';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import FileUploadOutlinedIcon from '@mui/icons-material/FileUploadOutlined';
import BiotechOutlinedIcon from '@mui/icons-material/BiotechOutlined';
import CropFreeIcon from '@mui/icons-material/CropFree';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import axios from 'axios';
import { getImportProgress, uploadMedicalImage, type Patient } from '../services/api';
import { newImportId, overallPercent, phaseLabel, type ServerProgress } from '../features/imaging/importProgress';
import { plural, slideCount, slideName } from '../features/patients/patientStatus';

interface UploadMedicalImageProps {
  patients: Patient[];
  /** Dossier présélectionné (import lancé depuis la ligne d'un patient). */
  initialPatientId?: number;
  onClose: () => void;
  onUploaded: () => void;
}

type ImageType = 'biopsy' | 'radiology';

const TYPES: Record<ImageType, { label: string; hint: string; accept: string; pattern: RegExp; icon: ReactNode }> = {
  biopsy: {
    label: 'Lame de biopsie',
    hint: '.svs, .tif, .tiff',
    accept: '.svs,.tif,.tiff',
    pattern: /\.(svs|tif|tiff)$/i,
    icon: <BiotechOutlinedIcon sx={{ fontSize: 22 }} />,
  },
  radiology: {
    label: 'Examen radiologique',
    hint: 'DICOM (.dcm)',
    accept: '.dcm',
    pattern: /\.dcm$/i,
    icon: <CropFreeIcon sx={{ fontSize: 22 }} />,
  },
};

/** Le dossier porte déjà une imagerie de ce type : le serveur refuserait. */
const hasType = (patient: Patient | undefined, type: ImageType) =>
  Boolean(patient && (type === 'biopsy' ? patient.biopsies?.length : patient.radiology_studies?.length));

/**
 * Un dossier accepte plusieurs lames (US-043) mais un seul examen : seul
 * l'examen « occupe » la place.
 */
const isFull = (patient: Patient | undefined, type: ImageType) =>
  type === 'radiology' && hasType(patient, type);

/** Lame du même nom déjà dans le dossier : le serveur la refuserait. */
const sameSlide = (patient: Patient | undefined, file: File | null) => {
  if (!patient || !file) return null;
  const stem = file.name.replace(/\.[^.]+$/, '');
  return patient.biopsies?.find((biopsy) => slideName(biopsy) === stem) ? stem : null;
};

/** « de Marc », mais « d’Amélie » : élision devant une voyelle ou un h. */
const deName = (name: string) => (/^[aeiouyhàâäéèêëîïôöùûü]/i.test(name) ? `d’${name}` : `de ${name}`);

/** « 780 Mo », « 1,2 Go ». */
function size(bytes: number): string {
  const units = ['o', 'Ko', 'Mo', 'Go'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toLocaleString('fr-FR', { maximumFractionDigits: unit >= 3 ? 1 : 0 })} ${units[unit]}`;
}

/**
 * Carte de choix du type d'imagerie (planche 09).
 *
 * Déclarée HORS du composant parent : un composant défini dans le corps d'un
 * autre reçoit une identité neuve à chaque rendu, et React démonte puis
 * remonte tout son sous-arbre à chaque frappe au clavier.
 */
const TypeCard = ({
  value,
  current,
  onPick,
  disabled,
}: {
  value: ImageType;
  current: ImageType;
  onPick: (value: ImageType) => void;
  disabled: boolean;
}) => {
  const selected = current === value;
  const type = TYPES[value];
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={() => onPick(value)}
      className={`flex flex-1 items-center gap-3 rounded-2xl border-2 p-3.5 text-left disabled:opacity-60 ${
        selected ? 'border-accent bg-accent-soft/50' : 'border-line hover:border-line-strong'
      }`}
    >
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
          selected ? 'bg-accent-soft text-accent-text' : 'bg-raised text-muted'
        }`}
      >
        {type.icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold text-ink">{type.label}</span>
        <span className="block text-[12px] text-muted">{type.hint}</span>
      </span>
      {selected ? (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink">
          <CheckIcon sx={{ fontSize: 16 }} />
        </span>
      ) : (
        <span className="h-6 w-6 shrink-0 rounded-full border-2 border-line-strong" />
      )}
    </button>
  );
};

/**
 * Import d'une imagerie dans un dossier existant (planche 09, US-039/040).
 *
 * Les deux chaînes techniques du projet (lame numérisée et examen DICOM)
 * n'acceptent pas les mêmes fichiers. Le type attendu est donc choisi AVANT
 * le fichier, et les extensions autorisées sont affichées en clair : c'est ce
 * qui évite un rejet incompréhensible après plusieurs minutes d'envoi. Pour
 * la même raison, ce que le serveur refuserait est signalé avant l'envoi :
 * un second examen, ou une lame portant le nom d'une lame déjà importée.
 */
export default function UploadMedicalImage({ patients, initialPatientId, onClose, onUploaded }: UploadMedicalImageProps) {
  const [patientId, setPatientId] = useState(initialPatientId ? String(initialPatientId) : '');
  const preset = patients.find((patient) => patient.id === initialPatientId);
  const [type, setType] = useState<ImageType>('biopsy');
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // Suivi du traitement serveur d'une lame, une fois le fichier envoyé.
  const [importId, setImportId] = useState<string | null>(null);
  const [server, setServer] = useState<ServerProgress | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Fichier envoyé, réponse pas encore reçue : on interroge le serveur
  // chaque seconde pour faire avancer la barre pendant le découpage.
  const waitingServer = sending && type === 'biopsy' && progress >= 100 && importId !== null;
  useEffect(() => {
    if (!waitingServer || !importId) return;
    let active = true;
    const poll = async () => {
      try {
        const next = await getImportProgress(importId);
        if (active && next) setServer(next);
      } catch {
        /* suivi indisponible : la barre attend la réponse finale */
      }
    };
    void poll();
    const timer = window.setInterval(poll, 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [waitingServer, importId]);

  const overall = overallPercent(type, progress, server);
  const phase = phaseLabel(type, progress, server);

  const patient = patients.find((candidate) => String(candidate.id) === patientId);
  const occupied = isFull(patient, type);
  const duplicate = type === 'biopsy' ? sameSlide(patient, file) : null;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !sending) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, sending]);

  /** Changer de type invalide le fichier choisi : les extensions diffèrent. */
  const pickType = (value: ImageType) => {
    setType(value);
    setFile(null);
    setError(null);
  };

  const chooseFile = (candidate?: File) => {
    if (!candidate) return;
    if (!TYPES[type].pattern.test(candidate.name)) {
      setError(`« ${candidate.name} » n’est pas au bon format. Choisissez un fichier ${TYPES[type].hint}.`);
      return;
    }
    setError(null);
    setFile(candidate);
  };

  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    chooseFile(event.dataTransfer.files[0]);
  };

  const submit = async () => {
    if (!patientId || !file) {
      setError('Choisissez un dossier patient et un fichier.');
      return;
    }
    const id = type === 'biopsy' ? newImportId() : null;
    setImportId(id);
    setServer(null);
    setSending(true);
    setProgress(0);
    setError(null);
    try {
      await uploadMedicalImage(Number(patientId), type, file, setProgress, id ?? undefined);
      onUploaded();
      onClose();
    } catch (cause) {
      // Le backend refuse explicitement certains imports (dossier possedant
      // deja une lame, examen deja rattache a un autre patient...). Afficher
      // son message evite l'impression que « rien ne se passe ».
      const detail =
        axios.isAxiosError(cause) && typeof cause.response?.data?.detail === 'string'
          ? cause.response.data.detail
          : "L'envoi a échoué. Vérifiez que le service concerné répond, puis réessayez.";
      setError(detail);
    } finally {
      setSending(false);
    }
  };

  const onInput = (event: ChangeEvent<HTMLInputElement>) => {
    chooseFile(event.target.files?.[0]);
    event.target.value = ''; // permet de rechoisir le même fichier
  };

  return (
    <div className="wg-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="titre-import">
      <div className="wg-modal max-w-[640px]">
        <div className="wg-modal-head">
          <div className="min-w-0">
            <h2 id="titre-import" className="wg-modal-title">Importer une imagerie</h2>
            {preset && (
              <p className="mt-1 truncate text-[13px] text-muted">
                pour {preset.name} · <span className="wg-id">{preset.folder_id}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={sending}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line text-muted hover:border-line-strong hover:text-ink disabled:opacity-50"
            title="Fermer"
            aria-label="Fermer"
          >
            <CloseIcon fontSize="small" />
          </button>
        </div>

        <div className="wg-modal-body space-y-4">
          {!preset && (
            <div>
              <label className="wg-label" htmlFor="upload-patient">Dossier patient</label>
              <select
                id="upload-patient"
                required
                value={patientId}
                disabled={sending}
                onChange={(event) => setPatientId(event.target.value)}
                className="wg-input"
              >
                <option value="">Choisir un dossier…</option>
                {patients.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name} · {candidate.folder_id}
                    {isFull(candidate, type) ? ' (a déjà son examen)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div role="radiogroup" aria-label="Type d'imagerie" className="flex flex-col gap-3 sm:flex-row">
            <TypeCard value="biopsy" current={type} onPick={pickType} disabled={sending} />
            <TypeCard value="radiology" current={type} onPick={pickType} disabled={sending} />
          </div>

          {occupied && patient && (
            <p className="wg-note wg-note-warn" role="status">
              {`Le dossier ${deName(patient.name)} a déjà son examen. Détachez-le depuis le menu du dossier avant d’en importer un autre.`}
            </p>
          )}

          {type === 'biopsy' && patient && slideCount(patient) > 0 && !duplicate && (
            <p className="text-[13px] text-muted">
              {`Le dossier ${deName(patient.name)} contient déjà ${plural(slideCount(patient), 'lame')}. La nouvelle s’y ajoute.`}
            </p>
          )}

          {duplicate && patient && (
            <p className="wg-note wg-note-warn" role="status">
              {`Le dossier ${deName(patient.name)} contient déjà une lame « ${duplicate} ». Renommez le fichier ou supprimez l’ancienne lame avant de l’importer.`}
            </p>
          )}

          {!file ? (
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={drop}
              className={`rounded-2xl border-2 border-dashed px-6 py-9 text-center ${
                dragging ? 'border-accent bg-accent-soft' : 'border-line-strong bg-raised/50'
              }`}
            >
              <CloudUploadOutlinedIcon sx={{ fontSize: 34 }} className="mb-2 text-muted" />
              <p className="mx-auto text-[15px] font-semibold text-ink">
                Déposez votre fichier ici, ou{' '}
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="font-bold text-accent-text underline-offset-2 hover:underline"
                >
                  parcourir
                </button>
              </p>
              <p className="mx-auto mt-1 text-[13px] text-muted">Un fichier {TYPES[type].hint}</p>
              <input ref={inputRef} type="file" accept={TYPES[type].accept} onChange={onInput} className="hidden" />
            </div>
          ) : (
            /* Une lame pèse jusqu'à plusieurs gigaoctets : sans barre de
               progression, l'utilisateur croit l'application figée. */
            <div className="flex items-center gap-4 rounded-2xl border border-line p-4">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  sending ? 'bg-raised text-muted' : 'bg-accent-soft text-accent-text'
                }`}
              >
                {sending ? (
                  <InsertDriveFileOutlinedIcon sx={{ fontSize: 20 }} />
                ) : (
                  <CheckCircleOutlineIcon sx={{ fontSize: 20 }} />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="truncate text-[14px] font-bold text-ink">{file.name}</p>
                  {sending && progress < 100 && (
                    <p className="shrink-0 text-[12px] text-muted">
                      {size((file.size * progress) / 100)} sur {size(file.size)}
                    </p>
                  )}
                </div>
                {sending ? (
                  <>
                    <div
                      className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised"
                      role="progressbar"
                      aria-label={`Import de ${file.name}`}
                      aria-valuenow={overall}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuetext={`${overall} % · ${phase}`}
                    >
                      <div className="h-full bg-accent transition-all" style={{ width: `${overall}%` }} />
                    </div>
                    <p className="mt-1.5 text-[12px] text-muted" aria-live="polite">
                      {phase}
                    </p>
                  </>
                ) : (
                  <p className="text-[12px] font-semibold text-accent-text">{size(file.size)} · prêt</p>
                )}
              </div>
              {sending ? (
                <span className="w-12 shrink-0 text-right text-[14px] font-bold text-ink">{overall} %</span>
              ) : (
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-raised hover:text-ink"
                  title="Retirer ce fichier"
                  aria-label={`Retirer ${file.name}`}
                >
                  <CloseIcon sx={{ fontSize: 18 }} />
                </button>
              )}
            </div>
          )}

          {error && (
            <div className="wg-note wg-note-danger" role="alert">
              {error}
            </div>
          )}
        </div>

        <div className="wg-modal-foot">
          {sending && (
            <p className="mr-auto text-[12px] text-muted">
              {waitingServer
                ? 'Une grosse lame demande quelques minutes. Gardez cette fenêtre ouverte.'
                : 'Gardez cette fenêtre ouverte pendant l’import.'}
            </p>
          )}
          <button onClick={onClose} disabled={sending} className="wg-btn wg-btn-quiet wg-btn-lg">
            Annuler
          </button>
          <button
            onClick={submit}
            disabled={sending || !file || !patientId || occupied || Boolean(duplicate)}
            className="wg-btn wg-btn-primary wg-btn-lg"
          >
            <FileUploadOutlinedIcon fontSize="small" /> {sending ? 'Import…' : 'Importer le fichier'}
          </button>
        </div>
      </div>
    </div>
  );
}
