/**
 * Gabarit DBS de la « Liste de comptage » (architecture.md §6, RG-04, RG-12 à RG-14).
 *
 * Valeurs mesurées sur tests/fixtures/modele.pdf avec scripts/mesurer-gabarit.ts
 * (sortie brute : scripts/mesures-modele.json). Pages 1, 2 et 3 : tracés
 * strictement identiques ; dernière page (28) : seules les lignes utilisées
 * sont quadrillées.
 *
 * Conventions :
 *  - points PDF, origine en bas à gauche (repère pdf-lib) ;
 *  - `y` d'un texte = ligne de base ;
 *  - `x` d'un texte = début (alignement gauche), fin (droite) ou centre (centre) ;
 *  - les rectangles sont donnés par l'axe de leur trait (pdf-lib `drawRectangle`
 *    avec `borderWidth` trace lui aussi centré sur le contour).
 *
 * DBS raisonne en millimètres : origine du dessin à 10 mm du bord gauche et du
 * haut, trait de 0,1 mm, pas de ligne de 5 mm, colonnes sur une grille entière
 * en mm. Les écarts de ±0,28 pt constatés d'une ligne à l'autre du modèle sont
 * des arrondis de DBS, invisibles : on retient la grille théorique.
 */

const POINTS_PAR_MM = 72 / 25.4;
/** Convertit des millimètres en points, arrondi au centième. */
const mm = (millimetres: number): number => Math.round(millimetres * POINTS_PAR_MM * 100) / 100;

// ---------------------------------------------------------------------------
// Page, traits, polices
// ---------------------------------------------------------------------------

/** A4 portrait, mesuré 595,2756 × 841,8898 pt. */
export const PAGE = { largeur: mm(210), hauteur: mm(297) } as const;

/** Épaisseur unique de tous les traits du modèle : 0,283 pt (0,1 mm). */
export const EPAISSEUR_TRAIT = 0.283;
const DEMI_TRAIT = EPAISSEUR_TRAIT / 2;

/** Polices DBS : Helvetica / Helvetica-Bold (non intégrées), remplacées par Arimo (métriques Arial). */
export type Graisse = 'normale' | 'grasse';
export const FICHIERS_POLICE: Readonly<Record<Graisse, string>> = {
  normale: '/fonts/Arimo-Regular.ttf',
  grasse: '/fonts/Arimo-Bold.ttf',
};

/** Tailles de police mesurées (pt). Le titre fait 26 pt (et non ≈ 22 pt comme estimé). */
export const TAILLES_POLICE = {
  titre: 26,
  entete: 10,
  cadres: 8,
  intitulesColonnes: 8,
  corps: 7,
  pied: 8,
} as const;

export type Alignement = 'gauche' | 'droite' | 'centre';

export interface PositionTexte {
  /** Début, fin ou centre du texte selon `alignement`. */
  x: number;
  /** Ligne de base. */
  y: number;
  alignement: Alignement;
  taille: number;
  graisse: Graisse;
}

export interface Rectangle {
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

export interface SegmentHorizontal {
  x1: number;
  x2: number;
  y: number;
}

export interface SegmentVertical {
  x: number;
  y1: number;
  y2: number;
}

// ---------------------------------------------------------------------------
// Marges
// ---------------------------------------------------------------------------

/**
 * Marges du dessin : 10 mm à gauche, à droite et en haut. Les textes sont
 * décalés de ≈ 1 mm à l'intérieur des cadres (31,23 pt à gauche ; 564,19 pt
 * pour la fin des textes alignés à droite : date, « Page n° », PMP).
 */
export const MARGES = {
  gauche: mm(10),
  droite: PAGE.largeur - mm(10),
  haut: PAGE.hauteur - mm(10),
  texteGauche: 31.23,
  texteDroite: 564.19,
} as const;

const CENTRE_PAGE = PAGE.largeur / 2;

// ---------------------------------------------------------------------------
// En-tête (RG-13, RG-10, RG-14)
// ---------------------------------------------------------------------------

export const ENTETE = {
  /** Texte fixe à gauche, Helvetica 10 normal. */
  dealer: {
    texte: 'Dealer Business DBS 1',
    position: {
      x: MARGES.texteGauche,
      y: 803.11,
      alignement: 'gauche',
      taille: TAILLES_POLICE.entete,
      graisse: 'normale',
    },
  },
  /** « Le jj/mm/aaaa à hh:mm » (date de génération), aligné à droite. */
  dateGeneration: {
    position: {
      x: MARGES.texteDroite,
      y: 803.11,
      alignement: 'droite',
      taille: TAILLES_POLICE.entete,
      graisse: 'normale',
    },
  },
  /** Cadre du titre : 10 → 200 mm, 11 mm de haut. */
  cadreTitre: { x: 28.49, y: 767.99, largeur: 538.3, hauteur: 30.9 } satisfies Rectangle,
  /** Centré sur la page (mesuré : centre 297,60 pt). */
  titre: {
    texte: 'LISTE DE COMPTAGE',
    position: {
      x: CENTRE_PAGE,
      y: 774.07,
      alignement: 'centre',
      taille: TAILLES_POLICE.titre,
      graisse: 'grasse',
    },
  },
  /** « Inventaire du jj/mm/aaaa à hh:mm » repris du fichier d'écarts (RG-10), centré. */
  inventaire: {
    position: {
      x: CENTRE_PAGE,
      y: 757.27,
      alignement: 'centre',
      taille: TAILLES_POLICE.entete,
      graisse: 'grasse',
    },
  },
  /** Le modèle DBS affiche « Listing n° 1 » ; les listes générées impriment « Comptage n° » (décision du 29/11/2026). */
  listing: {
    texte: 'Comptage n°',
    position: {
      x: MARGES.texteGauche,
      y: 743.11,
      alignement: 'gauche',
      taille: TAILLES_POLICE.entete,
      graisse: 'grasse',
    },
  },
  /** « Page n° X », aligné à droite. */
  page: {
    prefixe: 'Page n° ',
    position: {
      x: MARGES.texteDroite,
      y: 743.11,
      alignement: 'droite',
      taille: TAILLES_POLICE.entete,
      graisse: 'grasse',
    },
  },
  /**
   * « Zone B » / « Sans casier » (décision du 03/12/2026, absent du modèle DBS) : sur la ligne
   * de « Comptage n° » et « Page n° », centré sur la page (axe du titre et de l'inventaire),
   * dans la police et la taille de « Page n° ».
   */
  zone: {
    position: {
      x: CENTRE_PAGE,
      y: 743.11,
      alignement: 'centre',
      taille: TAILLES_POLICE.entete,
      graisse: 'grasse',
    },
  },
} as const satisfies Record<
  string,
  { texte?: string; prefixe?: string; position: PositionTexte } | Rectangle
>;

// ---------------------------------------------------------------------------
// Bloc des 7 filtres (gauche)
// ---------------------------------------------------------------------------

const X_TEXTE_FILTRES = MARGES.texteGauche;

/**
 * Cadre unique de 28,49 à 357,02 pt (10 → 126 mm), avec un trait horizontal
 * sous la première ligne « Tri par casier et référence ». Les 6 autres lignes
 * ne sont pas séparées. Textes Helvetica-Bold 8, lignes de base mesurées
 * (pas ≈ 14,17 pt, la dernière ligne est un peu plus serrée).
 */
export const FILTRES = {
  cadre: { x: 28.49, y: 641.78, largeur: 328.53, hauteur: 97.58 } satisfies Rectangle,
  separateur: { x1: 28.49, x2: 357.02, y: 725.47 } satisfies SegmentHorizontal,
  lignes: [
    { texte: 'Tri par casier et référence', y: 729.67 },
    { texte: 'Tous les constructeurs', y: 715.51 },
    { texte: 'Tous les fournisseurs', y: 701.23 },
    { texte: 'Tous les casiers', y: 687.07 },
    { texte: 'Toutes les familles', y: 672.91 },
    { texte: 'Toutes les sous-familles', y: 658.75 },
    { texte: 'Toutes les références', y: 645.91 },
  ],
  xTexte: X_TEXTE_FILTRES,
  taille: TAILLES_POLICE.cadres,
  graisse: 'grasse',
} as const;

// ---------------------------------------------------------------------------
// Cadre Comptage / Date / Heure / Signature (droite)
// ---------------------------------------------------------------------------

const CADRE_COMPTAGE: Rectangle = { x: 362.98, y: 641.78, largeur: 203.81, hauteur: 96.75 };
const CENTRE_CADRE_COMPTAGE = CADRE_COMPTAGE.x + CADRE_COMPTAGE.largeur / 2;
const X_COMPTAGE_DATE_VALEUR = 405.21;
const X_COMPTAGE_HEURE = 464.74;
const X_COMPTAGE_HEURE_VALEUR = 510.09;
const Y_COMPTAGE_SOUS_TITRE = 725.23;
const Y_COMPTAGE_SOUS_DATE = 711.06;
const Y_COMPTAGE_SOUS_SIGNATURE = 696.89;

/**
 * De haut en bas : « Comptage » (centré) ; ligne Date | (valeur) | Heure | (valeur) ;
 * « Signature de la personne qui compte » (centré) ; grande zone vide pour signer.
 */
export const CADRE_COMPTAGE_SIGNATURE = {
  cadre: CADRE_COMPTAGE,
  horizontales: [
    {
      x1: CADRE_COMPTAGE.x,
      x2: CADRE_COMPTAGE.x + CADRE_COMPTAGE.largeur,
      y: Y_COMPTAGE_SOUS_TITRE,
    },
    {
      x1: CADRE_COMPTAGE.x,
      x2: CADRE_COMPTAGE.x + CADRE_COMPTAGE.largeur,
      y: Y_COMPTAGE_SOUS_DATE,
    },
    {
      x1: CADRE_COMPTAGE.x,
      x2: CADRE_COMPTAGE.x + CADRE_COMPTAGE.largeur,
      y: Y_COMPTAGE_SOUS_SIGNATURE,
    },
  ] satisfies SegmentHorizontal[],
  /** Séparateurs de la ligne Date / Heure. */
  verticales: [X_COMPTAGE_DATE_VALEUR, X_COMPTAGE_HEURE, X_COMPTAGE_HEURE_VALEUR].map(
    (x): SegmentVertical => ({ x, y1: Y_COMPTAGE_SOUS_DATE, y2: Y_COMPTAGE_SOUS_TITRE }),
  ),
  textes: [
    { texte: 'Comptage', x: CENTRE_CADRE_COMPTAGE, y: 729.43 },
    { texte: 'Date', x: (CADRE_COMPTAGE.x + X_COMPTAGE_DATE_VALEUR) / 2, y: 715.27 },
    { texte: 'Heure', x: (X_COMPTAGE_HEURE + X_COMPTAGE_HEURE_VALEUR) / 2, y: 715.27 },
    { texte: 'Signature de la personne qui compte', x: CENTRE_CADRE_COMPTAGE, y: 700.99 },
  ],
  alignement: 'centre',
  taille: TAILLES_POLICE.cadres,
  graisse: 'grasse',
} as const;

// ---------------------------------------------------------------------------
// Tableau (RG-04 à RG-08, RG-14)
// ---------------------------------------------------------------------------

export type CleColonne =
  | 'fournisseur'
  | 'constructeur'
  | 'reference'
  | 'designation'
  | 'casier'
  | 'qteCompt'
  | 'comptage'
  | 'pmp'
  // Liste de comptage DBS (modèle et demande 2)
  | 'qteTheo'
  | 'pa'
  // Liste de comptage N°3 (demande 3)
  | 'montantEcart';

export interface Colonne {
  cle: CleColonne;
  intitule: string;
  /** Bornes théoriques de la colonne (grille mm de DBS). */
  xGauche: number;
  xDroite: number;
  largeur: number;
  alignement: 'gauche' | 'droite';
  /** Début du texte (alignement gauche) ou fin du texte (alignement droite), mesuré. */
  xTexte: number;
  /**
   * Largeur maximale du texte, en points, mesurée en Arimo Regular 7 pt sans
   * crénage (pdf-lib `widthOfTextAtSize`), espaces finaux exclus — voir
   * {@link couperALaLargeur}.
   */
  largeurUtile: number;
}

/** Bornes des 8 colonnes en mm : 10 | 26 | 42 | 75 | 128 | 154 | 169 | 184 | 200 (total 190 mm). */
const BORNES_COLONNES_MM = [10, 26, 42, 75, 128, 154, 169, 184, 200] as const;
export const BORNES_COLONNES: readonly number[] = BORNES_COLONNES_MM.map(mm);

/**
 * Largeurs utiles calibrées sur le modèle (cf. TRONCATURE ci-dessous) :
 *  - 16 mm (Fournis., Constr.) : affichés ≤ 40,06 (« ANTARES D », « FRANCE PA »),
 *    rejetés ≥ 40,83 (« CMC DISTRI », « AUTRES MA ») → 40,4 ;
 *  - Désignation : affichés ≤ 147,03 (« 2 PATINS POLYAMIDE POUR PROFIL DE PO »),
 *    rejetés ≥ 147,80 (« 1 CARTOUCHE CERAMIQUE Ø40 POUR MITI ») → 147,4 ;
 *  - Référence, Casier : aucune troncature dans le modèle (max 58,0 et 59,6) ;
 *    on applique la même marge droite que les colonnes de 16 mm (≈ 2,07 pt) ;
 *  - colonnes numériques : jamais tronquées, valeur donnée comme garde-fou.
 */
const MARGE_DROITE_TRONCATURE = 2.07;
const LARGEUR_UTILE_16_MM = 40.4;
const LARGEUR_UTILE_DESIGNATION = 147.4;
/** Marge intérieure des textes numériques alignés à droite (mesurée : 2,73 à 2,83 pt). */
const MARGE_TEXTE_DROITE = 2.83;
const MARGE_TEXTE_GAUCHE_NUMERIQUE = 2.6;

function bornes(
  index: number,
  grille: readonly number[] = BORNES_COLONNES,
): { xGauche: number; xDroite: number; largeur: number } {
  const xGauche = grille[index] ?? Number.NaN;
  const xDroite = grille[index + 1] ?? Number.NaN;
  return { xGauche, xDroite, largeur: Math.round((xDroite - xGauche) * 100) / 100 };
}

function colonneGauche(
  index: number,
  cle: CleColonne,
  intitule: string,
  xTexte: number,
  largeurUtile?: number,
  grille: readonly number[] = BORNES_COLONNES,
): Colonne {
  const b = bornes(index, grille);
  return {
    cle,
    intitule,
    ...b,
    alignement: 'gauche',
    xTexte,
    largeurUtile:
      largeurUtile ?? Math.round((b.xDroite - xTexte - MARGE_DROITE_TRONCATURE) * 100) / 100,
  };
}

function colonneDroite(
  index: number,
  cle: CleColonne,
  intitule: string,
  xTexte?: number,
  grille: readonly number[] = BORNES_COLONNES,
): Colonne {
  const b = bornes(index, grille);
  const fin = xTexte ?? Math.round((b.xDroite - MARGE_TEXTE_DROITE) * 100) / 100;
  return {
    cle,
    intitule,
    ...b,
    alignement: 'droite',
    xTexte: fin,
    largeurUtile: Math.round((fin - b.xGauche - MARGE_TEXTE_GAUCHE_NUMERIQUE) * 100) / 100,
  };
}

/**
 * Grille DBS à 8 colonnes (celle du modèle), base de la liste N°3 (JEU_N3) et du modèle DBS
 * (JEU_MODELE_DBS). La 6e, « Qté théo. » dans le modèle, y est « Qté compt » (alignée à
 * droite) ; la dernière s'intitule « PMP » (RG-08), pas « PA ». La demande 1 n'imprime plus
 * Qté compt (décision du 30/11/2026) : elle utilise JEU_ECARTS, sur la grille de JEU_TRI.
 */
export const COLONNES: readonly Colonne[] = [
  colonneGauche(0, 'fournisseur', 'Fournis.', 31.23, LARGEUR_UTILE_16_MM),
  colonneGauche(1, 'constructeur', 'Constr.', 76.59, LARGEUR_UTILE_16_MM),
  colonneGauche(2, 'reference', 'Référence', 121.59),
  colonneGauche(3, 'designation', 'Désignation', 215.19, LARGEUR_UTILE_DESIGNATION),
  colonneGauche(4, 'casier', 'Casier', 365.43),
  colonneDroite(5, 'qteCompt', 'Qté compt', 476.23),
  colonneDroite(6, 'comptage', 'Comptag'),
  colonneDroite(7, 'pmp', 'PMP', 564.2),
];

/** Grille et colonnes d'un tableau du gabarit (bornes : n + 1 abscisses pour n colonnes). */
export interface JeuColonnes {
  bornes: readonly number[];
  colonnes: readonly Colonne[];
}

/** Début du texte Casier mesuré dans le modèle (365,43 pt), relatif à sa borne gauche (128 mm). */
const DECALAGE_TEXTE_CASIER = 365.43 - mm(128);
/** Fin des PA du modèle (comme celle des PMP). */
const X_FIN_PRIX = 564.2;
/** Largeur (mm) de la colonne « Qté théo. » du modèle, rendue à Désignation en demande 2. */
const LARGEUR_QTE_THEO_MM = 15;

/**
 * Modèle DBS tel qu'exporté (tests/fixtures/modele.pdf) : Fournis. · Constr. · Référence ·
 * Désignation · Casier · Qté théo. · Comptag · PA, sur la même grille que la demande 1.
 * Sert à fabriquer des listes d'entrée réalistes (tests, exemples), jamais à une sortie.
 */
export const JEU_MODELE_DBS: JeuColonnes = {
  bornes: BORNES_COLONNES,
  colonnes: [
    ...COLONNES.slice(0, 5),
    colonneDroite(5, 'qteTheo', 'Qté théo.', 476.23),
    colonneDroite(6, 'comptage', 'Comptag'),
    colonneDroite(7, 'pa', 'PA', X_FIN_PRIX),
  ],
};

/**
 * Demande 2 (D2-04) : liste triée SANS « Qté théo. ». Ses 15 mm sont rendus à Désignation
 * (53 → 68 mm) ; Casier garde sa largeur (26 mm) et se décale d'autant ; Fournis., Constr.,
 * Référence, Comptag et PA gardent leurs bornes. Grille : 10 | 26 | 42 | 75 | 143 | 169 | 184 | 200.
 */
const BORNES_TRI_MM = [10, 26, 42, 75, 75 + 53 + LARGEUR_QTE_THEO_MM, 169, 184, 200] as const;
const BORNES_TRI: readonly number[] = BORNES_TRI_MM.map(mm);

export const JEU_TRI: JeuColonnes = {
  bornes: BORNES_TRI,
  colonnes: [
    ...COLONNES.slice(0, 3),
    colonneGauche(
      3,
      'designation',
      'Désignation',
      COLONNES[3]?.xTexte ?? Number.NaN,
      LARGEUR_UTILE_DESIGNATION + mm(LARGEUR_QTE_THEO_MM),
      BORNES_TRI,
    ),
    colonneGauche(
      4,
      'casier',
      'Casier',
      Math.round(((BORNES_TRI[4] ?? Number.NaN) + DECALAGE_TEXTE_CASIER) * 100) / 100,
      undefined,
      BORNES_TRI,
    ),
    colonneDroite(5, 'comptage', 'Comptag', undefined, BORNES_TRI),
    colonneDroite(6, 'pa', 'PA', X_FIN_PRIX, BORNES_TRI),
  ],
};

/**
 * Demande 1 (RG-04, décision du 30/11/2026) : liste des articles en écart SANS « Qté compt ».
 * Même principe que la liste triée de la demande 2 (sans Qté théo.) : on réutilise sa grille
 * (10 | 26 | 42 | 75 | 143 | 169 | 184 | 200 mm : Désignation 53 → 68 mm, Casier décalé,
 * Comptag et prix à leurs bornes), la dernière colonne étant le « PMP » de l'état d'écarts.
 */
export const JEU_ECARTS: JeuColonnes = {
  bornes: JEU_TRI.bornes,
  colonnes: JEU_TRI.colonnes.map((colonne) =>
    colonne.cle === 'pa' ? { ...colonne, cle: 'pmp', intitule: 'PMP' } : colonne,
  ),
};

/**
 * Demande 3 (D3-07) : même grille que la demande 1 (JEU_ECARTS, sans Qté compt depuis la
 * décision du 01/12/2026), la dernière colonne (« PMP ») devenant « Mont. Ecart » à la même
 * position, même largeur et même alignement à droite.
 * L'intitulé (Arimo Bold 8 pt ≈ 43,6 pt) tient dans les 16 mm (45,35 pt) de la colonne.
 */
export const JEU_N3: JeuColonnes = {
  bornes: JEU_ECARTS.bornes,
  colonnes: JEU_ECARTS.colonnes.map((colonne) =>
    colonne.cle === 'pmp' ? { ...colonne, cle: 'montantEcart', intitule: 'Mont. Ecart' } : colonne,
  ),
};

/**
 * Pas vertical d'une ligne : 5 mm exactement (mesuré 14,17 pt). Non arrondi :
 * l'erreur d'arrondi cumulée sur 40 lignes dépasserait 0,1 pt.
 */
const PAS_LIGNE = 5 * POINTS_PAR_MM;
/** Bas de la ligne d'intitulés (trait inférieur) ; sa hauteur est celle d'une cellule. */
const Y_BAS_ENTETE_TABLEAU = 620.01;

export const TABLEAU = {
  xGauche: BORNES_COLONNES[0] ?? Number.NaN,
  xDroite: BORNES_COLONNES[BORNES_COLONNES.length - 1] ?? Number.NaN,
  /**
   * DBS dessine chaque cellule comme un cadre indépendant, en retrait d'un
   * demi-trait : bords gauche/droit du tableau à 28,49 et 566,79 pt,
   * séparateurs verticaux à (borne − demi-trait), et deux traits accolés
   * entre deux lignes (haut de l'une, bas de l'autre), d'où un quadrillage
   * horizontal visuellement deux fois plus épais que le vertical.
   */
  retraitTrait: DEMI_TRAIT,
  enTete: {
    yBas: Y_BAS_ENTETE_TABLEAU,
    hauteur: 13.89,
    /** Ligne de base des intitulés, centrés dans leur colonne. */
    yTexte: 624.19,
    alignement: 'centre',
    taille: TAILLES_POLICE.intitulesColonnes,
    graisse: 'grasse',
  },
  lignes: {
    nombre: 40,
    pas: PAS_LIGNE,
    /** Bas (trait inférieur) de la 1re ligne ; ligne i : yBasPremiere − i × pas. */
    yBasPremiere: 605.84,
    /** Hauteur dessinée d'une cellule = pas − épaisseur de trait. */
    hauteurCellule: 13.89,
    /** Ligne de base du texte au-dessus du bas de la cellule. */
    decalageTexte: 4.55,
    taille: TAILLES_POLICE.corps,
    graisse: 'normale',
  },
  /**
   * Constat sur le modèle : la dernière page ne quadrille que les lignes
   * utilisées (14 cellules sur la page 28). RG-14 fixe 40 lignes par page ;
   * le choix final (cases vides ou non) revient au lot L2.
   */
  dernierePageLignesUtiliseesSeulement: true,
} as const;

/** Bas de la ligne d'index `index` (0 = première ligne article). */
export function yBasLigne(index: number): number {
  return TABLEAU.lignes.yBasPremiere - index * TABLEAU.lignes.pas;
}

/** Colonne de JEU_ECARTS par sa clé (NaN partout si absente : erreur de gabarit visible aux tests). */
function colonneEcarts(cle: CleColonne): Pick<Colonne, 'xGauche' | 'xTexte'> {
  return (
    JEU_ECARTS.colonnes.find((colonne) => colonne.cle === cle) ?? {
      xGauche: Number.NaN,
      xTexte: Number.NaN,
    }
  );
}
/** La rangée « Valeur des écarts » commence sous Casier. */
const COLONNE_DEBUT_VALEUR_ECARTS = colonneEcarts('casier');
/** Le montant s'aligne sur les PMP. */
const COLONNE_MONTANT_VALEUR_ECARTS = colonneEcarts('pmp');

/**
 * Rangée « Valeur des écarts » (décision du 28/11/2026), inspirée de l'état d'écarts DBS :
 * un cadre unique sous la dernière ligne article de la dernière page, de la colonne Casier
 * au bord droit, même hauteur et mêmes traits qu'une rangée du tableau. Libellé gras centré
 * sur Casier → Comptag, montant gras aligné à droite comme le PMP. Valeur imprimée par DBS,
 * jamais recalculée.
 */
export const VALEUR_ECARTS = {
  libelle: 'Valeur des écarts',
  xGauche: COLONNE_DEBUT_VALEUR_ECARTS.xGauche,
  xDroite: JEU_ECARTS.bornes.at(-1) ?? Number.NaN,
  /** Centre du libellé : milieu de Casier → Comptag. */
  xLibelle: (COLONNE_DEBUT_VALEUR_ECARTS.xGauche + COLONNE_MONTANT_VALEUR_ECARTS.xGauche) / 2,
  /** Fin du montant : même bord que les PMP. */
  xMontant: COLONNE_MONTANT_VALEUR_ECARTS.xTexte,
  taille: TAILLES_POLICE.intitulesColonnes,
  graisse: 'grasse',
} as const;

/**
 * Rangée « Total valorisation » d'une liste de comptage DBS (demande 2), mesurée sur l'export
 * réel de SECLIN (tests/fixtures/liste_reelle_non_triee.pdf, page 2) : rangée encadrée pleine
 * largeur (10 → 200 mm) dont le haut est celui de la rangée qui suivrait la dernière ligne,
 * plus haute qu'une rangée (17,57 pt au lieu de 13,89), un séparateur vertical au bord gauche
 * de la dernière colonne (PA / PMP). Libellé et valeur en Helvetica 7 normal (« en petit ») :
 * libellé à 38,79 pt du bord de page, valeur alignée à droite comme les PA / PMP.
 */
export const TOTAL_LISTE = {
  hauteur: 17.57,
  /** Ligne de base des textes au-dessus du bas de la rangée (112,39 − 106,10). */
  decalageTexte: 6.29,
  xLibelle: 38.79,
  xValeur: X_FIN_PRIX,
  taille: TAILLES_POLICE.corps,
  graisse: 'normale',
} as const;

// ---------------------------------------------------------------------------
// Pied de page (RG-12)
// ---------------------------------------------------------------------------

export const PIED = {
  /** Trait horizontal pleine largeur (10 → 200 mm). */
  trait: { x1: mm(10), x2: 567.0, y: 42.41 } satisfies SegmentHorizontal,
  /** Société - site - utilisateur, Helvetica-Bold 8 dans le modèle. */
  gauche: {
    x: MARGES.texteGauche,
    y: 32.71,
    alignement: 'gauche',
    taille: TAILLES_POLICE.pied,
    graisse: 'grasse',
  },
  /**
   * Version DBS : absente du modèle, extrapolée (même ligne de base et même
   * police que la partie gauche, alignée à droite comme la date et « Page n° »).
   */
  droite: {
    x: MARGES.texteDroite,
    y: 32.71,
    alignement: 'droite',
    taille: TAILLES_POLICE.pied,
    graisse: 'grasse',
  },
} as const satisfies Record<string, PositionTexte | SegmentHorizontal>;

// ---------------------------------------------------------------------------
// Troncature à la DBS (RG-05)
// ---------------------------------------------------------------------------

/**
 * Règle de troncature retenue (mesurée sur le modèle, cf. largeurs utiles) :
 *
 *  - DBS coupe **au caractère près** (au milieu d'un mot : « TRIGANO S »,
 *    « CMC DISTR », « …POUR MIT »), **sans « … »** ni autre marque ;
 *  - ce n'est pas un nombre de caractères (« EURO ACC » 8 car. coupé alors que
 *    « CB DISTRIB » 10 car. passe) mais une **largeur** : on garde le plus long
 *    préfixe dont la largeur, espaces finaux exclus, est ≤ `largeurUtile` ;
 *  - un préfixe se terminant par une espace est conservé sans cette espace
 *    (DBS la dessine, mais elle est invisible : « SUNROAD EQUIP… » → « SUNROAD »).
 *
 * Métrique : DBS place chaque glyphe Helvetica avec des avances quantifiées à
 * 0,12 pt et un crénage par paires ; les largeurs utiles ont donc été
 * calibrées en Arimo Regular 7 pt **sans crénage**, c.-à-d. exactement ce que
 * mesure pdf-lib (`font.widthOfTextAtSize`), pour que la coupe corresponde
 * à ce qui est dessiné. Les 4 pages mesurées du modèle sont toutes stables
 * par cette règle (test tests/unit/gabarit.test.ts).
 *
 * « RESERVOIR D EGALISATION DE PRESSIO » (141,6 pt) n'est pas une coupe DBS :
 * avec un « N » il ferait 146,6 pt, ce qui tiendrait encore — la valeur source
 * est déjà tronquée.
 */
export type MesureTexte = (texte: string) => number;

export function couperALaLargeur(texte: string, largeurMax: number, mesurer: MesureTexte): string {
  const complet = texte.trimEnd();
  if (mesurer(complet) <= largeurMax) return complet;

  // Itération par point de code (Ø, °, É… restent entiers).
  const caracteres = Array.from(complet);
  let conserve = '';
  for (let longueur = 1; longueur <= caracteres.length; longueur++) {
    const prefixe = caracteres.slice(0, longueur).join('').trimEnd();
    if (mesurer(prefixe) > largeurMax) break;
    conserve = prefixe;
  }
  return conserve;
}
