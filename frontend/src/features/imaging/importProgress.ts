/**
 * Pourcentage d'un import d'imagerie, de l'envoi jusqu'à la fin du
 * traitement serveur (US-039).
 *
 * Une lame passe par trois étapes : l'envoi du fichier (mesuré par le
 * navigateur), puis, sur le serveur, son stockage et son découpage en tuiles
 * (lus sur GET /imports/{id}). La barre couvre les trois : elle n'atteint
 * 100 % que lorsque la lame est prête à être ouverte.
 *
 * Un examen radiologique n'a pas de suivi serveur : son enregistrement est
 * bref, la barre attend à 99 % la réponse du serveur.
 */

export type ImportKind = 'biopsy' | 'radiology';

/** Avancement renvoyé par le serveur pour une lame. */
export interface ServerProgress {
  phase: string;
  percent: number;
}

/** Part de l'envoi du fichier dans le pourcentage global d'une lame. */
export const UPLOAD_SHARE = 40;

/** Pourcentage global, de 0 à 99 tant que le serveur n'a pas répondu. */
export function overallPercent(kind: ImportKind, uploadPercent: number, server: ServerProgress | null): number {
  const upload = Math.max(0, Math.min(100, uploadPercent));
  let overall: number;
  if (kind === 'radiology') {
    overall = upload;
  } else {
    const serverPart = server ? Math.max(0, Math.min(100, server.percent)) : 0;
    overall = (upload * UPLOAD_SHARE) / 100 + (serverPart * (100 - UPLOAD_SHARE)) / 100;
  }
  // 100 % n'est affiché qu'à la réponse finale du serveur.
  return Math.min(99, Math.round(overall));
}

/** Étape en cours, en clair. */
export function phaseLabel(kind: ImportKind, uploadPercent: number, server: ServerProgress | null): string {
  if (uploadPercent < 100) return 'Envoi du fichier';
  if (kind === 'radiology') return 'Enregistrement de l’examen';
  if (!server) return 'Fichier reçu, préparation de la lame';
  if (server.phase === 'decoupage') return 'Découpage de la lame pour la visionneuse';
  return 'Enregistrement de la lame';
}

/** Identifiant d'import, unique pour ce navigateur. */
export function newImportId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `imp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
