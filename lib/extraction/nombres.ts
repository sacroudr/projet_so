import { FormatInvalideError } from '../erreurs';

/**
 * Nombres au format français DBS (« 1 374,80 », « -2 749,60 », « 2,98 », « 0 »),
 * convertis en entiers de centièmes par arithmétique sur la chaîne : aucun flottant.
 */

/** Espaces pouvant séparer les milliers : espace, insécable, fine insécable, fine. */
const ESPACES_MILLIERS = /[    ]/g;
/** Signes moins acceptés : trait d'union-moins ASCII et signe moins Unicode. */
const SIGNE_MOINS = /^[-−]/;
/** Sans séparateur : chiffres, décimales optionnelles (1 ou 2 chiffres). */
const FORMAT_SIMPLE = /^\d+(?:,\d{1,2})?$/;
/** Avec séparateurs : groupes de 3 chiffres après le premier groupe. */
const FORMAT_GROUPE = /^\d{1,3}(?: \d{3})+(?:,\d{1,2})?$/;
const CENTIEMES_PAR_UNITE = 100;
const SEPARATEUR_MILLIERS_DBS = ' ';

/** Lecture tolérante : renvoie null si le texte n'est pas un nombre français valide. */
export function essayerCentiemes(texte: string): number | null {
  const brut = texte.trim();
  const negatif = SIGNE_MOINS.test(brut);
  // Les séparateurs de milliers sont unifiés en espace simple pour valider les groupes.
  const corps = (negatif ? brut.slice(1) : brut).replace(ESPACES_MILLIERS, ' ');

  if (!FORMAT_SIMPLE.test(corps) && !FORMAT_GROUPE.test(corps)) return null;

  const [partieEntiere = '', partieDecimale = ''] = corps.replace(/ /g, '').split(',');
  const centiemes =
    Number.parseInt(partieEntiere, 10) * CENTIEMES_PAR_UNITE +
    Number.parseInt(partieDecimale.padEnd(2, '0'), 10);

  if (!Number.isSafeInteger(centiemes)) return null;
  // `|| 0` évite le -0 pour « -0,00 ».
  return negatif ? -centiemes || 0 : centiemes;
}

/** « 1 374,80 » → 137480 ; « -2,98 » → -298. Lève FormatInvalideError sur un format invalide. */
export function versCentiemes(texte: string): number {
  const valeur = essayerCentiemes(texte);
  if (valeur === null) throw new FormatInvalideError(texte, 'un nombre au format français');
  return valeur;
}

/** 137480 → « 1 374,80 » (format français DBS, séparateur de milliers = espace simple). */
export function formaterCentimes(centimes: number): string {
  if (!Number.isSafeInteger(centimes)) {
    throw new FormatInvalideError(String(centimes), 'un nombre entier de centimes');
  }
  const absolu = Math.abs(centimes);
  const unites = Math.trunc(absolu / CENTIEMES_PAR_UNITE).toString();
  const decimales = (absolu % CENTIEMES_PAR_UNITE).toString().padStart(2, '0');
  const unitesGroupees = unites.replace(/\B(?=(\d{3})+(?!\d))/g, SEPARATEUR_MILLIERS_DBS);
  return `${centimes < 0 ? '-' : ''}${unitesGroupees},${decimales}`;
}

/**
 * Valeur de total imprimée par DBS (ex. « Total valorisation 15259.64 », point décimal)
 * → format français DBS « 15 259,64 » (décision de Sonia, 29/11/2026). Accepte aussi la
 * virgule et les espaces de milliers. Texte rendu tel quel s'il n'est pas un nombre.
 */
export function formaterValeurTotal(texte: string): string {
  const brut = texte.trim();
  const m = /^(-?)(\d[\d   ]*)(?:[.,](\d{1,2}))?$/.exec(brut);
  if (m === null) return brut;
  const [, signe = '', entier = '', decimales = ''] = m;
  const centimes =
    Number.parseInt(entier.replace(/[\s  ]/g, ''), 10) * CENTIEMES_PAR_UNITE +
    Number.parseInt(decimales.padEnd(2, '0'), 10);
  if (!Number.isSafeInteger(centimes)) return brut;
  return formaterCentimes(signe === '-' ? -centimes || 0 : centimes);
}
