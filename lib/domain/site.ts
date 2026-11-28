import type { EnTeteInventaire } from './types';

/**
 * Nom du site et nom du fichier de sortie (décision de Sonia du 28/11/2026).
 * Module léger (sans pdf-lib) : utilisé par l'écran (récapitulatif, titre de l'onglet
 * d'impression) comme par la génération (métadonnée Title, nom de téléchargement).
 */

/**
 * Séparateur des parties du pied gauche DBS « SOCIETE - NN - SITE - UTILISATEUR » :
 * un tiret entouré d'espaces. Un tiret collé (« SAINT-OMER », « JEAN-PIERRE ») ne
 * sépare pas, il reste dans le segment.
 */
const SEPARATEUR_PIED = /\s+-\s+/;
const SEPARATEUR_SITE = ' - ';
/** Société + numéro + au moins un segment de site + utilisateur. */
const NB_SEGMENTS_MIN = 4;
/** Numéro de site DBS (« 09 », « 11 », « 13 ») ; tout nombre entier est accepté. */
const MOTIF_NUMERO_SITE = /^\d+$/;

const PREFIXE_FICHIER = 'liste_de_comptage';
const EXTENSION_PDF = '.pdf';
/** Signes diacritiques combinants (après décomposition NFD) : é → e, Ç → C. */
const DIACRITIQUES = /\p{M}+/gu;
const NON_ALPHANUMERIQUE = /[^A-Za-z0-9]+/g;
const SOULIGNES_EN_BORD = /^_+|_+$/g;

/**
 * Site du pied gauche : on retire la société (1er segment), le numéro (2e) et
 * l'utilisateur (dernier) ; le site peut lui-même contenir « - » (« AMIENS - DURY »).
 * Format inattendu (moins de 4 segments ou 2e segment non numérique) : pied gauche entier.
 */
export function extraireSite(piedGauche: string): string {
  const complet = piedGauche.trim();
  const segments = complet.split(SEPARATEUR_PIED).map((segment) => segment.trim());
  const numero = segments[1] ?? '';
  if (segments.length < NB_SEGMENTS_MIN || !MOTIF_NUMERO_SITE.test(numero)) return complet;
  return segments.slice(2, -1).join(SEPARATEUR_SITE);
}

/** Partie sûre pour un nom de fichier : accents retirés, tout autre caractère → « _ ». */
function versSegmentFichier(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(DIACRITIQUES, '')
    .replace(NON_ALPHANUMERIQUE, '_')
    .replace(SOULIGNES_EN_BORD, '');
}

/**
 * Titre du document = nom du fichier sans extension : `liste_de_comptage_<SITE>`
 * (ex. `liste_de_comptage_AMIENS_DURY`), ou `liste_de_comptage` si le site est vide.
 */
export function titreListe(entete: Pick<EnTeteInventaire, 'piedGauche'>): string {
  const site = versSegmentFichier(extraireSite(entete.piedGauche));
  return site === '' ? PREFIXE_FICHIER : `${PREFIXE_FICHIER}_${site}`;
}

/** Nom du fichier téléchargé : `liste_de_comptage_<SITE>.pdf`. */
export function nomFichierSortie(entete: Pick<EnTeteInventaire, 'piedGauche'>): string {
  return `${titreListe(entete)}${EXTENSION_PDF}`;
}
