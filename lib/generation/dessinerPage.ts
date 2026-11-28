import { rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { EnTeteInventaire, LigneComptage } from '../domain/types';
import { formaterCentimes } from '../extraction/nombres';
import {
  BORNES_COLONNES,
  CADRE_COMPTAGE_SIGNATURE,
  COLONNES,
  ENTETE,
  EPAISSEUR_TRAIT,
  FILTRES,
  PIED,
  TABLEAU,
  VALEUR_ECARTS,
  couperALaLargeur,
  yBasLigne,
  type CleColonne,
  type Colonne,
  type Graisse,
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
  /** Lignes de cette page (au plus TABLEAU.lignes.nombre). */
  lignes: readonly LigneComptage[];
  /**
   * « Valeur des écarts » à imprimer sous la dernière ligne (dernière page uniquement) ;
   * null ou absent : pas de rangée. La page doit alors compter au plus 39 lignes.
   */
  valeurEcartsCentimes?: number | null;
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

function dessinerEnTete(page: PDFPage, contexte: ContextePage, polices: PolicesDessin): void {
  ecrire(page, ENTETE.dealer.texte, ENTETE.dealer.position, polices);
  ecrire(page, contexte.dateGeneration, ENTETE.dateGeneration.position, polices);
  cadre(page, ENTETE.cadreTitre);
  ecrire(page, ENTETE.titre.texte, ENTETE.titre.position, polices);
  ecrire(page, contexte.entete.dateInventaire, ENTETE.inventaire.position, polices);
  // RG-11 : numéro de listing laissé vide, complété au stylo.
  ecrire(page, ENTETE.listing.texte, ENTETE.listing.position, polices);
  ecrire(page, `${ENTETE.page.prefixe}${contexte.numeroPage}`, ENTETE.page.position, polices);
}

function dessinerFiltres(page: PDFPage, polices: PolicesDessin): void {
  cadre(page, FILTRES.cadre);
  traitHorizontal(page, FILTRES.separateur);
  for (const ligne of FILTRES.lignes) {
    ecrire(
      page,
      ligne.texte,
      {
        x: FILTRES.xTexte,
        y: ligne.y,
        alignement: 'gauche',
        taille: FILTRES.taille,
        graisse: FILTRES.graisse,
      },
      polices,
    );
  }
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
function dessinerRangee(page: PDFPage, yBas: number, hauteur: number): void {
  const retrait = TABLEAU.retraitTrait;
  cadreRangee(page, TABLEAU.xGauche, TABLEAU.xDroite, yBas, hauteur);
  for (const borne of BORNES_COLONNES.slice(1, -1)) {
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

function dessinerIntitules(page: PDFPage, polices: PolicesDessin): void {
  const { enTete } = TABLEAU;
  dessinerRangee(page, enTete.yBas, enTete.hauteur);
  for (const colonne of COLONNES) {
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
 * Texte d'une cellule (RG-07) : Qté compt remplie au format DBS (« 14,00 », « -1,00 »,
 * « 0,00 », jamais vide) ; Comptag reste vide, complété au stylo.
 */
function texteCellule(ligne: LigneComptage, cle: CleColonne): string {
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
    case 'qteCompt':
      // Centièmes de quantité : même format que les centimes (2 décimales, milliers espacés).
      return formaterCentimes(ligne.qteComptCentiemes);
    case 'comptage':
      return '';
    case 'pmp':
      return formaterCentimes(ligne.pmpCentimes);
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

function dessinerLigne(
  page: PDFPage,
  ligne: LigneComptage,
  index: number,
  polices: PolicesDessin,
): void {
  const { lignes } = TABLEAU;
  const yBas = yBasLigne(index);
  dessinerRangee(page, yBas, lignes.hauteurCellule);
  const police = polices[lignes.graisse];
  for (const colonne of COLONNES) {
    const texte = texteAjuste(texteCellule(ligne, colonne.cle), colonne, police);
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

function dessinerPied(page: PDFPage, entete: EnTeteInventaire, polices: PolicesDessin): void {
  traitHorizontal(page, PIED.trait);
  ecrire(page, entete.piedGauche, PIED.gauche, polices);
  ecrire(page, entete.piedDroit, PIED.droite, polices);
}

/**
 * Dessine une page complète du gabarit DBS. Seules les lignes fournies sont
 * quadrillées : sur la dernière page, comme DBS, les rangées inutilisées ne sont pas tracées.
 */
export function dessinerPage(page: PDFPage, contexte: ContextePage, polices: PolicesDessin): void {
  const valeurEcarts = contexte.valeurEcartsCentimes ?? null;
  // La rangée « Valeur des écarts » occupe une rangée du tableau.
  const nbRangees = contexte.lignes.length + (valeurEcarts === null ? 0 : 1);
  if (nbRangees > TABLEAU.lignes.nombre) {
    throw new RangeError(`${nbRangees} rangées pour une page de ${TABLEAU.lignes.nombre} au plus`);
  }
  dessinerEnTete(page, contexte, polices);
  dessinerFiltres(page, polices);
  dessinerCadreComptage(page, polices);
  dessinerIntitules(page, polices);
  contexte.lignes.forEach((ligne, index) => dessinerLigne(page, ligne, index, polices));
  if (valeurEcarts !== null) {
    dessinerValeurEcarts(page, contexte.lignes.length, valeurEcarts, polices);
  }
  dessinerPied(page, contexte.entete, polices);
}
