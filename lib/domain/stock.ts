/**
 * Demande 4 — données lues dans les exports Excel DBS (stocks et écarts d'inventaire), communes
 * à la lecture (lib/extraction/lireExportsStock.ts), au contrôle (controleStock.ts) et à l'écran.
 * Quantités en centièmes, montants en centimes (entiers).
 */

export type Valorisation = 'PMP' | 'PA';

/** Ligne d'article d'un stock. */
export interface ArticleStock {
  constructeur: string;
  reference: string;
  designation: string;
  casier: string;
  qteCentiemes: number;
  prixUnitaireCentimes: number;
  valeurCentimes: number;
}

/** Ligne d'une liste d'écarts. */
export interface EcartStock {
  fournisseur: string;
  constructeur: string;
  reference: string;
  designation: string;
  localisation: string;
  qteTheoCentiemes: number;
  qteComptCentiemes: number;
  ecartCentiemes: number;
  pmpCentimes: number;
  /** « Mont. Ecart » ; vide dans DBS (PMP 0) → 0. */
  montantEcartCentimes: number;
  montantVide: boolean;
}

/** Date et heure DBS (« 14/09/2026 à 07:44 ») et valeur triable (aaaammjjhhmm). */
export interface Horodatage {
  texte: string;
  tri: number;
}

interface ExportCommun {
  /** Pied de page gauche (« SOCIETE - NN - SITE - UTILISATEUR »). */
  piedGauche: string;
  /** Site extrait du pied (« CAEN - VERSON »). */
  site: string;
  /** Avertissements de lecture, non bloquants (doublons fusionnés…). */
  avertissements: string[];
}

export interface ExportStock extends ExportCommun {
  nature: 'stock';
  valorisation: Valorisation;
  /** « EDITION DU STOCK au » : jj/mm/aaaa. */
  dateStock: string;
  /** « Le jj/mm/aaaa à hh:mm » : date d'édition (la plus ancienne = stock initial). */
  editeLe: Horodatage;
  /** Articles par clé Constructeur + Référence (voir cleArticle). */
  articles: Map<string, ArticleStock>;
}

export interface ExportEcarts extends ExportCommun {
  nature: 'ecarts';
  /** « Inventaire du jj/mm/aaaa à hh:mm ». */
  inventaireDu: Horodatage;
  /** Date seule de l'inventaire : jj/mm/aaaa. */
  dateInventaire: string;
  editeLe: Horodatage | null;
  lignes: Map<string, EcartStock>;
  /** « Valeur des écarts » DBS, non arrondie (ex. -16453,22641), en euros ; null si absente. */
  valeurEcartsDbs: number | null;
}

/**
 * « EDITION DU STOCK NEGATIF au jj/mm/aaaa » (Valorisé par le PMP) : articles en stock négatif,
 * absents de l'export « Stock ». Quantités et valeurs négatives, telles que DBS les édite.
 */
export interface ExportStockNegatif extends ExportCommun {
  nature: 'stockNegatif';
  valorisation: Valorisation;
  dateStock: string;
  editeLe: Horodatage;
  articles: Map<string, ArticleStock>;
}

export type ExportDbs = ExportStock | ExportEcarts | ExportStockNegatif;

/** Séparateur de la clé (caractère de contrôle « séparateur d'unité », absent des textes DBS). */
const SEPARATEUR_CLE = '\u001f';

/** Clé d'un article : Constructeur + Référence (une référence peut exister chez deux constructeurs). */
export function cleArticle(constructeur: string, reference: string): string {
  return `${constructeur.trim()}${SEPARATEUR_CLE}${reference.trim()}`;
}
