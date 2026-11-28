/**
 * Conversion du contenu brut pdf.js en structures simples, indépendantes de pdf.js.
 * Ces fonctions sont pures : elles reçoivent les données déjà lues (getTextContent,
 * getOperatorList) et sont testables sans charger de PDF.
 */

/** Morceau de texte positionné, indépendant de pdf.js (coordonnées en points, origine haut-gauche). */
export interface ElementTexte {
  texte: string;
  /** Bord gauche. */
  x: number;
  /** Ligne de base, mesurée depuis le haut de la page. */
  y: number;
  largeur: number;
  /** Hauteur de police (taille du corps). */
  hauteur: number;
}

/** Trait vertical du tableau, utilisé pour affiner les bornes de colonnes. */
export interface TraitVertical {
  x: number;
  yHaut: number;
  yBas: number;
}

/** Contenu exploitable d'une page. */
export interface PageTexte {
  /** Numéro de page 1-based. */
  numero: number;
  largeur: number;
  hauteur: number;
  elements: ElementTexte[];
  traits: TraitVertical[];
}

/** Matrice affine PDF [a, b, c, d, e, f]. */
type Matrice = readonly [number, number, number, number, number, number];

const IDENTITE: Matrice = [1, 0, 0, 1, 0, 0];
/** Écart horizontal maximal (pt) pour qu'un segment soit considéré vertical. */
const TOLERANCE_VERTICAL = 0.5;
/** Longueur minimale (pt) d'un trait vertical retenu. */
const LONGUEUR_MIN_TRAIT = 1;

function estMatrice(valeur: unknown): valeur is Matrice {
  return (
    Array.isArray(valeur) &&
    valeur.length === 6 &&
    valeur.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

/** Lit un objet `TextItem` pdf.js de façon défensive (les `TextMarkedContent` sont ignorés). */
function lireItem(item: unknown): { str: string; transform: Matrice; width: number } | null {
  if (typeof item !== 'object' || item === null) return null;
  const { str, transform, width } = item as Record<string, unknown>;
  if (typeof str !== 'string' || !estMatrice(transform)) return null;
  return { str, transform, width: typeof width === 'number' ? width : 0 };
}

/**
 * Convertit le contenu texte brut pdf.js d'une page en éléments normalisés.
 * Les morceaux vides ou composés uniquement d'espaces sont écartés : pdf.js les
 * produit pour matérialiser les blancs entre cellules, ils ne portent aucune donnée.
 */
export function normaliserElements(
  items: readonly unknown[],
  hauteurPage: number,
  origine: { x: number; y: number } = { x: 0, y: 0 },
): ElementTexte[] {
  const elements: ElementTexte[] = [];
  for (const brut of items) {
    const item = lireItem(brut);
    if (item === null || item.str.trim() === '') continue;
    const [, , c, d, e, f] = item.transform;
    elements.push({
      texte: item.str,
      x: e - origine.x,
      y: hauteurPage - (f - origine.y),
      largeur: item.width,
      hauteur: Math.hypot(c, d),
    });
  }
  return elements;
}

/** Codes d'opérateurs pdf.js nécessaires à la lecture des traits (valeurs de `pdfjs.OPS`). */
export interface CodesOperateurs {
  save: number;
  restore: number;
  transform: number;
  constructPath: number;
}

/** Codes de dessin internes de `constructPath` (pdf.js ≥ 5, `DrawOPS`). */
const DESSIN = { moveTo: 0, lineTo: 1, curveTo: 2, quadraticCurveTo: 3, closePath: 4 } as const;

function multiplier(m: Matrice, t: Matrice): Matrice {
  return [
    m[0] * t[0] + m[2] * t[1],
    m[1] * t[0] + m[3] * t[1],
    m[0] * t[2] + m[2] * t[3],
    m[1] * t[2] + m[3] * t[3],
    m[0] * t[4] + m[2] * t[5] + m[4],
    m[1] * t[4] + m[3] * t[5] + m[5],
  ];
}

function appliquer(m: Matrice, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** Données de chemin d'un `constructPath` pdf.js ≥ 5 : `[opPeinture, [Float32Array], minMax]`. */
function donneesChemin(args: unknown): ArrayLike<number> | null {
  if (!Array.isArray(args)) return null;
  const chemins: unknown = args[1];
  if (!Array.isArray(chemins)) return null;
  const donnees: unknown = chemins[0];
  if (donnees instanceof Float32Array || Array.isArray(donnees)) {
    return donnees as ArrayLike<number>;
  }
  return null;
}

/**
 * Extrait les traits verticaux d'une liste d'opérateurs pdf.js (getOperatorList).
 * Suit la matrice courante (save / restore / transform) pour obtenir des coordonnées
 * de page, puis convertit en origine haut-gauche. Les courbes sont ignorées.
 * Si le format interne de pdf.js change, la fonction renvoie simplement moins de
 * traits : le repérage des colonnes bascule alors sur son mode dégradé.
 */
export function extraireTraits(
  fnArray: readonly number[],
  argsArray: readonly unknown[],
  ops: CodesOperateurs,
  hauteurPage: number,
  origine: { x: number; y: number } = { x: 0, y: 0 },
): TraitVertical[] {
  const traits: TraitVertical[] = [];
  const pile: Matrice[] = [];
  let ctm: Matrice = IDENTITE;

  const ajouterSegment = (a: [number, number], b: [number, number]): void => {
    if (Math.abs(a[0] - b[0]) > TOLERANCE_VERTICAL) return;
    if (Math.abs(a[1] - b[1]) < LONGUEUR_MIN_TRAIT) return;
    traits.push({
      x: (a[0] + b[0]) / 2 - origine.x,
      yHaut: hauteurPage - (Math.max(a[1], b[1]) - origine.y),
      yBas: hauteurPage - (Math.min(a[1], b[1]) - origine.y),
    });
  };

  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i];
    if (fn === ops.save) {
      pile.push(ctm);
    } else if (fn === ops.restore) {
      ctm = pile.pop() ?? IDENTITE;
    } else if (fn === ops.transform) {
      if (estMatrice(args)) ctm = multiplier(ctm, args);
    } else if (fn === ops.constructPath) {
      const d = donneesChemin(args);
      if (d === null) continue;
      let courant: [number, number] | null = null;
      let depart: [number, number] | null = null;
      let k = 0;
      while (k < d.length) {
        const op = d[k++];
        if (op === DESSIN.moveTo) {
          courant = appliquer(ctm, d[k] ?? 0, d[k + 1] ?? 0);
          depart = courant;
          k += 2;
        } else if (op === DESSIN.lineTo) {
          const suivant = appliquer(ctm, d[k] ?? 0, d[k + 1] ?? 0);
          if (courant !== null) ajouterSegment(courant, suivant);
          courant = suivant;
          k += 2;
        } else if (op === DESSIN.curveTo) {
          courant = appliquer(ctm, d[k + 4] ?? 0, d[k + 5] ?? 0);
          k += 6;
        } else if (op === DESSIN.quadraticCurveTo) {
          courant = appliquer(ctm, d[k + 2] ?? 0, d[k + 3] ?? 0);
          k += 4;
        } else if (op === DESSIN.closePath) {
          if (courant !== null && depart !== null) ajouterSegment(courant, depart);
          courant = depart;
        } else {
          break; // format inconnu : on abandonne ce chemin plutôt que de lire n'importe quoi
        }
      }
    }
  }
  return traits;
}
