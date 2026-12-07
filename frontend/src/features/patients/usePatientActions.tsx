/**
 * Actions d'un dossier patient, communes à la vue cartes et à la vue tableau
 * (stories US-033 et US-026) : ouverture de la lame, de l'examen ou d'un
 * dossier d'analyse, import, suppressions confirmées.
 *
 * Renvoie l'action principale (celle qui fait avancer le dossier), les
 * entrées du menu « … », le message d'erreur éventuel et les modales à
 * afficher.
 */

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CloseIcon from '@mui/icons-material/Close';
import AddIcon from '@mui/icons-material/Add';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import BiotechOutlinedIcon from '@mui/icons-material/BiotechOutlined';
import CropFreeIcon from '@mui/icons-material/CropFree';
import LinkOffIcon from '@mui/icons-material/LinkOff';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import PriorityHighIcon from '@mui/icons-material/PriorityHigh';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import ForumOutlinedIcon from '@mui/icons-material/ForumOutlined';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import axios from 'axios';

import {
  deleteBiopsy,
  deletePatient,
  deleteRadiologyStudy,
  markReviewGiven,
  requestReview,
  updatePatient,
  type Biopsy,
  type Patient,
} from '../../services/api';
import { useAuth } from '../auth/authContext';
import { apiFetch } from '../../services/http';
import type { ActionItem } from '../../components/ui/ActionMenu';
import ReviewerDialog from '../../components/ReviewerDialog';
import { slideCount, slideName } from './patientStatus';

interface Extraction {
  id: number;
  filename: string;
  roi: { x: number; y: number; w: number; h: number };
  status?: string;
  owner?: string;
}

export interface PatientActionsOptions {
  onDeleted?: () => void;
  /** Ouvre l'import d'imagerie pour ce dossier. */
  onImport?: (patient: Patient) => void;
  /** Le dossier a changé (urgence…) : la file remplace sa copie. */
  onUpdated?: (patient: Patient) => void;
}

export function usePatientActions(patient: Patient, { onDeleted, onImport, onUpdated }: PatientActionsOptions) {
  const navigate = useNavigate();
  const { profile } = useAuth();

  const [extractions, setExtractions] = useState<Extraction[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [hasExtractions, setHasExtractions] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  // Choix du relecteur : « relecteur » (US-127) ou demande d'avis (US-100).
  const [reviewerMode, setReviewerMode] = useState<'relecteur' | 'avis' | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    titre: string;
    message: string;
    libelle: string;
    action: () => Promise<void>;
  } | null>(null);

  const doctorName = localStorage.getItem("biopsie_user") || "Dr. Non assigné";


  useEffect(() => {
    if (!patient.folder_id) return;

    const checkExisting = async () => {
        try {
            const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:8002';
            const res = await apiFetch(`${apiUrl}/patients/${patient.folder_id}/extractions`);
            const data = await res.json();
            if (data && data.length > 0) {
                setHasExtractions(true);
                setExtractions(data);
            } else {
                setHasExtractions(false);
            }
        } catch (e) { console.error("Erreur check extractions", e); }
    };
    checkExisting();
  }, [patient.folder_id]);

  const handleAnnotateClick = async () => {
    if (extractions.length > 0) {
        setShowModal(true);
    } else {
        openViewer();
    }
  };

  const supprimerExtraction = (id: number) =>
    demanderConfirmation(
      "Supprimer ce dossier d'analyse ?",
      'Son image extraite, ses annotations et son avancement seront perdus.',
      'Supprimer',
      () => executerSuppressionExtraction(id),
    );

  const executerSuppressionExtraction = async (id: number) => {
    try {
        const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:8002';
        const res = await apiFetch(`${apiUrl}/extractions/${id}?username=${encodeURIComponent(doctorName)}`, {
            method: 'DELETE'
        });

        if (res.ok) {
            const newExtractions = extractions.filter(ex => ex.id !== id);
            setExtractions(newExtractions);
            if (newExtractions.length === 0) setHasExtractions(false);
        } else {
            const err = await res.json();
            setErreur(typeof err.detail === 'string' ? err.detail : 'Suppression refusée.');
        }
    } catch { setErreur('Serveur injoignable.'); }
  };

  const openViewer = (extractionData?: Extraction) => {
    const mainImageUrl = (patient.biopsies && patient.biopsies.length > 0)
        ? patient.biopsies[0].image_url
        : "biopsie_cmu_1.dzi";

    navigate(`/viewer?url=${encodeURIComponent(mainImageUrl)}`, {
        state: {
            patientName: patient.name,
            folderId: patient.folder_id,
            image_url: mainImageUrl,
            roi: extractionData ? extractionData.roi : null,
            extractionId: extractionData ? extractionData.id : null,
        }
    });
  };

  const mainBiopsyUrl = (patient.biopsies && patient.biopsies.length > 0)
      ? patient.biopsies[0].image_url
      : "";

  /** Message d'erreur lisible, quelle que soit la forme de la réponse. */
  const messageErreur = (cause: unknown, repli: string): string =>
    axios.isAxiosError(cause) && typeof cause.response?.data?.detail === 'string'
      ? cause.response.data.detail
      : repli;

  /**
   * Les confirmations passent par une modale de l'application, et non par
   * `window.confirm`.
   *
   * Le dialogue natif est supprimé par le navigateur dès que l'utilisateur
   * coche « Empêcher cette page de créer des boîtes de dialogue
   * supplémentaires ». `confirm()` renvoie alors `false` immédiatement : le
   * clic ne produisait plus rien, sans le moindre message, et aucune requête
   * n'atteignait le serveur.
   */
  const demanderConfirmation = (
    titre: string,
    message: string,
    libelle: string,
    action: () => Promise<void>,
  ) => {
    setErreur(null);
    setConfirmation({ titre, message, libelle, action });
  };

  const executerConfirmation = async () => {
    if (!confirmation || busy) return;
    setBusy(true);
    try {
      // La modale reste affichée pendant toute l'opération : c'est le seul
      // retour visuel dont dispose l'utilisateur, et certaines suppressions
      // demandent plusieurs secondes.
      await confirmation.action();
      setConfirmation(null);
    } finally {
      setBusy(false);
    }
  };

  const supprimerDossier = () =>
    demanderConfirmation(
      'Supprimer ce dossier patient ?',
      `Le dossier de ${patient.name} sera définitivement supprimé : sa lame, ses ` +
        'extractions, ses annotations et son avancement. Les études DICOM restent ' +
        'dans Orthanc.',
      'Supprimer définitivement',
      async () => {
        try {
          setDeleting(true);
          const rapport = await deletePatient(patient.id);
          if (rapport.warnings?.length) {
            setErreur(`Supprimé, avec réserves : ${rapport.warnings.join(' ; ')}`);
          }
          onDeleted?.();
        } catch (cause) {
          setDeleting(false);
          setErreur(messageErreur(cause, 'Vérifiez que le backend répond.'));
        }
      },
    );

  const supprimerLame = (biopsy: Biopsy) => {
    demanderConfirmation(
      `Supprimer la lame « ${slideName(biopsy)} » ?`,
      "Son image et ses tuiles seront effacées. Les extractions déjà réalisées sont " +
        'conservées. Les autres lames du dossier ne sont pas touchées.',
      'Supprimer la lame',
      async () => {
        try {
          const rapport = await deleteBiopsy(biopsy.id);
          if (rapport.warnings?.length) {
            setErreur(`Supprimée, avec réserves : ${rapport.warnings.join(' ; ')}`);
          }
          onDeleted?.();
        } catch (cause) {
          setErreur(messageErreur(cause, 'Vérifiez que le backend répond.'));
        }
      },
    );
  };

  const supprimerRadiologie = () => {
    const study = patient.radiology_studies?.[0];
    if (!study) return;
    demanderConfirmation(
      "Détacher l'examen radiologique ?",
      "L'étude reste dans Orthanc : elle pourra être réimportée, sur ce dossier ou " +
        'sur un autre.',
      'Détacher',
      async () => {
        try {
          await deleteRadiologyStudy(study.id);
          onDeleted?.();
        } catch (cause) {
          setErreur(messageErreur(cause, 'Vérifiez que le backend répond.'));
        }
      },
    );
  };

  const basculerUrgence = async () => {
    setErreur(null);
    setBusy(true);
    try {
      onUpdated?.(await updatePatient(patient.id, { urgent: !patient.urgent }));
    } catch (cause) {
      setErreur(messageErreur(cause, "L'urgence n'a pas pu être enregistrée."));
    } finally {
      setBusy(false);
    }
  };

  const enregistrerRelecteur = async (reviewerId: string | null) => {
    setErreur(null);
    const asking = reviewerMode === 'avis';
    try {
      const updated =
        asking && reviewerId
          ? await requestReview(patient.id, reviewerId)
          : await updatePatient(patient.id, { reviewer_id: reviewerId });
      onUpdated?.(updated);
    } catch (cause) {
      setErreur(messageErreur(cause, asking ? "La demande d'avis n'a pas pu être envoyée." : "Le relecteur n'a pas pu être enregistré."));
    } finally {
      setReviewerMode(null);
    }
  };

  const avisRendu = async () => {
    setErreur(null);
    setBusy(true);
    try {
      onUpdated?.(await markReviewGiven(patient.id));
    } catch (cause) {
      setErreur(messageErreur(cause, "L'avis n'a pas pu être marqué rendu."));
    } finally {
      setBusy(false);
    }
  };

  const avisAttenduDeMoi = patient.review_status === 'en_attente' && Boolean(profile) && patient.reviewer?.id === profile?.id;

  const slides = slideCount(patient);
  const study = patient.radiology_studies?.[0];
  const openRadiology = () =>
    study && navigate(`/radiology?patient=${patient.folder_id}&study=${study.orthanc_study_id}`);

  /**
   * L'action principale dépend de ce qui fait avancer le dossier :
   * importer une imagerie, démarrer l'analyse, la reprendre ou la relire.
   */
  const primary = (() => {
    if (patient.progress?.completed) {
      return { label: 'Consulter', style: 'wg-btn-secondary', run: handleAnnotateClick };
    }
    if (hasExtractions || (patient.progress?.analyses ?? 0) > 0) {
      return { label: 'Reprendre', style: 'wg-btn-primary', run: handleAnnotateClick };
    }
    if (mainBiopsyUrl) {
      return { label: 'Commencer', style: 'wg-btn-secondary', run: () => openViewer() };
    }
    if (study) {
      return { label: "Ouvrir l'examen", style: 'wg-btn-secondary', run: openRadiology };
    }
    return { label: 'Importer', style: 'wg-btn-secondary', run: () => onImport?.(patient) };
  })();

  const menu: ActionItem[] = [
    {
      label: 'Ouvrir la lame',
      icon: <BiotechOutlinedIcon sx={{ fontSize: 18 }} />,
      onSelect: () => openViewer(),
      disabled: !mainBiopsyUrl,
    },
    {
      label: "Ouvrir l'examen radiologique",
      icon: <CropFreeIcon sx={{ fontSize: 18 }} />,
      onSelect: openRadiology,
      disabled: !study,
    },
    {
      label: `Dossiers d'analyse (${extractions.length})`,
      icon: <DescriptionOutlinedIcon sx={{ fontSize: 18 }} />,
      onSelect: () => setShowModal(true),
      disabled: extractions.length === 0,
    },
    {
      label: 'Importer une imagerie',
      icon: <CloudUploadOutlinedIcon sx={{ fontSize: 18 }} />,
      onSelect: () => onImport?.(patient),
      disabled: !onImport,
    },
    ...(avisAttenduDeMoi
      ? [
          {
            label: "Marquer l'avis rendu",
            icon: <TaskAltIcon sx={{ fontSize: 18 }} />,
            onSelect: avisRendu,
            disabled: busy || !onUpdated,
            separated: true,
          },
        ]
      : []),
    {
      label: patient.reviewer ? 'Changer de relecteur' : 'Assigner un relecteur',
      icon: <PersonOutlineIcon sx={{ fontSize: 18 }} />,
      onSelect: () => setReviewerMode('relecteur'),
      disabled: !onUpdated,
      separated: !avisAttenduDeMoi,
    },
    {
      label: patient.review_status === 'en_attente' ? 'Relancer la demande d’avis' : 'Demander un avis',
      icon: <ForumOutlinedIcon sx={{ fontSize: 18 }} />,
      onSelect: () => setReviewerMode('avis'),
      disabled: !onUpdated,
    },
    {
      label: patient.urgent ? "Retirer l'urgence" : 'Signaler urgent',
      icon: <PriorityHighIcon sx={{ fontSize: 18 }} />,
      onSelect: basculerUrgence,
      disabled: busy || !onUpdated,
    },
    // Une entrée par lame : le dossier peut en porter plusieurs (US-043).
    ...(slides === 0
      ? [{ label: 'Supprimer la lame', onSelect: () => {}, disabled: true }]
      : (patient.biopsies ?? []).map((biopsy) => ({
          label: slides === 1 ? 'Supprimer la lame' : `Supprimer la lame « ${slideName(biopsy)} »`,
          onSelect: () => supprimerLame(biopsy),
          disabled: busy,
        }))
    ).map((item, index) => ({
      ...item,
      icon: <DeleteOutlineIcon sx={{ fontSize: 18 }} />,
      danger: true,
      separated: index === 0,
    })),
    {
      label: "Détacher l'examen",
      icon: <LinkOffIcon sx={{ fontSize: 18 }} />,
      onSelect: supprimerRadiologie,
      disabled: !study || busy,
      danger: true,
    },
    {
      label: 'Supprimer le dossier',
      icon: <DeleteOutlineIcon sx={{ fontSize: 18 }} />,
      onSelect: supprimerDossier,
      disabled: deleting,
      danger: true,
    },
  ];


  const dialogs = (
    <>
      {reviewerMode && (
        <ReviewerDialog
          subtitle={patient.name}
          currentId={patient.reviewer?.id ?? null}
          mode={reviewerMode}
          excludeId={reviewerMode === 'avis' ? profile?.id : undefined}
          onClose={() => setReviewerMode(null)}
          onSave={enregistrerRelecteur}
        />
      )}

      {/* ---------- Modale : choix du dossier d'analyse ---------- */}
      {showModal && (
        <div className="wg-modal-backdrop" role="dialog" aria-modal="true">
          <div className="wg-modal max-w-md">
            <div className="wg-modal-head">
              <div className="min-w-0">
                <h4 className="wg-modal-title">Dossiers d'analyse</h4>
                <p className="truncate text-[13px] text-muted">{patient.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="wg-btn wg-btn-quiet wg-btn-icon wg-btn-sm"
                title="Fermer"
                aria-label="Fermer"
              >
                <CloseIcon fontSize="small" />
              </button>
            </div>

            <ul className="max-h-72 overflow-y-auto px-6 py-3">
              {extractions.map((file) => (
                <li
                  key={file.id}
                  className="mb-2 flex items-center gap-2 rounded-2xl border border-line p-2.5 last:mb-0 hover:border-line-strong"
                >
                  <button
                    type="button"
                    onClick={() => openViewer(file)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    title="Ouvrir ce dossier d'analyse"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-raised text-muted">
                      <DescriptionOutlinedIcon fontSize="small" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium text-ink">
                        {file.filename}
                      </span>
                      <span className="flex items-baseline gap-2 truncate text-xs text-muted">
                        <span className="truncate">Créé par {file.owner || "un auteur inconnu"}</span>
                        <span className="wg-id shrink-0 text-faint">#{file.id}</span>
                      </span>
                    </span>
                  </button>

                  {/* Seul le propriétaire peut supprimer son dossier : c'est la
                      règle de collaboration appliquée par le backend. */}
                  {file.owner === doctorName && (
                    <button
                      onClick={(e) => { e.stopPropagation(); supprimerExtraction(file.id); }}
                      className="wg-btn wg-btn-danger-quiet wg-btn-icon wg-btn-sm"
                      title="Supprimer mon dossier d'analyse"
                      aria-label="Supprimer mon dossier d'analyse"
                    >
                      <DeleteOutlineIcon fontSize="small" />
                    </button>
                  )}
                </li>
              ))}
            </ul>

            <div className="wg-modal-foot">
              <button onClick={() => setShowModal(false)} className="wg-btn wg-btn-secondary">
                Fermer
              </button>
              <button onClick={() => openViewer()} className="wg-btn wg-btn-primary">
                <AddIcon fontSize="small" /> Nouveau dossier
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------- Modale de confirmation ----------
          Voir `demanderConfirmation` : le dialogue natif du navigateur peut
          être désactivé par l'utilisateur, ce qui rendait les suppressions
          silencieusement inopérantes. */}
      {confirmation && (
        <div className="wg-modal-backdrop" style={{ zIndex: 60 }} role="dialog" aria-modal="true">
          <div className="wg-modal max-w-sm">
            <div className="wg-modal-body">
              <h4 className="wg-modal-title">{confirmation.titre}</h4>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">{confirmation.message}</p>
              {busy && (
                <p className="mt-4 flex items-center gap-2 text-xs text-muted">
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                  Opération en cours, veuillez patienter…
                </p>
              )}
            </div>
            <div className="wg-modal-foot">
              <button
                type="button"
                onClick={() => setConfirmation(null)}
                disabled={busy}
                className="wg-btn wg-btn-secondary"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={executerConfirmation}
                disabled={busy}
                autoFocus
                className="wg-btn wg-btn-danger"
              >
                {busy ? 'Suppression…' : confirmation.libelle}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  return { primary, menu, erreur, clearErreur: () => setErreur(null), dialogs };
}
