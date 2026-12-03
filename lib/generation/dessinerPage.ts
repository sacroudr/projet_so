import { rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type {
  EnTeteInventaire,
  EnTeteListe,
  LigneComptage,
  LigneComptageN3,
  LigneListe,
  RangeeTotalListe,
} from '../domain/types';
import { libelleZone } from '../domain/zone';
import { formaterCentimes, formaterValeurTotal } from '../extraction/nombres';
import {
  CADRE_COMPTAGE_SIGNATURE,
  ENTETE,
  EPAISSEUR_TRAIT,
  FILTRES,
  JEU_ECARTS,
  JEU_N3,
  JEU_TRI,
  PIED,
  TABLEAU,
  TOTAL_LISTE,
  VALEUR_ECARTS,
  couperALaLargeur,
  yBasLigne,
  type CleColonne,
  type Colonne,
  type Graisse,
  type JeuColonnes,
  type PositionTexte,
  type Rectangle,
  type SegmentHorizontal,
  type SegmentVertical,
} from './gabarit';

/** Caractère substitué à tout glyphe absent de la police (jamais de plantage). */
export const CARACTERE_REMPLACEMENT = '?';
const NOIR = rgb(0, 0, 0);
/** Tabulations et retours à la ligne : pdf-lib couperait la ligne, on les aplatit en espaces. */
const BLANCS_DE_CONTROLE = /[\t\n\r\f\v]/g;

/** Police intégrée et jeu de points de code qu'elle couvre (cmap). */
export interface PoliceDessin {
  police: PDFFont;
  caracteres: ReadonlySet<number>;
}

export type PolicesDessin = Readonly<Record<Graisse, PoliceDessin>>;

export function preparerPolice(police: PDFFont): PoliceDessin {
  return { police, caracteres: new Set(police.getCharacterSet()) };
}

/**
 * Remplace par « ? » chaque caractère que la police ne sait pas dessiner (sinon pdf-lib
 * produirait un glyphe .notdef invisible, voire lèverait une erreur d'encodage).
 */
export function assainirTexte(texte: string, police: PoliceDessin): string {
  let resultat = '';
  for (const caractere of texte.replace(BLANCS_DE_CONTROLE, ' ')) {
    const code = caractere.codePointAt(0);
    resultat +=
      code !== undefined && police.caracteres.has(code) ? caractere : CARACTERE_REMPLACEMENT;
  }
  return resultat;
}

export interface ContextePage {
  /** Numéro de page (1-based) affiché dans « Page n° X ». */
  numeroPage: number;
  entete: EnTeteInventaire;
  /** « Le jj/mm/aaaa à hh:mm » (RG-13). */
  dateGeneration: string;
  /** Lignes de cette page (au plus TABLEAU.lignes.nombre), toutes de la même zone. */
  lignes: readonly LigneComptage[];
  /** Clé de la zone de la page (paginerParZone), imprimée « Zone X » ; null ou absent : rien. */
  zone?: string | null;
  /**
   * « Valeur des écarts » à imprimer sous la dernière ligne (dernière page uniquement) ;
   * null ou absent : pas de rangée. La page doit alors compter au plus 39 lignes.
   */
  valeurEcartsCentimes?: number | null;
}

/**
 * Tout ce qu'imprime une page du gabarit DBS, quel que soit l'outil : en-tête, filtres,
 * tableau (jeu de colonnes + texte de chaque cellule), pied. La demande 1 (`dessinerPage`)
 * et la demande 2 (`dessinerPageTriee`) n'en diffèrent que par ces données.
 */
export interface ModelePage<L> {
  numeroPage: number;
  dateGeneration: string;
  /** « Inventaire du … » tel quel. */
  dateInventaire: string;
  /** Texte complet « Comptage n° … ». */
  listing: string;
  /**
   * Clé de la zone de la page (décision du 03/12/2026) : « Zone X » ou « Sans casier » imprimé
   * entre « Comptage n° » et « Page n° ». null ou absent : rien (liste DBS reproduite telle
   * qu'exportée, liste vide).
   */
  zone?: string | null;
  /** Lignes du bloc des filtres (au plus FILTRES.lignes.length). */
  filtres: readonly string[];
  piedGauche: string;
  piedDroit: string;
  jeu: JeuColonnes;
  lignes: readonly L[];
  texteCellule: (ligne: L, cle: CleColonne) => string;
  /** Rangée « Valeur des écarts » (demande 1, dernière page) ; null ou absent : aucune. */
  valeurEcartsCentimes?: number | null;
  /** Rangée « Total valorisation » (demande 2, dernière page) ; null ou absent : aucune. */
  totalListe?: RangeeTotalListe | null;
}

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

function ecrire(
  page: PDFPage,
  texte: string,
  position: PositionTexte,
  polices: PolicesDessin,
): void {
  const { police } = polices[position.graisse];
  const propre = assainirTexte(texte, polices[position.graisse]);
  if (propre === '') return;
  const largeur = police.widthOfTextAtSize(propre, position.taille);
  const decalage =
    position.alignement === 'gauche' ? 0 : position.alignement === 'droite' ? largeur : largeur / 2;
  page.drawText(propre, {
    x: position.x - decalage,
    y: position.y,
    size: position.taille,
    font: police,
    color: NOIR,
  });
}

function cadre(page: PDFPage, rectangle: Rectangle): void {
  page.drawRectangle({
    x: rectangle.x,
    y: rectangle.y,
    width: rectangle.largeur,
    height: rectangle.hauteur,
    borderWidth: EPAISSEUR_TRAIT,
    borderColor: NOIR,
  });
}

function traitHorizontal(page: PDFPage, segment: SegmentHorizontal): void {
  page.drawLine({
    start: { x: segment.x1, y: segment.y },
    end: { x: segment.x2, y: segment.y },
    thickness: EPAISSEUR_TRAIT,
    color: NOIR,
  });
}

function traitVertical(page: PDFPage, segment: SegmentVertical): void {
  page.drawLine({
    start: { x: segment.x, y: segment.y1 },
    end: { x: segment.x, y: segment.y2 },
    thickness: EPAISSEUR_TRAIT,
    color: NOIR,
  });
}

// ---------------------------------------------------------------------------
// Blocs du gabarit
// ---------------------------------------------------------------------------

function dessinerEnTete<L>(page: PDFPage, modele: ModelePage<L>, polices: PolicesDessin): void {
  ecrire(page, ENTETE.dealer.texte, ENTETE.dealer.position, polices);
  ecrire(page, modele.dateGeneration, ENTETE.dateGeneration.position, polices);
  cadre(page, ENTETE.cadreTitre);
  ecrire(page, ENTETE.titre.texte, ENTETE.titre.position, polices);
  ecrire(page, modele.dateInventaire, ENTETE.inventaire.position, polices);
  ecrire(page, modele.listing, ENTETE.listing.position, polices);
  ecrire(page, `${ENTETE.page.prefixe}${modele.numeroPage}`, ENTETE.page.position, polices);
  const zone = modele.zone ?? null;
  if (zone !== null) ecrire(page, libelleZone(zone), ENTETE.zone.position, polices);
}

function dessinerFiltres(page: PDFPage, filtres: readonly string[], polices: PolicesDessin): void {
  cadre(page, FILTRES.cadre);
  traitHorizontal(page, FILTRES.separateur);
  filtres.forEach((texte, index) => {
    const ligne = FILTRES.lignes[index];
    if (ligne === undefined) return; // refusé en amont par dessinerPageDbs
    ecrire(
      page,
      texte,
      {
        x: FILTRES.xTexte,
        y: ligne.y,
        alignement: 'gauche',
        taille: FILTRES.taille,
        graisse: FILTRES.graisse,
      },
      polices,
    );
  });
}

function dessinerCadreComptage(page: PDFPage, polices: PolicesDessin): void {
  const bloc = CADRE_COMPTAGE_SIGNATURE;
  cadre(page, bloc.cadre);
  bloc.horizontales.forEach((segment) => traitHorizontal(page, segment));
  bloc.verticales.forEach((segment) => traitVertical(page, segment));
  for (const { texte, x, y } of bloc.textes) {
    ecrire(
      page,
      texte,
      { x, y, alignement: bloc.alignement, taille: bloc.taille, graisse: bloc.graisse },
      polices,
    );
  }
}

/**
 * Une rangée du tableau (intitulés ou article), comme DBS : cadre en retrait d'un
 * demi-trait et séparateurs verticaux à (borne − demi-trait). Deux rangées voisines
 * ont donc deux traits horizontaux accolés (voir TABLEAU.retraitTrait).
 */
function dessinerRangee(page: PDFPage, jeu: JeuColonnes, yBas: number, hauteur: number): void {
  const retrait = TABLEAU.retraitTrait;
  cadreRangee(page, TABLEAU.xGauche, TABLEAU.xDroite, yBas, hauteur);
  for (const borne of jeu.bornes.slice(1, -1)) {
    traitVertical(page, { x: borne - retrait, y1: yBas, y2: yBas + hauteur });
  }
}

/** Cadre d'une rangée entre deux bornes, en retrait d'un demi-trait comme DBS. */
function cadreRangee(
  page: PDFPage,
  xGauche: number,
  xDroite: number,
  yBas: number,
  hauteur: number,
): void {
  const retrait = TABLEAU.retraitTrait;
  cadre(page, { x: xGauche + retrait, y: yBas, largeur: xDroite - xGauche - 2 * retrait, hauteur });
}

function dessinerIntitules(page: PDFPage, jeu: JeuColonnes, polices: PolicesDessin): void {
  const { enTete } = TABLEAU;
  dessinerRangee(page, jeu, enTete.yBas, enTete.hauteur);
  for (const colonne of jeu.colonnes) {
    ecrire(
      page,
      colonne.intitule,
      {
        x: (colonne.xGauche + colonne.xDroite) / 2,
        y: enTete.yTexte,
        alignement: enTete.alignement,
        taille: enTete.taille,
        graisse: enTete.graisse,
      },
      polices,
    );
  }
}

/**
 * Texte d'une cellule de la demande 1 (RG-07) : Comptag reste vide, complété au stylo ;
 * PMP au format DBS (« 1 374,80 »). Qté compt n'y figure plus (décision du 30/11/2026).
 */
function texteCelluleEcarts(ligne: LigneComptage, cle: CleColonne): string {
  switch (cle) {
    case 'fournisseur':
      return ligne.fournisseur;
    case 'constructeur':
      return ligne.constructeur;
    case 'reference':
      return ligne.reference;
    case 'designation':
      return ligne.designation;
    case 'casier':
      return ligne.casier;
    case 'comptage':
      return '';
    case 'pmp':
      return formaterCentimes(ligne.pmpCentimes);
    case 'qteCompt':
    case 'qteTheo':
    case 'pa':
    case 'montantEcart':
      return ''; // colonnes absentes de JEU_ECARTS
  }
}

/**
 * Texte d'une cellule de la liste N°3 (D3-07, D3-08) : comme la demande 1, avec la Qté compt
 * remplie au format DBS (« 14,00 », « -1,00 », « 0,00 », jamais vide) et le Mont. Ecart
 * (« -133,00 ») ; cellule vide quand il est vide dans DBS (D3-06).
 */
function texteCelluleN3(ligne: LigneComptageN3, cle: CleColonne): string {
  switch (cle) {
    case 'qteCompt':
      // Centièmes de quantité : même format que les centimes (2 décimales, milliers espacés).
      return formaterCentimes(ligne.qteComptCentiemes);
    case 'montantEcart':
      return ligne.montantEcartCentimes === null
        ? ''
        : formaterCentimes(ligne.montantEcartCentimes);
    case 'pmp':
      return ''; // PMP absent de JEU_N3
    default:
      return texteCelluleEcarts(ligne, cle);
  }
}

/**
 * Texte d'une cellule de la liste triée (D2-03) : tout est repris tel que lu dans la liste
 * DBS, Comptag et PA compris (« 1 374,80 » réimprimé à l'identique, jamais reformaté).
 */
function texteCelluleListe(ligne: LigneListe, cle: CleColonne): string {
  switch (cle) {
    case 'fournisseur':
      return ligne.fournisseur;
    case 'constructeur':
      return ligne.constructeur;
    case 'reference':
      return ligne.reference;
    case 'designation':
      return ligne.designation;
    case 'casier':
      return ligne.casier;
    case 'qteTheo':
      return ligne.qteTheo; // modèle DBS seulement (JEU_MODELE_DBS) ; absente de JEU_TRI
    case 'comptage':
      return ligne.comptage;
    case 'pa':
      return ligne.pa;
    case 'qteCompt':
    case 'pmp':
    case 'montantEcart':
      return ''; // colonnes des demandes 1 et 3
  }
}

/**
 * Texte assaini puis, pour les colonnes texte, coupé à la largeur utile au caractère
 * près (RG-05). Un montant n'est jamais coupé : un PMP hors norme déborde vers la
 * gauche plutôt que d'afficher une valeur fausse.
 */
function texteAjuste(texte: string, colonne: Colonne, police: PoliceDessin): string {
  const propre = assainirTexte(texte, police);
  if (colonne.alignement === 'droite') return propre;
  const taille = TABLEAU.lignes.taille;
  return couperALaLargeur(propre, colonne.largeurUtile, (t) =>
    police.police.widthOfTextAtSize(t, taille),
  );
}

function dessinerLigne<L>(
  page: PDFPage,
  modele: ModelePage<L>,
  ligne: L,
  index: number,
  polices: PolicesDessin,
): void {
  const { lignes } = TABLEAU;
  const yBas = yBasLigne(index);
  dessinerRangee(page, modele.jeu, yBas, lignes.hauteurCellule);
  const police = polices[lignes.graisse];
  for (const colonne of modele.jeu.colonnes) {
    const texte = texteAjuste(modele.texteCellule(ligne, colonne.cle), colonne, police);
    if (texte === '') continue;
    ecrire(
      page,
      texte,
      {
        x: colonne.xTexte,
        y: yBas + lignes.decalageTexte,
        alignement: colonne.alignement,
        taille: lignes.taille,
        graisse: lignes.graisse,
      },
      polices,
    );
  }
}

/**
 * Rangée « Valeur des écarts » à l'index `index` du tableau (juste sous la dernière ligne) :
 * cadre Casier → bord droit, libellé et montant en gras (voir VALEUR_ECARTS).
 */
function dessinerValeurEcarts(
  page: PDFPage,
  index: number,
  valeurCentimes: number,
  polices: PolicesDessin,
): void {
  const { lignes } = TABLEAU;
  const yBas = yBasLigne(index);
  cadreRangee(page, VALEUR_ECARTS.xGauche, VALEUR_ECARTS.xDroite, yBas, lignes.hauteurCellule);
  const yTexte = yBas + lignes.decalageTexte;
  const style = { y: yTexte, taille: VALEUR_ECARTS.taille, graisse: VALEUR_ECARTS.graisse };
  ecrire(
    page,
    VALEUR_ECARTS.libelle,
    { ...style, x: VALEUR_ECARTS.xLibelle, alignement: 'centre' },
    polices,
  );
  ecrire(
    page,
    formaterCentimes(valeurCentimes),
    { ...style, x: VALEUR_ECARTS.xMontant, alignement: 'droite' },
    polices,
  );
}

/**
 * Rangée « Total valorisation » de la demande 2, juste sous la dernière ligne (index `index`),
 * reproduite comme dans la liste DBS d'entrée (voir TOTAL_LISTE) : cadre pleine largeur,
 * séparateur au bord gauche de la dernière colonne, libellé et valeur repris tels quels.
 */
function dessinerTotalListe(
  page: PDFPage,
  jeu: JeuColonnes,
  index: number,
  total: RangeeTotalListe,
  polices: PolicesDessin,
): void {
  const yHaut = yBasLigne(index) + TABLEAU.lignes.hauteurCellule;
  const yBas = yHaut - TOTAL_LISTE.hauteur;
  cadreRangee(page, TABLEAU.xGauche, TABLEAU.xDroite, yBas, TOTAL_LISTE.hauteur);
  const bordPrix = jeu.bornes.at(-2) ?? TABLEAU.xDroite;
  traitVertical(page, { x: bordPrix - TABLEAU.retraitTrait, y1: yBas, y2: yHaut });
  const style = {
    y: yBas + TOTAL_LISTE.decalageTexte,
    taille: TOTAL_LISTE.taille,
    graisse: TOTAL_LISTE.graisse,
  };
  ecrire(page, total.libelle, { ...style, x: TOTAL_LISTE.xLibelle, alignement: 'gauche' }, polices);
  ecrire(
    page,
    formaterValeurTotal(total.valeur),
    { ...style, x: TOTAL_LISTE.xValeur, alignement: 'droite' },
    polices,
  );
}

function dessinerPied<L>(page: PDFPage, modele: ModelePage<L>, polices: PolicesDessin): void {
  traitHorizontal(page, PIED.trait);
  ecrire(page, modele.piedGauche, PIED.gauche, polices);
  ecrire(page, modele.piedDroit, PIED.droite, polices);
}

/**
 * Dessine une page complète du gabarit DBS. Seules les lignes fournies sont
 * quadrillées : sur la dernière page, comme DBS, les rangées inutilisées ne sont pas tracées.
 */
export function dessinerPageDbs<L>(
  page: PDFPage,
  modele: ModelePage<L>,
  polices: PolicesDessin,
): void {
  const valeurEcarts = modele.valeurEcartsCentimes ?? null;
  const totalListe = modele.totalListe ?? null;
  // Les rangées « Valeur des écarts » et « Total valorisation » occupent une rangée du tableau.
  const nbRangees =
    modele.lignes.length + (valeurEcarts === null ? 0 : 1) + (totalListe === null ? 0 : 1);
  if (nbRangees > TABLEAU.lignes.nombre) {
    throw new RangeError(`${nbRangees} rangées pour une page de ${TABLEAU.lignes.nombre} au plus`);
  }
  if (modele.filtres.length > FILTRES.lignes.length) {
    throw new RangeError(`${modele.filtres.length} filtres pour ${FILTRES.lignes.length} lignes`);
  }
  dessinerEnTete(page, modele, polices);
  dessinerFiltres(page, modele.filtres, polices);
  dessinerCadreComptage(page, polices);
  dessinerIntitules(page, modele.jeu, polices);
  modele.lignes.forEach((ligne, index) => dessinerLigne(page, modele, ligne, index, polices));
  if (valeurEcarts !== null) {
    dessinerValeurEcarts(page, modele.lignes.length, valeurEcarts, polices);
  }
  if (totalListe !== null) {
    dessinerTotalListe(page, modele.jeu, modele.lignes.length, totalListe, polices);
  }
  dessinerPied(page, modele, polices);
}

/** Filtres fixes de la demande 1 (identiques au modèle DBS). */
const FILTRES_ECARTS: readonly string[] = FILTRES.lignes.map((ligne) => ligne.texte);

/** Page de la liste de comptage de la demande 1 (articles en écart, JEU_ECARTS). */
export function dessinerPage(page: PDFPage, contexte: ContextePage, polices: PolicesDessin): void {
  dessinerPageDbs(
    page,
    {
      numeroPage: contexte.numeroPage,
      dateGeneration: contexte.dateGeneration,
      dateInventaire: contexte.entete.dateInventaire,
      // RG-11 : numéro de listing laissé vide, complété au stylo.
      listing: ENTETE.listing.texte,
      zone: contexte.zone,
      filtres: FILTRES_ECARTS,
      piedGauche: contexte.entete.piedGauche,
      piedDroit: contexte.entete.piedDroit,
      jeu: JEU_ECARTS,
      lignes: contexte.lignes,
      texteCellule: texteCelluleEcarts,
      valeurEcartsCentimes: contexte.valeurEcartsCentimes,
    },
    polices,
  );
}

/** Page de la liste de comptage N°3 (demande 3, JEU_N3) ; rangée « Valeur des écarts » des articles retenus sur la dernière feuille (D3-09). */
export function dessinerPageN3(
  page: PDFPage,
  contexte: Omit<ContextePage, 'lignes'> & {
    lignes: readonly LigneComptageN3[];
  },
  polices: PolicesDessin,
): void {
  dessinerPageDbs(
    page,
    {
      numeroPage: contexte.numeroPage,
      dateGeneration: contexte.dateGeneration,
      dateInventaire: contexte.entete.dateInventaire,
      listing: ENTETE.listing.texte,
      zone: contexte.zone,
      filtres: FILTRES_ECARTS,
      piedGauche: contexte.entete.piedGauche,
      piedDroit: contexte.entete.piedDroit,
      jeu: JEU_N3,
      lignes: contexte.lignes,
      texteCellule: texteCelluleN3,
      // Total des articles retenus (calculé, voir valeurEcartsN3), sur la dernière feuille.
      valeurEcartsCentimes: contexte.valeurEcartsCentimes,
    },
    polices,
  );
}

/** Données d'une page de liste DBS (liste triée, ou liste d'entrée fabriquée pour les tests). */
export interface ContextePageListe {
  numeroPage: number;
  entete: EnTeteListe;
  dateGeneration: string;
  /** Filtres imprimés (la liste triée remplace la 1re ligne, voir filtresListeTriee). */
  filtres: readonly string[];
  lignes: readonly LigneListe[];
  /** Clé de la zone de la page (liste triée) ; absent pour une liste reproduite telle que DBS l'exporte. */
  zone?: string | null;
  /** Rangée « Total valorisation » à imprimer sous les lignes (dernière page seulement). */
  totalValorisation?: RangeeTotalListe | null;
  /**
   * Texte complet de la ligne « Comptage n° … ». Par défaut texteListing(numeroListing) ;
   * les fabriques de test l'imposent à « Listing n° … » pour imiter un export DBS.
   */
  texteListing?: string;
}

/** « Comptage n° 1 », ou « Comptage n° » si la liste d'entrée n'avait pas de numéro. */
export function texteListing(numero: string): string {
  return numero === '' ? ENTETE.listing.texte : `${ENTETE.listing.texte} ${numero}`;
}

/**
 * Jeu de colonnes dont la dernière colonne (PA) porte l'intitulé lu dans l'entrée (« PA » ou
 * « PMP ») ; inchangé si l'intitulé est vide ou déjà celui du jeu.
 */
export function avecIntitulePrix(jeu: JeuColonnes, intitulePrix: string): JeuColonnes {
  const colonnes = jeu.colonnes.map((colonne) =>
    colonne.cle === 'pa' && intitulePrix !== '' && colonne.intitule !== intitulePrix
      ? { ...colonne, intitule: intitulePrix }
      : colonne,
  );
  return colonnes.every((c, i) => c === jeu.colonnes[i]) ? jeu : { ...jeu, colonnes };
}

/**
 * Page d'une liste DBS : par défaut la liste triée sans Qté théo. (JEU_TRI, D2-04) ;
 * `jeu` = JEU_MODELE_DBS reproduit une liste d'entrée telle que l'exporte DBS.
 */
export function dessinerPageListe(
  page: PDFPage,
  contexte: ContextePageListe,
  polices: PolicesDessin,
  jeu: JeuColonnes = JEU_TRI,
): void {
  dessinerPageDbs(
    page,
    {
      numeroPage: contexte.numeroPage,
      dateGeneration: contexte.dateGeneration,
      dateInventaire: contexte.entete.dateInventaire,
      listing: contexte.texteListing ?? texteListing(contexte.entete.numeroListing),
      zone: contexte.zone,
      filtres: contexte.filtres,
      piedGauche: contexte.entete.piedGauche,
      piedDroit: contexte.entete.piedDroit,
      jeu: avecIntitulePrix(jeu, contexte.entete.intitulePrix),
      lignes: contexte.lignes,
      texteCellule: texteCelluleListe,
      totalListe: contexte.totalValorisation ?? null,
    },
    polices,
  );
}
