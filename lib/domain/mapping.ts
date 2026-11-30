import type { LigneComptage, LigneComptageN3, LigneEcart } from './types';

/**
 * Convertit une ligne d'écart en ligne de comptage (RG-05 à RG-08) : textes repris tels
 * quels (la troncature à la largeur de colonne relève de la génération), Casier =
 * Localisation, PMP repris ; Comptag reste vide et n'est pas porté. Qté compt n'est plus
 * imprimée par la demande 1 (décision du 30/11/2026) : seule la N°3 la porte.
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

/**
 * Ligne de la liste N°3 (D3-07) : celle de la demande 1 + Qté compt et Mont. Ecart repris
 * tels quels (vide compris).
 */
export function versLigneComptageN3(ligne: LigneEcart): LigneComptageN3 {
  return {
    ...versLigneComptage(ligne),
    qteComptCentiemes: ligne.qteComptCentiemes,
    montantEcartCentimes: ligne.montantEcartCentimes,
  };
}
