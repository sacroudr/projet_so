import {
  cleArticle,
  type ArticleStock,
  type EcartStock,
  type ExportEcarts,
  type ExportStock,
  type ExportStockNegatif,
} from './stock';

/**
 * Demande 4 — contrôle du stock après inventaire (demande4-requirements §3, §4) :
 * Stock initial PMP − Stock négatif + Écarts positifs − Écarts négatifs = Stock final PMP
 * (équation de Sonia, 13/12/2026 ; le stock négatif est facultatif), en quantité
 * (centièmes) et en valeur (centimes), article par article (clé Constructeur + Référence),
 * avec la cause probable de chaque anomalie. Calculs en entiers uniquement.
 */

/** Tolérance d'arrondi sur la valeur : 0,01 € (§3). */
export const TOLERANCE_VALEUR_CENTIMES = 1;

export type CodeCause = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

export const CODES_CAUSES: readonly CodeCause[] = ['A', 'B', 'C', 'D', 'E', 'F'];

/** Cause probable (§4) : libellé affiché et règle appliquée. */
export const CAUSES: Readonly<Record<CodeCause, { libelle: string; regle: string }>> = {
  A: {
    libelle: 'PMP à 0 dans le stock, écart valorisé à un autre prix (PA)',
    regle:
      'Dans la liste des écarts, PMP initial à 0, PMP de l’écart supérieur à 0, quantité juste.',
  },
  B: {
    libelle: 'Article absent du stock initial (stock nul ou négatif) avec écart',
    regle: 'Dans la liste des écarts, absent du stock initial (Qté théo. nulle ou négative).',
  },
  C: {
    libelle: 'Quantité modifiée hors inventaire',
    regle: 'Absent de la liste des écarts, quantité finale différente de la quantité initiale.',
  },
  D: {
    libelle: 'PMP revalorisé sans écart ni mouvement',
    regle: 'Absent de la liste des écarts, même quantité, valeur différente.',
  },
  E: {
    libelle: 'Écart saisi, stock final différent de la quantité comptée',
    regle: 'Dans la liste des écarts, différence de quantité.',
  },
  F: {
    libelle: 'Écart saisi, quantité juste, valeur différente (PMP changé)',
    regle: 'Dans la liste des écarts, quantité juste, valeur différente.',
  },
};

/** Quantité (centièmes) et valeur (centimes). */
export interface QteValeur {
  qte: number;
  valeur: number;
}

/** Ligne de stock retenue pour un article (initial ou final). */
export interface LigneStockControle {
  qte: number;
  valeur: number;
  /** « Prix unit. » du stock (PMP ou PA selon le fichier). */
  prixUnitaire: number;
}

/** Article contrôlé (union des trois fichiers obligatoires). */
export interface ArticleControle {
  cle: string;
  constructeur: string;
  reference: string;
  designation: string;
  casier: string;
  initial: LigneStockControle | null;
  /** Ligne du stock négatif (quantité et valeur négatives) ; null si absent ou non fourni. */
  negatif: LigneStockControle | null;
  final: LigneStockControle | null;
  ecart: EcartStock | null;
  theorique: QteValeur;
  difference: QteValeur;
  /** Cause probable ; null si l'article est conforme. */
  cause: CodeCause | null;
  /** Prix d'achat (si les stocks au PA sont fournis), en centimes ; null si absent du fichier. */
  paInitial: number | null;
  paFinal: number | null;
  /** Prix utilisé : PMP de l'écart s'il y en a un, sinon PMP final. */
  prixUtilise: number | null;
  /** Le prix utilisé est-il le PA (initial ou final) ? null sans stocks au PA. */
  prixEgalPa: boolean | null;
}

export interface Equation {
  initial: QteValeur;
  /** Valeur absolue du stock négatif, retranchée ; null si le fichier n'est pas fourni. */
  stockNegatif: QteValeur | null;
  positifs: QteValeur;
  /** Valeur absolue des écarts négatifs. */
  negatifs: QteValeur;
  theorique: QteValeur;
  final: QteValeur;
  difference: QteValeur;
}

export interface SyntheseCause extends QteValeur {
  nb: number;
}

export interface EntreesControle {
  initial: ExportStock;
  ecarts: ExportEcarts;
  final: ExportStock;
  stockNegatif?: ExportStockNegatif | null;
  initialPa?: ExportStock | null;
  finalPa?: ExportStock | null;
}

export interface ResultatControleStock {
  equation: Equation;
  conforme: boolean;
  /** Tous les articles contrôlés, triés par constructeur puis référence. */
  articles: ArticleControle[];
  /** Articles en anomalie, triés par |écart de valeur| décroissant. */
  anomalies: ArticleControle[];
  parCause: Record<CodeCause, SyntheseCause>;
  nombres: {
    initial: number;
    /** Articles du stock négatif ; null si le fichier n'est pas fourni. */
    negatif: number | null;
    final: number;
    ecarts: number;
    controles: number;
  };
  /** Somme des Mont. Ecart lus (centimes) et « Valeur des écarts » DBS (euros, non arrondie). */
  valeurEcartsCalculee: number;
  valeurEcartsDbs: number | null;
  avecPa: boolean;
}

/** Comparaison caractère par caractère (ordre DBS, sans localeCompare). */
function comparer(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function versLigne(article: ArticleStock | undefined): LigneStockControle | null {
  return article === undefined
    ? null
    : {
        qte: article.qteCentiemes,
        valeur: article.valeurCentimes,
        prixUnitaire: article.prixUnitaireCentimes,
      };
}

/**
 * Cause probable d'un article en écart (§4), dans l'ordre des règles : la première qui
 * s'applique l'emporte (mêmes résultats que l'analyse de référence du 06/12/2026).
 */
export function classer(
  initial: LigneStockControle | null,
  ecart: EcartStock | null,
  difference: QteValeur,
): CodeCause {
  if (
    ecart !== null &&
    initial !== null &&
    initial.prixUnitaire === 0 &&
    ecart.pmpCentimes > 0 &&
    difference.qte === 0
  ) {
    return 'A';
  }
  if (ecart !== null && initial === null && ecart.qteTheoCentiemes <= 0) return 'B';
  if (ecart === null) return difference.qte !== 0 ? 'C' : 'D';
  return difference.qte !== 0 ? 'E' : 'F';
}

/** L'article est-il conforme (quantité exacte, valeur à 0,01 € près) ? */
export function estConforme(difference: QteValeur): boolean {
  return difference.qte === 0 && Math.abs(difference.valeur) <= TOLERANCE_VALEUR_CENTIMES;
}

const zero = (): QteValeur => ({ qte: 0, valeur: 0 });

export function controlerStock(entrees: EntreesControle): ResultatControleStock {
  const { initial, ecarts, final } = entrees;
  const stockNegatif = entrees.stockNegatif ?? null;
  const initialPa = entrees.initialPa ?? null;
  const finalPa = entrees.finalPa ?? null;
  const avecPa = initialPa !== null || finalPa !== null;

  const cles = new Set<string>([
    ...initial.articles.keys(),
    ...final.articles.keys(),
    ...ecarts.lignes.keys(),
    ...(stockNegatif?.articles.keys() ?? []),
  ]);

  const articles: ArticleControle[] = [];
  for (const cle of cles) {
    const ini = initial.articles.get(cle);
    const neg = stockNegatif?.articles.get(cle);
    const fin = final.articles.get(cle);
    const ecart = ecarts.lignes.get(cle) ?? null;
    const source = fin ?? ini;
    const ligneInitiale = versLigne(ini);
    const ligneNegative = versLigne(neg);
    const ligneFinale = versLigne(fin);
    // Le stock négatif (quantité et valeur < 0) s'ajoute au stock initial : « − Stock négatif ».
    const theorique: QteValeur = {
      qte: (ligneInitiale?.qte ?? 0) + (ligneNegative?.qte ?? 0) + (ecart?.ecartCentiemes ?? 0),
      valeur:
        (ligneInitiale?.valeur ?? 0) +
        (ligneNegative?.valeur ?? 0) +
        (ecart?.montantEcartCentimes ?? 0),
    };
    const difference: QteValeur = {
      qte: (ligneFinale?.qte ?? 0) - theorique.qte,
      valeur: (ligneFinale?.valeur ?? 0) - theorique.valeur,
    };
    const cause = estConforme(difference) ? null : classer(ligneInitiale, ecart, difference);
    const paInitial = initialPa?.articles.get(cle)?.prixUnitaireCentimes ?? null;
    const paFinal = finalPa?.articles.get(cle)?.prixUnitaireCentimes ?? null;
    const prixUtilise = ecart?.pmpCentimes ?? ligneFinale?.prixUnitaire ?? null;
    articles.push({
      cle,
      constructeur: source?.constructeur ?? ecart?.constructeur ?? '',
      reference: source?.reference ?? ecart?.reference ?? '',
      designation: source?.designation ?? ecart?.designation ?? '',
      casier: source?.casier ?? ecart?.localisation ?? '',
      initial: ligneInitiale,
      negatif: ligneNegative,
      final: ligneFinale,
      ecart,
      theorique,
      difference,
      cause,
      paInitial,
      paFinal,
      prixUtilise,
      prixEgalPa: avecPa
        ? prixUtilise !== null && (prixUtilise === paInitial || prixUtilise === paFinal)
        : null,
    });
  }
  articles.sort(
    (a, b) => comparer(a.constructeur, b.constructeur) || comparer(a.reference, b.reference),
  );

  const somme = (lignes: Iterable<{ qteCentiemes: number; valeurCentimes: number }>): QteValeur => {
    const total = zero();
    for (const l of lignes) {
      total.qte += l.qteCentiemes;
      total.valeur += l.valeurCentimes;
    }
    return total;
  };
  const totalInitial = somme(initial.articles.values());
  const totalFinal = somme(final.articles.values());
  const totalNegatif = stockNegatif === null ? null : somme(stockNegatif.articles.values());
  // Valeur absolue du stock négatif : retranchée du stock initial.
  const retraitNegatif: QteValeur | null =
    totalNegatif === null
      ? null
      : { qte: -totalNegatif.qte || 0, valeur: -totalNegatif.valeur || 0 };
  const positifs = zero();
  const negatifs = zero();
  let valeurEcartsCalculee = 0;
  for (const ligne of ecarts.lignes.values()) {
    if (ligne.ecartCentiemes > 0) positifs.qte += ligne.ecartCentiemes;
    else negatifs.qte -= ligne.ecartCentiemes;
    if (ligne.montantEcartCentimes > 0) positifs.valeur += ligne.montantEcartCentimes;
    else negatifs.valeur -= ligne.montantEcartCentimes;
    valeurEcartsCalculee += ligne.montantEcartCentimes;
  }
  const theorique: QteValeur = {
    qte: totalInitial.qte - (retraitNegatif?.qte ?? 0) + positifs.qte - negatifs.qte,
    valeur: totalInitial.valeur - (retraitNegatif?.valeur ?? 0) + positifs.valeur - negatifs.valeur,
  };
  const difference: QteValeur = {
    qte: totalFinal.qte - theorique.qte,
    valeur: totalFinal.valeur - theorique.valeur,
  };

  const anomalies = articles
    .filter((a) => a.cause !== null)
    .sort(
      (a, b) =>
        Math.abs(b.difference.valeur) - Math.abs(a.difference.valeur) ||
        Math.abs(b.difference.qte) - Math.abs(a.difference.qte) ||
        comparer(a.constructeur, b.constructeur) ||
        comparer(a.reference, b.reference),
    );
  const parCause = Object.fromEntries(
    CODES_CAUSES.map((code) => [code, { nb: 0, qte: 0, valeur: 0 }]),
  ) as Record<CodeCause, SyntheseCause>;
  for (const anomalie of anomalies) {
    if (anomalie.cause === null) continue;
    const synthese = parCause[anomalie.cause];
    synthese.nb++;
    synthese.qte += anomalie.difference.qte;
    synthese.valeur += anomalie.difference.valeur;
  }

  return {
    equation: {
      initial: totalInitial,
      stockNegatif: retraitNegatif,
      positifs,
      negatifs,
      theorique,
      final: totalFinal,
      difference,
    },
    conforme: estConforme(difference),
    articles,
    anomalies,
    parCause,
    nombres: {
      initial: initial.articles.size,
      negatif: stockNegatif?.articles.size ?? null,
      final: final.articles.size,
      ecarts: ecarts.lignes.size,
      controles: cles.size,
    },
    valeurEcartsCalculee,
    valeurEcartsDbs: ecarts.valeurEcartsDbs,
    avecPa,
  };
}

/** Clé d'un article pour une recherche (réexport pratique pour les tests et l'écran). */
export { cleArticle };
