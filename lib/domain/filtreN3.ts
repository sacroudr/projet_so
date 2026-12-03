import { versLigneComptageN3 } from './mapping';
import { trierLignes } from './tri';
import type { LigneComptageN3, LigneEcart } from './types';

/**
 * Filtre de la demande 3 (décision de la cliente du 30/11/2026, remplace D3-03 à D3-06 ; seuil
 * du montant abaissé de 150 € à 100 € le 03/12/2026) : un
 * article de l'état des écarts du 2ᵉ comptage figure sur la liste de comptage N°3 s'il présente
 * un GROS écart, c'est-à-dire s'il respecte AU MOINS UNE des deux conditions :
 *  - condition 1 : |Ecart| ≥ SEUIL_ECART (bornes incluses : -5 ou 5 sont retenus) ;
 *  - condition 2 : |Mont. Ecart| ≥ SEUIL_MONTANT_ECART_EUROS (100 €, bornes incluses), un Mont. Ecart
 *    vide (PMP 0,00 dans DBS) valant 0 € et ne remplissant donc jamais cette condition.
 * Il est écarté si |Ecart| < SEUIL_ECART ET |Mont. Ecart| < SEUIL_MONTANT_ECART_EUROS.
 *
 * Calculs en entiers (centièmes de quantité, centimes d'euro), jamais en flottants : « 5,00 »
 * et « 100,00 » sont retenus, « 4,99 » et « 99,99 » ne le sont pas.
 *
 * Pour changer un seuil, modifier UNIQUEMENT les deux constantes ci-dessous (en unités) : les
 * comparaisons, le rappel affiché à l'écran et la description de l'onglet en découlent.
 */

/** Condition 1 : écart minimal en quantité, en valeur absolue (unités, borne incluse). */
export const SEUIL_ECART = 5;
/** Condition 2 : montant de l'écart minimal, en valeur absolue (euros, borne incluse). */
export const SEUIL_MONTANT_ECART_EUROS = 100;

/** Quantités en centièmes et montants en centimes (types.ts) : 1 unité = 100. */
const CENTIEMES_PAR_UNITE = 100;
export const SEUIL_ECART_CENTIEMES = SEUIL_ECART * CENTIEMES_PAR_UNITE;
export const SEUIL_MONTANT_ECART_CENTIMES = SEUIL_MONTANT_ECART_EUROS * CENTIEMES_PAR_UNITE;

/** Ce dont le filtre a besoin d'une ligne de l'état des écarts. */
export type CleFiltreN3 = Pick<LigneEcart, 'ecartCentiemes' | 'montantEcartCentimes'>;

/** Condition 1 : Ecart ≤ -5 ou ≥ 5, bornes incluses. */
export function respecteConditionEcart(ligne: CleFiltreN3): boolean {
  return Math.abs(ligne.ecartCentiemes) >= SEUIL_ECART_CENTIEMES;
}

/** Condition 2 : Mont. Ecart ≤ -100 € ou ≥ 100 €, bornes incluses ; vide = 0 € (non respectée). */
export function respecteConditionMontant(ligne: CleFiltreN3): boolean {
  return Math.abs(ligne.montantEcartCentimes ?? 0) >= SEUIL_MONTANT_ECART_CENTIMES;
}

/** Retenu s'il respecte au moins une condition (gros écart en quantité ou en valeur). */
export function estRetenuN3(ligne: CleFiltreN3): boolean {
  return respecteConditionEcart(ligne) || respecteConditionMontant(ligne);
}

/** Partage des lignes, dans l'ordre d'origine : retenues (sur la liste) et écartées. */
export function filtrerN3<T extends CleFiltreN3>(
  lignes: readonly T[],
): { retenues: T[]; ecartees: T[] } {
  const retenues: T[] = [];
  const ecartees: T[] = [];
  for (const ligne of lignes) (estRetenuN3(ligne) ? retenues : ecartees).push(ligne);
  return { retenues, ecartees };
}

/**
 * Lignes imprimées sur la liste N°3 : articles retenus (gros écarts), convertis (D3-07) et triés
 * comme la demande 1 (D3-08 : sans casier en tête, puis casier et référence, ordre DBS).
 * Source unique pour l'écran (récapitulatif, aperçu) et la génération du PDF.
 */
export function preparerLignesN3(lignes: readonly LigneEcart[]): {
  lignes: LigneComptageN3[];
  nbEcartees: number;
} {
  const { retenues, ecartees } = filtrerN3(lignes);
  return { lignes: trierLignes(retenues.map(versLigneComptageN3)), nbEcartees: ecartees.length };
}

/**
 * Valeur des écarts de la liste N°3 (décision du 03/12/2026) : somme des Mont. Ecart des seuls
 * articles RETENUS, calculée par l'outil (≠ « Valeur des écarts » imprimée par DBS, qui porte sur
 * tout l'état). Un Mont. Ecart vide (PMP 0,00) compte pour 0. En centimes entiers.
 */
export function valeurEcartsN3(lignes: readonly { montantEcartCentimes: number | null }[]): number {
  return lignes.reduce((somme, ligne) => somme + (ligne.montantEcartCentimes ?? 0), 0);
}

/** Rappel des conditions en une ligne : « Écart ≤ -5 ou ≥ 5, ou Mont. Ecart ≤ -100 € ou ≥ 100 € ». */
export const RAPPEL_CONDITIONS_N3 =
  `Écart ≤ -${SEUIL_ECART} ou ≥ ${SEUIL_ECART}, ` +
  `ou Mont. Ecart ≤ -${SEUIL_MONTANT_ECART_EUROS} € ou ≥ ${SEUIL_MONTANT_ECART_EUROS} €`;
