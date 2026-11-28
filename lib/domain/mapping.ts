import type { LigneComptage, LigneEcart } from './types';

/**
 * Convertit une ligne d'écart en ligne de comptage (RG-05 à RG-08) : textes repris tels
 * quels (la troncature à la largeur de colonne relève de la génération), Casier =
 * Localisation, PMP repris ; Qté théo. et Comptag restent vides et ne sont pas portés.
 */
export function versLigneComptage(ligne: LigneEcart): LigneComptage {
  return {
    fournisseur: ligne.fournisseur,
    constructeur: ligne.constructeur,
    reference: ligne.reference,
    designation: ligne.designation,
    casier: ligne.localisation,
    pmpCentimes: ligne.pmpCentimes,
  };
}
