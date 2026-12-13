import { extraireSite } from '../domain/site';
import { ErreurLecture } from '../erreurs';
import { MESSAGES, type CodeMessage } from '../messages';
import {
  cleArticle,
  type ArticleStock,
  type EcartStock,
  type ExportDbs,
  type ExportEcarts,
  type ExportStock,
  type ExportStockNegatif,
  type Horodatage,
  type Valorisation,
} from '../domain/stock';
import type { Cellule, FeuilleXlsx, LigneXlsx } from './xlsx';

/**
 * Reconnaissance et lecture des exports Excel DBS de la demande 4 (demande4-requirements §2) :
 *  - « Stock » : « EDITION DU STOCK au jj/mm/aaaa », « DETAIL valorisé par le PMP | le Prix
 *    d'Achat », articles groupés par « Constructeur : X », chaque groupe clos par « Totaux » ;
 *  - « Stock négatif » : « EDITION DU STOCK NEGATIF au jj/mm/aaaa », « Valorisé par le PMP » ;
 *  - « Ecarts d'inventaire » : mêmes colonnes que l'état PDF de l'étape 1, ligne finale
 *    « Valeur des écarts ».
 * Le fichier est reconnu par son CONTENU (jamais par son nom). Colonnes repérées par leurs
 * intitulés, aucun indice codé en dur. Quantités en centièmes, montants en centimes (entiers).
 */

/** Lignes d'en-tête parcourues pour reconnaître le fichier (titre, dates, intitulés). */
const LIGNES_ENTETE_MAX = 30;
const MOTIF_EDITION_STOCK = /^EDITION DU STOCK au (\d{2}\/\d{2}\/\d{4})$/i;
const MOTIF_VALORISATION = /^DETAIL valoris[ée] par le (PMP|Prix d.Achat)/i;
const MOTIF_EDITION_NEGATIF = /^EDITION DU STOCK NEGATIF au (\d{2}\/\d{2}\/\d{4})$/i;
const MOTIF_VALORISATION_NEGATIF = /^Valoris[ée] par le (PMP|Prix d.Achat)/i;
const LIBELLE_RECAPITULATIF = /^R[ée]capitulatif\s*:?$/i;
const MOTIF_LE = /^Le (\d{2})\/(\d{2})\/(\d{4}) à (\d{2}):(\d{2})$/;
const MOTIF_INVENTAIRE_DU = /^Inventaire du (\d{2})\/(\d{2})\/(\d{4}) à (\d{2}):(\d{2})$/i;
const MOTIF_EDITE_LE = /^Edit[ée] le (\d{2})\/(\d{2})\/(\d{4}) à (\d{2}):(\d{2})$/i;
const MOTIF_TITRE_ECARTS = /^[EÉ]carts d.inventaire$/i;
const LIBELLE_CONSTRUCTEUR = /^Constructeur\s*:?$/i;
const LIBELLE_TOTAUX = 'totaux';
const LIBELLE_VALEUR_ECARTS = 'valeur des ecarts';
/** Pied gauche DBS : « SOCIETE - NN - SITE - UTILISATEUR » (au moins 4 segments, numéro en 2e). */
const MOTIF_PIED = /^.+\s+-\s+\d+\s+-\s+.+\s+-\s+.+$/;
const CENTIEMES = 100;

/** Intitulé normalisé : minuscules, sans accents, sans points ni blancs superflus. */
export function normaliserIntitule(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[.:]/g, ' ')
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function texteDe(cellule: Cellule | undefined): string {
  if (cellule === null || cellule === undefined) return '';
  return typeof cellule === 'number' ? texteNombre(cellule) : cellule;
}

/**
 * Texte d'une cellule numérique lue comme nombre par Excel (référence « 2257825 ») : entier
 * sans exposant ni décimales parasites. Les zéros de tête d'un code saisi comme nombre sont
 * restitués par le lecteur xlsx quand le format de la cellule les affiche (« 000000 »).
 */
function texteNombre(nombre: number): string {
  if (Number.isSafeInteger(nombre)) return String(nombre);
  return String(Number(nombre.toPrecision(15)));
}

function erreur(code: CodeMessage): ErreurLecture {
  return new ErreurLecture(code, MESSAGES[code]);
}

/** Écriture décimale d'un nombre (chiffres tels que lus dans le classeur, sans exposant). */
const MOTIF_DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/;

/**
 * Nombre lu dans le classeur → entier de centièmes. DBS exporte jusqu'à 4 décimales (PMP
 * « 22,0796 », Mont. Ecart « -33,245 ») : arrondi au centième sur l'écriture DÉCIMALE exacte
 * (pas sur le flottant), une égalité parfaite allant au chiffre pair (arrondi « bancaire »),
 * comme l'analyse de référence de la spécification (§5 : écarts négatifs 47 021,96 €).
 */
export function versCentiemesNombre(nombre: number): number {
  const m = MOTIF_DECIMAL.exec(String(nombre));
  if (m === null) {
    // Exposant (valeur minuscule ou gigantesque) : arrondi flottant, sans enjeu pour DBS.
    return Math.round(nombre * CENTIEMES) || 0;
  }
  const [, signe = '', entier = '', fraction = ''] = m;
  const deuxDecimales = Number(fraction.slice(0, 2).padEnd(2, '0'));
  const reste = fraction.slice(2);
  let centiemes = Number(entier) * CENTIEMES + deuxDecimales;
  const premierChiffreReste = Number(reste[0] ?? '0');
  const egalite = premierChiffreReste === 5 && /^0*$/.test(reste.slice(1));
  if (premierChiffreReste > 5 || (premierChiffreReste === 5 && !egalite)) centiemes++;
  else if (egalite && centiemes % 2 === 1) centiemes++;
  return signe === '-' ? -centiemes || 0 : centiemes;
}

function horodatage(m: RegExpExecArray): Horodatage {
  const [, jour = '', mois = '', annee = '', heures = '', minutes = ''] = m;
  return {
    texte: `${jour}/${mois}/${annee} à ${heures}:${minutes}`,
    tri: Number(`${annee}${mois}${jour}${heures}${minutes}`),
  };
}

/** Premier texte de l'en-tête qui correspond au motif. */
function chercherEnTete(lignes: readonly LigneXlsx[], motif: RegExp): RegExpExecArray | null {
  for (const ligne of lignes.slice(0, LIGNES_ENTETE_MAX)) {
    for (const cellule of ligne.cellules) {
      if (typeof cellule !== 'string') continue;
      const m = motif.exec(cellule.trim());
      if (m !== null) return m;
    }
  }
  return null;
}

/** Dernier pied gauche DBS de la feuille (1re cellule d'une ligne « SOCIETE - NN - SITE - … »). */
function chercherPied(lignes: readonly LigneXlsx[]): string {
  for (let i = lignes.length - 1; i >= 0; i--) {
    const premiere = lignes[i]?.cellules[0];
    if (typeof premiere === 'string' && MOTIF_PIED.test(premiere.trim())) return premiere.trim();
  }
  return '';
}

type Colonnes<C extends string> = Record<C, number>;

/**
 * Ligne d'intitulés : la première ligne de l'en-tête qui contient tous les intitulés
 * obligatoires ; renvoie l'indice de colonne de chacun (et la position de la ligne).
 */
function reperer<C extends string>(
  lignes: readonly LigneXlsx[],
  intitules: Readonly<Record<C, string>>,
): { colonnes: Colonnes<C>; index: number } | null {
  const attendus = Object.entries(intitules) as Array<[C, string]>;
  for (const [index, ligne] of lignes.slice(0, LIGNES_ENTETE_MAX).entries()) {
    const positions = new Map<string, number>();
    ligne.cellules.forEach((cellule, colonne) => {
      if (typeof cellule !== 'string') return;
      const cle = normaliserIntitule(cellule);
      if (!positions.has(cle)) positions.set(cle, colonne);
    });
    if (attendus.every(([, intitule]) => positions.has(intitule))) {
      const colonnes = {} as Colonnes<C>;
      for (const [cle, intitule] of attendus) colonnes[cle] = positions.get(intitule) ?? -1;
      return { colonnes, index };
    }
  }
  return null;
}

const INTITULES_STOCK = {
  reference: 'reference',
  designation: 'designation',
  casier: 'casier',
  quantite: 'quantite',
  prixUnitaire: 'prix unit',
  prixTotal: 'prix total',
} as const;

const INTITULES_NEGATIF = {
  reference: 'ref',
  quantite: 'quantite',
  prixUnitaire: 'prix unit',
  prixTotal: 'prix total',
} as const;

const INTITULES_ECARTS = {
  fournisseur: 'fournisseur',
  constructeur: 'constructeur',
  reference: 'reference',
  designation: 'designation',
  localisation: 'localisation',
  qteTheo: 'qte theo',
  qteCompt: 'qte compt',
  ecart: 'ecart',
  pmp: 'pmp',
  montant: 'mont ecart',
} as const;

const estNombre = (c: Cellule | undefined): c is number => typeof c === 'number';
const estVide = (c: Cellule | undefined): boolean =>
  c === null || c === undefined || (typeof c === 'string' && c.trim() === '');

/** Totaux d'un groupe « Constructeur » (contrôle de bonne lecture). */
interface Groupe {
  constructeur: string;
  nb: number;
  qte: number;
  valeur: number;
}

/**
 * Contrôle de bonne lecture d'un groupe : nombre de références et quantité exacts ; valeur à
 * l'arrondi près (DBS arrondit chaque « Prix total » au centime : 1 centime par article au plus).
 */
function verifierTotaux(
  groupe: Groupe,
  ligne: LigneXlsx,
  colonnes: Colonnes<'quantite' | 'prixTotal'>,
): void {
  const cellules = ligne.cellules;
  const nbRef = cellules.slice(1, colonnes.quantite).find((c): c is number => estNombre(c));
  const qte = cellules[colonnes.quantite];
  const valeur = cellules[colonnes.prixTotal];
  if (nbRef === undefined || !estNombre(qte) || !estNombre(valeur)) {
    throw erreur('exportIllisible');
  }
  if (
    Math.round(nbRef) !== groupe.nb ||
    versCentiemesNombre(qte) !== groupe.qte ||
    Math.abs(versCentiemesNombre(valeur) - groupe.valeur) > Math.max(1, groupe.nb)
  ) {
    throw erreur('exportTotauxIncoherents');
  }
}

function lireStock(
  feuille: FeuilleXlsx,
  valorisation: Valorisation,
  dateStock: string,
): ExportStock {
  const { lignes } = feuille;
  const reperage = reperer(lignes, INTITULES_STOCK);
  const editeLe = chercherEnTete(lignes, MOTIF_LE);
  if (reperage === null || editeLe === null) throw erreur('exportNonReconnu');
  const { colonnes } = reperage;
  const articles = new Map<string, ArticleStock>();
  const avertissements: string[] = [];
  let groupe: Groupe | null = null;

  for (const ligne of lignes.slice(reperage.index + 1)) {
    const cellules = ligne.cellules;
    const premiere = texteDe(cellules[colonnes.reference]).trim();
    if (LIBELLE_CONSTRUCTEUR.test(premiere)) {
      const constructeur = cellules
        .slice(colonnes.reference + 1)
        .map(texteDe)
        .find((t) => t.trim() !== '');
      groupe = { constructeur: constructeur ?? '', nb: 0, qte: 0, valeur: 0 };
      continue;
    }
    if (normaliserIntitule(premiere) === LIBELLE_TOTAUX) {
      if (groupe === null) throw erreur('exportIllisible');
      verifierTotaux(groupe, ligne, colonnes);
      groupe = null;
      continue;
    }
    const quantite = cellules[colonnes.quantite];
    const prixUnitaire = cellules[colonnes.prixUnitaire];
    const prixTotal = cellules[colonnes.prixTotal];
    // Ligne sans aucune donnée chiffrée : en-tête ou pied de page répété, ignoré.
    if (estVide(quantite) && estVide(prixUnitaire) && estVide(prixTotal)) continue;
    // Intitulés répétés (changement de page) : ignorés.
    if (normaliserIntitule(premiere) === INTITULES_STOCK.reference) continue;
    if (
      premiere === '' ||
      groupe === null ||
      !estNombre(quantite) ||
      !estNombre(prixUnitaire) ||
      !estNombre(prixTotal)
    ) {
      throw erreur('exportIllisible');
    }
    const article: ArticleStock = {
      constructeur: groupe.constructeur,
      reference: texteDe(cellules[colonnes.reference]),
      designation: texteDe(cellules[colonnes.designation]),
      casier: texteDe(cellules[colonnes.casier]),
      qteCentiemes: versCentiemesNombre(quantite),
      prixUnitaireCentimes: versCentiemesNombre(prixUnitaire),
      valeurCentimes: versCentiemesNombre(prixTotal),
    };
    groupe.nb++;
    groupe.qte += article.qteCentiemes;
    groupe.valeur += article.valeurCentimes;
    const cle = cleArticle(article.constructeur, article.reference);
    const existant = articles.get(cle);
    if (existant === undefined) {
      articles.set(cle, article);
    } else {
      // Même article deux fois : quantités et valeurs additionnées (jamais vu sur DBS).
      existant.qteCentiemes += article.qteCentiemes;
      existant.valeurCentimes += article.valeurCentimes;
      avertissements.push(
        `${article.constructeur} ${article.reference} : présent deux fois, quantités additionnées.`,
      );
    }
  }
  if (groupe !== null) throw erreur('exportIllisible');
  if (articles.size === 0) throw erreur('exportSansArticle');
  const piedGauche = chercherPied(lignes);
  return {
    nature: 'stock',
    valorisation,
    dateStock,
    editeLe: horodatage(editeLe),
    articles,
    piedGauche,
    site: extraireSite(piedGauche),
    avertissements,
  };
}

/**
 * « EDITION DU STOCK NEGATIF » : groupes « Constructeur : X » (libellé en 1re colonne, nom plus
 * loin), lignes Réf. / Fam. stat. / Quantité / Prix unit. / Prix total, « Totaux » par groupe
 * (quantité et valeur, sans nombre de références), puis un « Récapitulatif » qui clôt la lecture.
 */
function lireStockNegatif(
  feuille: FeuilleXlsx,
  valorisation: Valorisation,
  dateStock: string,
): ExportStockNegatif {
  const { lignes } = feuille;
  const reperage = reperer(lignes, INTITULES_NEGATIF);
  const editeLe = chercherEnTete(lignes, MOTIF_LE);
  if (reperage === null || editeLe === null) throw erreur('exportNonReconnu');
  const { colonnes } = reperage;
  const articles = new Map<string, ArticleStock>();
  const avertissements: string[] = [];
  let groupe: Groupe | null = null;

  for (const ligne of lignes.slice(reperage.index + 1)) {
    const cellules = ligne.cellules;
    const textes = cellules.map((c) => texteDe(c).trim());
    if (textes.some((t) => LIBELLE_RECAPITULATIF.test(t))) break;
    const libelleConstructeur = textes.findIndex((t) => LIBELLE_CONSTRUCTEUR.test(t));
    if (libelleConstructeur !== -1 && libelleConstructeur <= colonnes.reference) {
      const constructeur = textes.slice(libelleConstructeur + 1).find((t) => t !== '');
      groupe = { constructeur: constructeur ?? '', nb: 0, qte: 0, valeur: 0 };
      continue;
    }
    const reference = textes[colonnes.reference] ?? '';
    if (normaliserIntitule(reference) === LIBELLE_TOTAUX) {
      const qte = cellules[colonnes.quantite];
      const valeur = cellules[colonnes.prixTotal];
      if (groupe === null || !estNombre(qte) || !estNombre(valeur)) throw erreur('exportIllisible');
      if (
        versCentiemesNombre(qte) !== groupe.qte ||
        Math.abs(versCentiemesNombre(valeur) - groupe.valeur) > Math.max(1, groupe.nb)
      ) {
        throw erreur('exportTotauxIncoherents');
      }
      groupe = null;
      continue;
    }
    const quantite = cellules[colonnes.quantite];
    const prixUnitaire = cellules[colonnes.prixUnitaire];
    const prixTotal = cellules[colonnes.prixTotal];
    if (estVide(quantite) && estVide(prixUnitaire) && estVide(prixTotal)) continue;
    if (normaliserIntitule(reference) === INTITULES_NEGATIF.reference) continue;
    if (
      reference === '' ||
      groupe === null ||
      !estNombre(quantite) ||
      !estNombre(prixUnitaire) ||
      !estNombre(prixTotal)
    ) {
      throw erreur('exportIllisible');
    }
    const article: ArticleStock = {
      constructeur: groupe.constructeur,
      reference: texteDe(cellules[colonnes.reference]),
      designation: '',
      casier: '',
      qteCentiemes: versCentiemesNombre(quantite),
      prixUnitaireCentimes: versCentiemesNombre(prixUnitaire),
      valeurCentimes: versCentiemesNombre(prixTotal),
    };
    groupe.nb++;
    groupe.qte += article.qteCentiemes;
    groupe.valeur += article.valeurCentimes;
    const cle = cleArticle(article.constructeur, article.reference);
    const existant = articles.get(cle);
    if (existant === undefined) {
      articles.set(cle, article);
    } else {
      existant.qteCentiemes += article.qteCentiemes;
      existant.valeurCentimes += article.valeurCentimes;
      avertissements.push(
        `${article.constructeur} ${article.reference} : présent deux fois, quantités additionnées.`,
      );
    }
  }
  if (groupe !== null) throw erreur('exportIllisible');
  if (articles.size === 0) throw erreur('exportSansArticle');
  const piedGauche = chercherPied(lignes);
  return {
    nature: 'stockNegatif',
    valorisation,
    dateStock,
    editeLe: horodatage(editeLe),
    articles,
    piedGauche,
    site: extraireSite(piedGauche),
    avertissements,
  };
}

function lireEcartsXlsx(feuille: FeuilleXlsx): ExportEcarts {
  const { lignes } = feuille;
  const reperage = reperer(lignes, INTITULES_ECARTS);
  const inventaire = chercherEnTete(lignes, MOTIF_INVENTAIRE_DU);
  if (reperage === null || inventaire === null) throw erreur('exportNonReconnu');
  const { colonnes } = reperage;
  const lignesEcarts = new Map<string, EcartStock>();
  const avertissements: string[] = [];
  let valeurEcartsDbs: number | null = null;

  for (const ligne of lignes.slice(reperage.index + 1)) {
    const cellules = ligne.cellules;
    const libelleValeur = cellules.findIndex(
      (c) => typeof c === 'string' && normaliserIntitule(c) === LIBELLE_VALEUR_ECARTS,
    );
    if (libelleValeur !== -1) {
      const valeur = cellules.slice(libelleValeur + 1).find(estNombre);
      if (valeur === undefined) throw erreur('exportIllisible');
      valeurEcartsDbs = valeur;
      continue;
    }
    const reference = texteDe(cellules[colonnes.reference]);
    if (reference.trim() === '') continue; // pied de page, lignes vides
    if (normaliserIntitule(reference) === INTITULES_ECARTS.reference) continue; // intitulés répétés
    const nombres = [colonnes.qteTheo, colonnes.qteCompt, colonnes.ecart, colonnes.pmp].map(
      (colonne) => cellules[colonne],
    );
    const montant = cellules[colonnes.montant];
    if (!nombres.every(estNombre) || !(estNombre(montant) || estVide(montant))) {
      throw erreur('exportIllisible');
    }
    const [qteTheo = 0, qteCompt = 0, ecart = 0, pmp = 0] = nombres;
    const ligneEcart: EcartStock = {
      fournisseur: texteDe(cellules[colonnes.fournisseur]),
      constructeur: texteDe(cellules[colonnes.constructeur]),
      reference,
      designation: texteDe(cellules[colonnes.designation]),
      localisation: texteDe(cellules[colonnes.localisation]),
      qteTheoCentiemes: versCentiemesNombre(qteTheo),
      qteComptCentiemes: versCentiemesNombre(qteCompt),
      ecartCentiemes: versCentiemesNombre(ecart),
      pmpCentimes: versCentiemesNombre(pmp),
      montantEcartCentimes: estNombre(montant) ? versCentiemesNombre(montant) : 0,
      montantVide: !estNombre(montant),
    };
    const cle = cleArticle(ligneEcart.constructeur, ligneEcart.reference);
    const existant = lignesEcarts.get(cle);
    if (existant === undefined) {
      lignesEcarts.set(cle, ligneEcart);
    } else {
      existant.ecartCentiemes += ligneEcart.ecartCentiemes;
      existant.montantEcartCentimes += ligneEcart.montantEcartCentimes;
      avertissements.push(
        `${ligneEcart.constructeur} ${reference} : présent deux fois dans les écarts, écarts additionnés.`,
      );
    }
  }
  if (lignesEcarts.size === 0) throw erreur('exportSansArticle');
  const piedGauche = chercherPied(lignes);
  const inventaireDu = horodatage(inventaire);
  const editeLe = chercherEnTete(lignes, MOTIF_EDITE_LE);
  return {
    nature: 'ecarts',
    inventaireDu,
    dateInventaire: inventaireDu.texte.slice(0, 10),
    editeLe: editeLe === null ? null : horodatage(editeLe),
    lignes: lignesEcarts,
    valeurEcartsDbs,
    piedGauche,
    site: extraireSite(piedGauche),
    avertissements,
  };
}

/**
 * Reconnaît un export DBS par son contenu et le lit. Lève `exportNonReconnu` pour tout autre
 * classeur, `exportIllisible` / `exportTotauxIncoherents` si sa lecture n'est pas sûre.
 */
export function lireExportDbs(feuille: FeuilleXlsx): ExportDbs {
  const negatif = chercherEnTete(feuille.lignes, MOTIF_EDITION_NEGATIF);
  const valorisationNegatif = chercherEnTete(feuille.lignes, MOTIF_VALORISATION_NEGATIF);
  if (negatif !== null && valorisationNegatif !== null) {
    const pmp = valorisationNegatif[1]?.toUpperCase() === 'PMP';
    return lireStockNegatif(feuille, pmp ? 'PMP' : 'PA', negatif[1] ?? '');
  }
  const edition = chercherEnTete(feuille.lignes, MOTIF_EDITION_STOCK);
  const valorisation = chercherEnTete(feuille.lignes, MOTIF_VALORISATION);
  if (edition !== null && valorisation !== null) {
    const pmp = valorisation[1]?.toUpperCase() === 'PMP';
    return lireStock(feuille, pmp ? 'PMP' : 'PA', edition[1] ?? '');
  }
  if (chercherEnTete(feuille.lignes, MOTIF_TITRE_ECARTS) !== null) {
    return lireEcartsXlsx(feuille);
  }
  throw erreur('exportNonReconnu');
}
