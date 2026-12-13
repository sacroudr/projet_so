import type { ControleStockTermine } from '../app/traiterControleStock';
import {
  CAUSES,
  CODES_CAUSES,
  TOLERANCE_VALEUR_CENTIMES,
  type ArticleControle,
} from '../domain/controleStock';
import {
  ecrireClasseur,
  type CelluleEcrite,
  type FeuilleEcrite,
  type StyleCellule,
} from './ecrireXlsx';
import {
  formaterMontant,
  formaterMontantSigne,
  formaterQuantiteSignee,
} from '../domain/formatControle';

/**
 * Demande 4 (§6) — classeur à télécharger `controle_stock_<SITE>_<AAAA-MM-JJ>.xlsx` :
 *  - « Synthèse » : équation, verdict, nombres d'articles, répartition par cause, fichiers sources ;
 *  - « Anomalies » : détail de chaque anomalie (filtre automatique, intitulés figés), triées par
 *    écart de valeur décroissant (en valeur absolue), comme à l'écran ;
 *  - « Tous les articles » : contrôle complet de chaque article.
 * Montants en euros (format « # ##0,00 »), quantités au format « # ##0,0 ».
 */

export const NOMS_FEUILLES = {
  synthese: 'Synthèse',
  anomalies: 'Anomalies',
  articles: 'Tous les articles',
} as const;

const CENTIEMES = 100;

const vide = (): CelluleEcrite => ({ valeur: null });
const texte = (valeur: string, style: StyleCellule = 'normal'): CelluleEcrite => ({
  valeur,
  style,
});
/** Centièmes / centimes → nombre décimal (null → cellule vide). */
const nombre = (centiemes: number | null | undefined, style: StyleCellule): CelluleEcrite => ({
  valeur: centiemes === null || centiemes === undefined ? null : centiemes / CENTIEMES,
  style,
});
const entier = (n: number, style: StyleCellule = 'entier'): CelluleEcrite => ({ valeur: n, style });

/** Date et heure locales « 06/12/2026 à 14:30 ». */
function dateHeure(date: Date): string {
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${deux(date.getDate())}/${deux(date.getMonth() + 1)}/${date.getFullYear()} à ${deux(date.getHours())}:${deux(date.getMinutes())}`;
}

interface ColonneArticle {
  intitule: string;
  largeur: number;
  cellule: (a: ArticleControle) => CelluleEcrite;
}

function colonnesArticles(avecPa: boolean, avecStatut: boolean): ColonneArticle[] {
  const colonnes: ColonneArticle[] = [
    ...(avecStatut
      ? [
          {
            intitule: 'Statut',
            largeur: 12,
            cellule: (a: ArticleControle) => texte(a.cause === null ? 'Conforme' : 'Anomalie'),
          },
        ]
      : []),
    { intitule: 'Cause', largeur: 7, cellule: (a) => texte(a.cause ?? '') },
    {
      intitule: 'Cause probable',
      largeur: 44,
      cellule: (a) => texte(a.cause === null ? '' : CAUSES[a.cause].libelle),
    },
    { intitule: 'Constructeur', largeur: 22, cellule: (a) => texte(a.constructeur) },
    { intitule: 'Référence', largeur: 20, cellule: (a) => texte(a.reference) },
    { intitule: 'Désignation', largeur: 36, cellule: (a) => texte(a.designation) },
    { intitule: 'Casier', largeur: 12, cellule: (a) => texte(a.casier) },
    { intitule: 'Qté initiale', largeur: 11, cellule: (a) => nombre(a.initial?.qte, 'quantite') },
    {
      intitule: 'Valeur initiale',
      largeur: 13,
      cellule: (a) => nombre(a.initial?.valeur, 'montant'),
    },
    {
      intitule: 'Qté stock négatif',
      largeur: 12,
      cellule: (a) => nombre(a.negatif?.qte, 'quantiteSigne'),
    },
    {
      intitule: 'Valeur stock négatif',
      largeur: 14,
      cellule: (a) => nombre(a.negatif?.valeur, 'montantSigne'),
    },
    {
      intitule: 'Écart',
      largeur: 10,
      cellule: (a) => nombre(a.ecart?.ecartCentiemes, 'quantiteSigne'),
    },
    {
      intitule: 'Mont. Ecart',
      largeur: 12,
      cellule: (a) =>
        nombre(
          a.ecart === null || a.ecart.montantVide ? null : a.ecart.montantEcartCentimes,
          'montantSigne',
        ),
    },
    { intitule: 'Qté théorique', largeur: 12, cellule: (a) => nombre(a.theorique.qte, 'quantite') },
    {
      intitule: 'Valeur théorique',
      largeur: 14,
      cellule: (a) => nombre(a.theorique.valeur, 'montant'),
    },
    { intitule: 'Qté finale DBS', largeur: 12, cellule: (a) => nombre(a.final?.qte, 'quantite') },
    {
      intitule: 'Valeur finale DBS',
      largeur: 14,
      cellule: (a) => nombre(a.final?.valeur, 'montant'),
    },
    {
      intitule: 'Différence qté',
      largeur: 12,
      cellule: (a) => nombre(a.difference.qte, 'quantiteSigne'),
    },
    {
      intitule: 'Différence valeur',
      largeur: 14,
      cellule: (a) => nombre(a.difference.valeur, 'montantSigne'),
    },
    {
      intitule: 'PMP initial',
      largeur: 11,
      cellule: (a) => nombre(a.initial?.prixUnitaire, 'montant'),
    },
    {
      intitule: 'PMP final',
      largeur: 11,
      cellule: (a) => nombre(a.final?.prixUnitaire, 'montant'),
    },
    {
      intitule: 'PMP de l’écart',
      largeur: 12,
      cellule: (a) => nombre(a.ecart?.pmpCentimes, 'montant'),
    },
  ];
  if (avecPa) {
    colonnes.push(
      { intitule: 'PA initial', largeur: 11, cellule: (a) => nombre(a.paInitial, 'montant') },
      { intitule: 'PA final', largeur: 11, cellule: (a) => nombre(a.paFinal, 'montant') },
      {
        intitule: 'Prix de l’écart = PA',
        largeur: 12,
        cellule: (a) => texte(a.prixEgalPa === null ? '' : a.prixEgalPa ? 'Oui' : 'Non'),
      },
    );
  }
  colonnes.push({
    intitule: 'Fournisseur (écarts)',
    largeur: 20,
    cellule: (a) => texte(a.ecart?.fournisseur ?? ''),
  });
  return colonnes;
}

function feuilleArticles(
  nom: string,
  articles: readonly ArticleControle[],
  avecPa: boolean,
  avecStatut: boolean,
): FeuilleEcrite {
  const colonnes = colonnesArticles(avecPa, avecStatut);
  return {
    nom,
    largeurs: colonnes.map((c) => c.largeur),
    lignes: [
      colonnes.map((c) => texte(c.intitule, 'entete')),
      ...articles.map((a) => colonnes.map((c) => c.cellule(a))),
    ],
    lignesFigees: 1,
    filtreDepuisLigne: 1,
  };
}

function feuilleSynthese(controle: ControleStockTermine, dateGeneration: Date): FeuilleEcrite {
  const { resultat } = controle;
  const { equation } = resultat;
  const lignes: CelluleEcrite[][] = [];
  const ajouter = (...cellules: CelluleEcrite[]) => lignes.push(cellules);

  ajouter(texte('Contrôle du stock après inventaire', 'titre'));
  ajouter(
    texte(
      `Site : ${controle.site} · Stock au ${controle.dateStock} · Contrôle du ${dateHeure(dateGeneration)}`,
      'note',
    ),
  );
  ajouter();
  ajouter(
    texte('Verdict', 'sousTitre'),
    texte(
      resultat.conforme ? 'Conforme' : 'Non conforme',
      resultat.conforme ? 'conforme' : 'nonConforme',
    ),
  );
  ajouter(
    texte(
      resultat.conforme
        ? 'Stock initial − stock négatif + écarts positifs − écarts négatifs = stock final DBS (tolérance 0,01 € sur la valeur).'
        : `Différence de ${formaterQuantiteSignee(equation.difference.qte)} en quantité et de ${formaterMontantSigne(equation.difference.valeur)} en valeur (tolérance ${formaterMontant(TOLERANCE_VALEUR_CENTIMES)}).`,
      'note',
    ),
  );
  ajouter();
  ajouter(
    texte('Équation', 'entete'),
    texte('Quantité', 'entete'),
    texte('Valeur PMP (€)', 'entete'),
  );
  ajouter(
    texte('Stock initial'),
    nombre(equation.initial.qte, 'quantite'),
    nombre(equation.initial.valeur, 'montant'),
  );
  ajouter(
    ...(equation.stockNegatif === null
      ? [texte('− Stock négatif (non fourni)')]
      : [
          texte('− Stock négatif'),
          nombre(equation.stockNegatif.qte, 'quantite'),
          nombre(equation.stockNegatif.valeur, 'montant'),
        ]),
  );
  ajouter(
    texte('+ Écarts positifs'),
    nombre(equation.positifs.qte, 'quantite'),
    nombre(equation.positifs.valeur, 'montant'),
  );
  ajouter(
    texte('− Écarts négatifs'),
    nombre(equation.negatifs.qte, 'quantite'),
    nombre(equation.negatifs.valeur, 'montant'),
  );
  ajouter(
    texte('= Stock final théorique', 'gras'),
    nombre(equation.theorique.qte, 'quantiteGras'),
    nombre(equation.theorique.valeur, 'montantGras'),
  );
  ajouter(
    texte('Stock final DBS'),
    nombre(equation.final.qte, 'quantite'),
    nombre(equation.final.valeur, 'montant'),
  );
  ajouter(
    texte('Différence (stock final DBS − théorique)', 'gras'),
    nombre(equation.difference.qte, 'quantiteSigneGras'),
    nombre(equation.difference.valeur, 'montantSigneGras'),
  );
  ajouter();
  ajouter(texte('Articles', 'entete'), texte('Nombre', 'entete'));
  ajouter(texte('Stock initial'), entier(resultat.nombres.initial));
  if (resultat.nombres.negatif !== null) {
    ajouter(texte('Stock négatif'), entier(resultat.nombres.negatif));
  }
  ajouter(texte('Liste des écarts'), entier(resultat.nombres.ecarts));
  ajouter(texte('Stock final'), entier(resultat.nombres.final));
  ajouter(
    texte('Articles contrôlés (présents dans au moins un fichier)'),
    entier(resultat.nombres.controles),
  );
  ajouter(texte('Articles en anomalie', 'gras'), entier(resultat.anomalies.length));
  ajouter();
  ajouter(texte('Valeur des écarts', 'entete'), texte('€', 'entete'));
  ajouter(
    texte('Recalculée (somme des Mont. Ecart)'),
    nombre(resultat.valeurEcartsCalculee, 'montantSigne'),
  );
  if (resultat.valeurEcartsDbs !== null) {
    ajouter(texte('Lue dans l’export DBS'), {
      valeur: resultat.valeurEcartsDbs,
      style: 'montantSigne',
    });
  }
  ajouter();
  ajouter(
    texte('Répartition par cause probable', 'entete'),
    texte('Articles', 'entete'),
    texte('Écart quantité', 'entete'),
    texte('Écart valeur (€)', 'entete'),
  );
  for (const code of CODES_CAUSES) {
    const cause = resultat.parCause[code];
    ajouter(
      texte(`${code} · ${CAUSES[code].libelle}`),
      entier(cause.nb),
      nombre(cause.qte, 'quantiteSigne'),
      nombre(cause.valeur, 'montantSigne'),
    );
  }
  const total = CODES_CAUSES.reduce(
    (t, code) => ({
      qte: t.qte + resultat.parCause[code].qte,
      valeur: t.valeur + resultat.parCause[code].valeur,
    }),
    { qte: 0, valeur: 0 },
  );
  ajouter(
    texte('Total des anomalies', 'gras'),
    entier(resultat.anomalies.length, 'entier'),
    nombre(total.qte, 'quantiteSigneGras'),
    nombre(total.valeur, 'montantSigneGras'),
  );
  ajouter(
    texte(
      'L’écart de valeur des anomalies peut différer de la différence globale de quelques centimes : les articles dont l’écart ne dépasse pas 0,01 € ne sont pas des anomalies.',
      'note',
    ),
  );
  ajouter();
  ajouter(texte('Fichiers sources', 'entete'), texte('Fichier', 'entete'), vide(), vide(), vide());
  for (const source of controle.sources) {
    ajouter(texte(source.libelle), texte(`${source.nom} — ${source.detail}`));
  }
  if (controle.avertissements.length > 0) {
    ajouter();
    ajouter(texte('Points à vérifier', 'entete'));
    for (const avertissement of controle.avertissements) ajouter(texte(avertissement));
  }
  return { nom: NOMS_FEUILLES.synthese, largeurs: [62, 16, 18, 18, 18], lignes };
}

export interface OptionsClasseurControle {
  /** Date du contrôle (métadonnée et mention de la synthèse) ; par défaut l'instant présent. */
  dateGeneration?: Date;
}

/** Octets du classeur .xlsx du contrôle. */
export function genererClasseurControle(
  controle: ControleStockTermine,
  options: OptionsClasseurControle = {},
): Uint8Array {
  const date = options.dateGeneration ?? new Date();
  const { resultat } = controle;
  return ecrireClasseur(
    [
      feuilleSynthese(controle, date),
      feuilleArticles(NOMS_FEUILLES.anomalies, resultat.anomalies, resultat.avecPa, false),
      feuilleArticles(NOMS_FEUILLES.articles, resultat.articles, resultat.avecPa, true),
    ],
    { titre: controle.nomFichier.replace(/\.xlsx$/, ''), date },
  );
}
