/**
 * Types du domaine. Montants en centimes et quantités en centièmes, entiers,
 * pour éviter toute erreur d'arrondi flottant (architecture.md §4).
 */

export type Edition = 'partielle' | 'definitive';

/** En-tête et pied de page lus dans l'état « Ecarts d'inventaire ». */
export interface EnTeteInventaire {
  /**
   * Texte « Inventaire du … » tel qu'affiché, préfixe compris
   * (ex. « Inventaire du 14/09/2026 à 07:32 »), identique sur toutes les pages.
   */
  dateInventaire: string;
  edition: Edition;
  /** Pied de page gauche, repris tel quel (société - site - utilisateur). */
  piedGauche: string;
  /** Pied de page droit, repris tel quel (ex. « Dealer Business DBS 17 17.01n »). */
  piedDroit: string;
}

/** Une ligne article du tableau « Ecarts d'inventaire ». */
export interface LigneEcart {
  /** Numéro de page (1-based) du PDF source. */
  page: number;
  fournisseur: string;
  constructeur: string;
  reference: string;
  designation: string;
  /** Localisation (casier) ; chaîne vide si absente. */
  localisation: string;
  famille: string;
  /** Date (ou date / heure) telle qu'affichée, `jj/mm/aaaa[ hh:mm]`. */
  date: string;
  qteTheoCentiemes: number;
  qteComptCentiemes: number;
  qteStockCentiemes: number;
  ecartCentiemes: number;
  pmpCentimes: number;
  /** Mont. Ecart ; null quand la cellule est vide (PMP = 0). */
  montantEcartCentimes: number | null;
  /** Texte brut de la ligne, pour les messages d'anomalie. */
  texteBrut: string;
}

/** Une ligne de la liste de comptage générée (RG-04 à RG-08). */
export interface LigneComptage {
  fournisseur: string;
  constructeur: string;
  reference: string;
  designation: string;
  /** = Localisation de l'état d'écarts. */
  casier: string;
  pmpCentimes: number;
}

/**
 * Ligne de la liste de comptage N°3 (demande 3, D3-07) : celle de la demande 1, plus la
 * Qté compt de l'état (colonne « Qté compt », que la demande 1 n'imprime plus depuis le
 * 30/11/2026) et le Mont. Ecart (imprimé à la place du PMP) ; null quand DBS laisse la
 * cellule vide.
 */
export interface LigneComptageN3 extends LigneComptage {
  /** = Qté compt de l'état d'écarts, en centièmes. */
  qteComptCentiemes: number;
  montantEcartCentimes: number | null;
}

/**
 * Portée d'une anomalie : « ligne » = une ligne du tableau en cause (texte brut affiché) ;
 * « etat » = constat global sur l'état (colonnes introuvables, dates, comptage des lignes).
 */
export type PorteeAnomalie = 'ligne' | 'etat';

/** Ligne non reconnue ou incohérence détectée. */
export interface Anomalie {
  page: number;
  texteBrut: string;
  raison: string;
  /** true : la génération est bloquée (RG-15). */
  bloquante: boolean;
  portee: PorteeAnomalie;
}

/** Constats de lecture utilisés par les contrôles de cohérence (architecture.md §5). */
export interface DiagnosticLecture {
  /** Numéros (1-based) des pages « Ecarts d'inventaire » lues. */
  pagesEcarts: number[];
  /** Numéros des pages d'un autre état, ignorées (ex. « Réajustement valeur stock »). */
  pagesIgnorees: number[];
  /** Textes « Inventaire du … » distincts trouvés sur les pages d'écarts. */
  datesInventaire: string[];
  /** Nombre de cellules de la colonne Date contenant une date valide. */
  nbDatesTrouvees: number;
}

/** Résultat complet de la lecture d'un état d'écarts. */
export interface ResultatLecture {
  entete: EnTeteInventaire;
  lignes: LigneEcart[];
  anomalies: Anomalie[];
  /** « Valeur des écarts » lue en fin d'état ; null si introuvable. */
  valeurEcartsCentimes: number | null;
  diagnostic: DiagnosticLecture;
}

// ---------------------------------------------------------------------------
// Demande 2 : tri d'une « Liste de comptage » DBS
// ---------------------------------------------------------------------------

/** En-tête et pied de page lus dans une « Liste de comptage » DBS. */
export interface EnTeteListe {
  /** « Inventaire du … » tel qu'affiché, préfixe compris, identique sur toutes les pages. */
  dateInventaire: string;
  /** Numéro qui suit « Listing n° » (« 1 ») ; chaîne vide s'il est absent. */
  numeroListing: string;
  /** Lignes du bloc des filtres, dans l'ordre (la 1re est le critère de tri DBS). */
  filtres: string[];
  /** Pied de page gauche, repris tel quel (société - site - utilisateur). */
  piedGauche: string;
  /** Pied de page droit, repris tel quel ; chaîne vide si absent (cas du modèle DBS). */
  piedDroit: string;
  /**
   * Intitulé de la dernière colonne tel qu'imprimé dans l'entrée : « PA » (modèle DBS) ou
   * « PMP » (export réel de SECLIN). Repris tel quel dans la sortie et dans l'aperçu.
   */
  intitulePrix: string;
  /**
   * Rangée « Total valorisation » imprimée sous le tableau de la dernière page de l'entrée ;
   * null si absente. Ce n'est pas un article : elle est reproduite telle quelle en bas de la
   * dernière page de la liste triée.
   */
  totalValorisation: RangeeTotalListe | null;
}

/** Rangée de total d'une liste de comptage (« Total valorisation », « 15259.64 »), textes tels qu'imprimés. */
export interface RangeeTotalListe {
  libelle: string;
  /** Valeur telle qu'imprimée, jamais reformatée (DBS l'imprime au point décimal : « 15259.64 »). */
  valeur: string;
}

/**
 * Une ligne d'une « Liste de comptage » DBS. Les textes sont repris tels quels (coupes DBS
 * comprises) ; Qté théo., Comptag et PA gardent aussi leur texte d'origine, réimprimé à
 * l'identique, la valeur numérique ne servant qu'au contrôle de bonne lecture.
 */
export interface LigneListe {
  /** Numéro de page (1-based) du PDF source. */
  page: number;
  fournisseur: string;
  constructeur: string;
  reference: string;
  designation: string;
  /** Casier ; chaîne vide si absent. */
  casier: string;
  /** Qté théo. telle qu'affichée (« -1,00 ») ; absente de la liste triée (D2-04). */
  qteTheo: string;
  /** Comptag tel qu'affiché (vide en général). */
  comptage: string;
  /** PA (ou PMP, selon l'intitulé de l'entrée) tel qu'affiché (« 1 374,80 »). */
  pa: string;
  /** Texte brut de la ligne, pour les messages d'anomalie. */
  texteBrut: string;
}

/** Constats de lecture d'une liste de comptage (contrôle de complétude). */
export interface DiagnosticListe {
  /** Pages titrées « LISTE DE COMPTAGE » lues. */
  pagesListe: number[];
  /** Pages d'un autre document, ignorées. */
  pagesIgnorees: number[];
  /** Textes « Inventaire du … » distincts. */
  datesInventaire: string[];
  /**
   * Rangées du tableau comptées indépendamment des lignes lues : rangées tracées (cadres
   * des cellules) quand le PDF livre ses traits, sinon bandes de texte du tableau.
   */
  nbRangeesTableau: number;
}

/** Résultat complet de la lecture d'une « Liste de comptage ». */
export interface ResultatLectureListe {
  entete: EnTeteListe;
  lignes: LigneListe[];
  anomalies: Anomalie[];
  diagnostic: DiagnosticListe;
}
