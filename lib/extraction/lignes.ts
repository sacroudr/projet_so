import type { Colonne, NomColonne } from './colonnes';
import type { ElementTexte } from './elementsTexte';

/** Tolérance verticale (pt) d'une bande : la colonne Famille, en police plus petite, est décalée d'environ 0,4 pt. */
export const TOLERANCE_BANDE = 2;
/** Marge (pt) pour décider qu'un bord tombe dans une colonne. */
const MARGE_BORD = 0.5;
/**
 * Largeur d'une espace en Arial / Helvetica, en fraction du corps (569 / 2048 em).
 * DBS n'écrit pas les espaces de tête : il décale le texte. On les reconstitue à partir
 * de ce décalage (ex. « 1 MANIVELLES… » décalé de 7,7 pt en corps 7 → 4 espaces).
 */
const LARGEUR_ESPACE_EM = 0.278;
/** En dessous de cette fraction d'espace, un écart est considéré comme du bruit de positionnement. */
const SEUIL_ESPACE = 0.6;
/**
 * Plafond d'espaces reconstituées pour un décalage (sécurité, audit L4) : sans lui, un PDF forgé
 * (corps de police minuscule ou décalage énorme) fait allouer des chaînes de plusieurs centaines
 * de Mo à partir de quelques octets. Les états DBS n'en produisent jamais plus de 8.
 */
export const ESPACES_MAX = 100;

/** Colonnes alignées à gauche dont les espaces de tête doivent être reconstitués. */
const COLONNES_ESPACES_EN_TETE: ReadonlySet<NomColonne> = new Set<NomColonne>([
  'fournisseur',
  'constructeur',
  'reference',
  'designation',
  'localisation',
  'famille',
  // Liste de comptage (demande 2) : Casier est l'équivalent de Localisation.
  'casier',
]);

export interface Bande {
  /** Ligne de base du premier élément (le plus haut) de la bande. */
  y: number;
  /** Éléments triés de gauche à droite. */
  elements: ElementTexte[];
}

export interface LigneBrute {
  y: number;
  cellules: Partial<Record<NomColonne, string>>;
  texteBrut: string;
  /** Textes situés hors de toute colonne (anomalie s'ils existent sur une ligne article). */
  horsColonnes: string[];
  /**
   * Morceaux qui débordent de la colonne où ils sont rangés (à cheval sur une borne). Avec
   * des bornes déduites des données (mode dégradé), c'est le signe d'un découpage faux.
   */
  aCheval: string[];
}

/** Regroupe les éléments en bandes horizontales (tolérance ±2 pt autour du premier élément). */
export function regrouperParBande(
  elements: readonly ElementTexte[],
  tolerance: number = TOLERANCE_BANDE,
): Bande[] {
  const tries = [...elements].sort((a, b) => a.y - b.y || a.x - b.x);
  const bandes: Bande[] = [];
  for (const element of tries) {
    const derniere = bandes.at(-1);
    if (derniere !== undefined && element.y - derniere.y <= tolerance) {
      derniere.elements.push(element);
    } else {
      bandes.push({ y: element.y, elements: [element] });
    }
  }
  for (const bande of bandes) bande.elements.sort((a, b) => a.x - b.x);
  return bandes;
}

function contientBordGauche(colonne: Colonne, x: number): boolean {
  return x >= colonne.xDebut - MARGE_BORD && x < colonne.xFin;
}

function contientBordDroit(colonne: Colonne, x: number): boolean {
  return x > colonne.xDebut && x <= colonne.xFin + MARGE_BORD;
}

function estDansColonne(element: ElementTexte, colonne: Colonne): boolean {
  return (
    element.x >= colonne.xDebut - MARGE_BORD &&
    element.x + element.largeur <= colonne.xFin + MARGE_BORD
  );
}

/**
 * Colonne d'un élément : un texte est rattaché par son bord gauche (il peut déborder à
 * droite), un nombre par son bord droit (il peut déborder à gauche). C'est ce qui sépare
 * « 30.100 MCK X250VIA » (Référence) de la Désignation voisine.
 */
export function colonneDe(element: ElementTexte, colonnes: readonly Colonne[]): Colonne | null {
  const droite = element.x + element.largeur;
  const parGauche = colonnes.find((c) => contientBordGauche(c, element.x)) ?? null;
  const parDroite = colonnes.find((c) => contientBordDroit(c, droite)) ?? null;
  if (parGauche !== null && parGauche === parDroite) return parGauche;
  if (parGauche?.alignement === 'gauche') return parGauche;
  if (parDroite?.alignement === 'droite') return parDroite;
  return parGauche ?? parDroite;
}

function largeurEspace(element: ElementTexte): number {
  return LARGEUR_ESPACE_EM * element.hauteur;
}

/** Nombre d'espaces représentés par un décalage horizontal. */
function espacesPour(decalage: number, element: ElementTexte): number {
  const largeur = largeurEspace(element);
  if (largeur <= 0 || decalage < SEUIL_ESPACE * largeur) return 0;
  return Math.min(ESPACES_MAX, Math.round(decalage / largeur));
}

/** Concatène les morceaux d'une cellule en restituant les blancs intermédiaires. */
function assemblerCellule(morceaux: readonly ElementTexte[]): string {
  let texte = '';
  let precedent: ElementTexte | null = null;
  for (const morceau of morceaux) {
    if (precedent !== null) {
      const ecart = morceau.x - (precedent.x + precedent.largeur);
      texte += ' '.repeat(espacesPour(ecart, morceau));
    }
    texte += morceau.texte;
    precedent = morceau;
  }
  return texte;
}

function mediane(valeurs: readonly number[]): number | null {
  if (valeurs.length === 0) return null;
  const triees = [...valeurs].sort((a, b) => a - b);
  return triees[Math.floor(triees.length / 2)] ?? null;
}

/**
 * Abscisse où commence normalement le texte de chaque colonne alignée à gauche :
 * le minimum observé sur la page, borné par « bord de colonne + marge intérieure médiane »
 * pour rester juste quand une colonne n'a qu'une seule valeur, elle-même indentée.
 */
function debutsTexte(
  cellules: ReadonlyArray<ReadonlyMap<Colonne, ElementTexte[]>>,
  colonnes: readonly Colonne[],
): Map<Colonne, number> {
  const minimums = new Map<Colonne, number>();
  for (const ligne of cellules) {
    for (const [colonne, morceaux] of ligne) {
      const premier = morceaux[0];
      if (premier === undefined) continue;
      minimums.set(colonne, Math.min(minimums.get(colonne) ?? Infinity, premier.x));
    }
  }
  const marges = colonnes
    .filter((c) => c.alignement === 'gauche' && minimums.has(c))
    .map((c) => (minimums.get(c) ?? 0) - c.xDebut);
  const margeMediane = mediane(marges);
  const debuts = new Map<Colonne, number>();
  for (const [colonne, minimum] of minimums) {
    debuts.set(
      colonne,
      margeMediane === null ? minimum : Math.min(minimum, colonne.xDebut + margeMediane),
    );
  }
  return debuts;
}

/**
 * Regroupe les éléments par bande horizontale (±2 pt) et les affecte aux colonnes.
 * Seule normalisation : suppression des espaces de fin de cellule (trimEnd), que
 * l'extraction peut produire ; les espaces de tête sont reconstitués, le reste est tel quel.
 */
export function regrouperLignes(
  elements: readonly ElementTexte[],
  colonnes: readonly Colonne[],
): LigneBrute[] {
  const bandes = regrouperParBande(elements);
  const repartitions = bandes.map((bande) => {
    const parColonne = new Map<Colonne, ElementTexte[]>();
    const horsColonnes: string[] = [];
    const aCheval: string[] = [];
    for (const element of bande.elements) {
      const colonne = colonneDe(element, colonnes);
      if (colonne === null) {
        horsColonnes.push(element.texte);
        continue;
      }
      if (!estDansColonne(element, colonne)) aCheval.push(element.texte);
      const morceaux = parColonne.get(colonne) ?? [];
      morceaux.push(element);
      parColonne.set(colonne, morceaux);
    }
    return { bande, parColonne, horsColonnes, aCheval };
  });

  const debuts = debutsTexte(
    repartitions.map((r) => r.parColonne),
    colonnes,
  );

  return repartitions.map(({ bande, parColonne, horsColonnes, aCheval }) => {
    const cellules: Partial<Record<NomColonne, string>> = {};
    for (const [colonne, morceaux] of parColonne) {
      const premier = morceaux[0];
      let tete = '';
      if (premier !== undefined && COLONNES_ESPACES_EN_TETE.has(colonne.nom)) {
        const debut = debuts.get(colonne) ?? premier.x;
        tete = ' '.repeat(espacesPour(premier.x - debut, premier));
      }
      cellules[colonne.nom] = (tete + assemblerCellule(morceaux)).trimEnd();
    }
    return {
      y: bande.y,
      cellules,
      texteBrut: bande.elements.map((e) => e.texte).join(' '),
      horsColonnes,
      aCheval,
    };
  });
}
