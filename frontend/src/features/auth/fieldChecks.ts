/**
 * Vérifications des champs des écrans d'authentification (US-128) : chaque
 * message s'affiche sous son champ et dit comment le corriger.
 */

export function emailProblem(email: string): string | null {
  const value = email.trim();
  if (!value) return "Indiquez votre adresse e-mail.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return "Cette adresse n'a pas le format attendu : prenom.nom@etablissement.fr";
  }
  return null;
}
