import { formaterCentimes } from '../extraction/nombres';

/**
 * Demande 4 — formats d'affichage du contrôle du stock (écran et textes du classeur) :
 * quantités en centièmes (« 21 707,7 », au moins une décimale, deux au plus), montants en
 * centimes (« 611 471,76 € »), avec signe explicite pour les écarts (« +33,0 », « -23,77 € »).
 */

const ESPACE_INSECABLE = ' ';

/** 2170770 → « 21 707,7 » ; 3300 → « 33,0 » ; 25 → « 0,25 ». */
export function formaterQuantite(centiemes: number): string {
  return formaterCentimes(centiemes).replace(/(,\d)0$/, '$1');
}

/** Quantité avec signe : « +33,0 », « -1,0 », « 0,0 ». */
export function formaterQuantiteSignee(centiemes: number): string {
  return `${centiemes > 0 ? '+' : ''}${formaterQuantite(centiemes)}`;
}

/** 61147176 → « 611 471,76 € ». */
export function formaterMontant(centimes: number): string {
  return `${formaterCentimes(centimes)}${ESPACE_INSECABLE}€`;
}

/** Montant avec signe : « +7 673,63 € », « -237,70 € », « 0,00 € ». */
export function formaterMontantSigne(centimes: number): string {
  return `${centimes > 0 ? '+' : ''}${formaterMontant(centimes)}`;
}
