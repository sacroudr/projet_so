import type { LigneComptage, LigneComptageN3, LigneEcart } from './types';

/**
 * Convertit une ligne d'écart en ligne de comptage (RG-05 à RG-08) : textes repris tels
 * quels (la troncature à la largeur de colonne relève de la génération), Casier =
 * Localisation, Qté compt et PMP repris ; Comptag reste vide et n'est pas porté
 * (décision du 28/11/2026 : la colonne Qté théo. est remplacée par Qté compt, remplie).
 */
export function versLigneComptage(ligne: LigneEcart): LigneComptage {
  return {
    fournisseur: ligne.fournisseur,
    constructeur: ligne.constructeur,
    reference: ligne.reference,
    designation: ligne.designation,
    casier: ligne.localisation,
    qteComptCentiemes: ligne.qteComptCentiemes,
    pmpCentimes: ligne.pmpCentimes,
  };
}

/** Ligne de la liste N°3 (D3-07) : celle de la demande 1 + Mont. Ecart repris tel quel (vide compris). */
export function versLigneComptageN3(ligne: LigneEcart): LigneComptageN3 {
  return { ...versLigneComptage(ligne), montantEcartCentimes: ligne.montantEcartCentimes };
}
