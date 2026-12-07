import axios from 'axios';

// L'adresse de ton backend Python
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8002';

export interface Biopsy {
  id: number;
  image_url: string;
  status: string;
  /** Date d'import (US-046) ; absente pour les lames plus anciennes. */
  created_at?: string | null;
}

export interface RadiologyStudy {
  id: number;
  orthanc_study_id: string;
  modality: string;
  description: string;
  date: string;
}

/** Avancement du dossier, calculé par le backend (dossier d'analyse le plus avancé). */
export interface PatientProgress {
  /** Étape en cours, ou `null` si aucune analyse n'est ouverte. */
  step: string | null;
  /** Diagnostic validé. */
  completed: boolean;
  /** Nombre de dossiers d'analyse ouverts. */
  analyses: number;
}

/** Praticien à qui confier la relecture d'un dossier (US-127). */
export interface Practitioner {
  id: string;
  display_name: string;
  profession?: string | null;
}

export interface Patient {
  id: number;
  name: string;
  age: number;
  folder_id: string;
  biopsies: Biopsy[];
  radiology_studies?: RadiologyStudy[];
  birth_date?: string;
  family_history?: string;
  medical_history?: string;
  progress?: PatientProgress;
  /** Dossier signalé urgent : en tête de la file (US-024). */
  urgent?: boolean;
  /** Relecteur du dossier ; `null` : non assigné (US-127). */
  reviewer?: Practitioner | null;
  /** Demande d'avis au relecteur (US-100). */
  review_status?: 'en_attente' | 'rendu' | null;
  review_requested_at?: string | null;
  created_at?: string | null;
  /** Dernière activité connue (ISO, UTC) ; `null` si inconnue (US-028). */
  last_activity?: string | null;
  /** Dernière analyse IA lancée sur le dossier (US-131). */
  ai_analysis?: {
    id: number;
    status: 'en_attente' | 'en_cours' | 'terminee' | 'echouee' | 'annulee' | 'interrompue';
    percent: number;
  } | null;
}

export interface PatientInput {
  name: string;
  age: number;
  birth_date?: string;
  family_history?: string;
  medical_history?: string;
  urgent?: boolean;
}

export const createPatient = async (patient: PatientInput): Promise<Patient> => {
  const response = await axios.post<Patient>(`${API_URL}/patients`, patient);
  return response.data;
};

export const uploadMedicalImage = async (
  patientId: number,
  type: 'biopsy' | 'radiology',
  file: File,
  onProgress: (progress: number) => void,
  /** Lame seulement : permet de suivre le traitement serveur (US-039). */
  importId?: string,
) => {
  const formData = new FormData();
  formData.append('file', file);
  const response = await axios.post(
    `${API_URL}/patients/${patientId}/upload-${type}`,
    formData,
    {
      params: importId ? { import_id: importId } : undefined,
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (event) => {
        if (event.total) onProgress(Math.round((event.loaded * 100) / event.total));
      },
    },
  );
  return response.data;
};

/**
 * Avancement du traitement serveur d'une lame en cours d'import, ou null
 * s'il n'a pas encore commencé (fichier pas encore reçu) ou est terminé.
 */
export const getImportProgress = async (importId: string): Promise<{ phase: string; percent: number } | null> => {
  try {
    const response = await axios.get<{ phase: string; percent: number }>(`${API_URL}/imports/${importId}`);
    return response.data;
  } catch (cause) {
    if (axios.isAxiosError(cause) && cause.response?.status === 404) return null;
    throw cause;
  }
};

// Fonction pour récupérer la liste des patients
/** Modifie un dossier : seuls les champs envoyés changent. */
export const updatePatient = async (
  id: number,
  changes: { urgent?: boolean; reviewer_id?: string | null },
): Promise<Patient> => {
  const response = await axios.patch<Patient>(`${API_URL}/patients/${id}`, changes);
  return response.data;
};

/** Demande l'avis d'un confrère : il devient le relecteur du dossier (US-100). */
export const requestReview = async (id: number, reviewerId: string): Promise<Patient> => {
  const response = await axios.post<Patient>(`${API_URL}/patients/${id}/avis`, { reviewer_id: reviewerId });
  return response.data;
};

/** Le relecteur sollicité indique qu'il a rendu son avis (US-100). */
export const markReviewGiven = async (id: number): Promise<Patient> => {
  const response = await axios.post<Patient>(`${API_URL}/patients/${id}/avis/rendu`);
  return response.data;
};

export const getPractitioners = async (): Promise<Practitioner[]> => {
  const response = await axios.get<Practitioner[]>(`${API_URL}/practitioners`);
  return response.data;
};

/**
 * Liste des dossiers. Une panne est REMONTÉE à l'appelant : renvoyer une
 * liste vide faisait passer un serveur injoignable pour une file vide
 * (US-021).
 */
export const getPatients = async (): Promise<Patient[]> => {
  const response = await axios.get<Patient[]>(`${API_URL}/patients`);
  return response.data;
};

export interface DeletePatientReport {
  message: string;
  minio_objects: number;
  dzi_paths: number;
  orthanc_studies_kept: number;
  warnings: string[];
}

/**
 * Supprime un patient et tout ce qui lui appartient (lame, extractions,
 * annotations, avancement du workflow, tuiles DZI).
 *
 * Les études DICOM restent dans Orthanc : purger le PACS est une opération
 * distincte, que le backend ne fait pas ici.
 */
export const deletePatient = async (id: number): Promise<DeletePatientReport> => {
  const response = await axios.delete(`${API_URL}/patients/${id}`);
  return response.data;
};

export interface DeleteBiopsyReport {
  message: string;
  minio_objects: number;
  dzi_paths: number;
  extractions_conservees: number;
  warnings: string[];
}

/** Supprime la lame d'un dossier : objet source, tuiles, puis la ligne. */
export const deleteBiopsy = async (id: number): Promise<DeleteBiopsyReport> => {
  const response = await axios.delete(`${API_URL}/biopsies/${id}`);
  return response.data;
};

/**
 * Détache un examen radiologique du dossier.
 *
 * L'étude reste dans Orthanc : elle pourra donc être réimportée, y compris
 * sur un autre dossier patient.
 */
export const deleteRadiologyStudy = async (id: number): Promise<{ message: string }> => {
  const response = await axios.delete(`${API_URL}/radiology-studies/${id}`);
  return response.data;
};
