import { ErreurLecture } from '../erreurs';
import { MESSAGES } from '../messages';
import type { Anomalie, EnTeteListe, LigneListe, ResultatLectureListe } from '../domain/types';
import { verifierTextePresent } from './chargerPdf';
import {
  colonnesManquantes,
  INTITULES_DBS,
  repererEntete,
  type Colonne,
  type EnteteTableau,
  type ModeBornes,
  type NomColonne,
  type ProfilTableau,
} from './colonnes';
import type { PageTexte, TraitVertical } from './elementsTexte';
import {
  regrouperLignes,
  regrouperParBande,
  TOLERANCE_BANDE,
  type Bande,
  type LigneBrute,
} from './lignes';
import { essayerCentiemes } from './nombres';
import {
  bandePiedDePage,
  datesInventaireDistinctes,
  estPageEcarts,
  estPageListeComptage,
  lireDateInventaire,
  lirePiedDeBande,
  ZONE_PIED,
  type PiedDePage,
} from './pages';

/*
 * Lecture d'une « LISTE DE COMPTAGE » DBS (demande 2, D2-01).
 * Même mécanique que l'état d'écarts (colonnes repérées par intitulés, bornes par les traits
 * verticaux ou, à défaut, par l'alignement des données) avec un profil propre. Il n'y a pas de
 * colonne Date : une ligne article est une rangée du tableau dont la Référence n'est pas vide
 * et dont le PA est un montant lisible ; la complétude est contrôlée en comptant, à part, les
 * rangées tracées du tableau (voir validation/controlesListe.ts).
 */

/** Montant au format DBS (`1 374,80`, `-7,25`) : repère des lignes articles en mode dégradé. */
const MOTIF_MONTANT = /^-?\d{1,3}(?: \d{3})*,\d{2}$/;
/** Valeur qui n'a rien à faire dans une colonne texte (mode dégradé) : un montant DBS. */
const COLONNES_TEXTE: readonly NomColonne[] = [
  'fournisseur',
  'constructeur',
  'reference',
  'designation',
  'casier',
];
const MOTIF_LISTING = /^Listing\s+n°\s*(.*)$/i;
/**
 * Pas d'une rangée DBS : 5 mm (14,17 pt). En mode dégradé, une dernière bande séparée de la
 * précédente par plus d'un pas et demi est le pied de page, pas une rangée du tableau.
 */
const PAS_RANGEE_DBS = (5 * 72) / 25.4;
const ECART_MIN_PIED = 1.5 * PAS_RANGEE_DBS;
/** Deux traits verticaux plus proches que cela (pt) sont le même bord. */
const FUSION_BORD = 0.5;

const INTITULES_LISTE: Readonly<Record<NomColonne, string>> = {
  ...INTITULES_DBS,
  fournisseur: 'Fournis.',
  constructeur: 'Constr.',
};

/** Tableau d'une liste de comptage DBS : Fournis. · Constr. · Référence · Désignation · Casier · Qté théo. · Comptag · PA. */
export const PROFIL_LISTE: ProfilTableau = {
  libelles: {
    fournis: 'fournisseur',
    fournisseur: 'fournisseur',
    constr: 'constructeur',
    constructeur: 'constructeur',
    reference: 'reference',
    designation: 'designation',
    casier: 'casier',
    'qte theo': 'qteTheo',
    comptag: 'comptage',
    comptage: 'comptage',
    pa: 'pa',
  },
  numeriques: new Set<NomColonne>(['qteTheo', 'comptage', 'pa']),
  reperesEntete: ['fournisseur', 'reference', 'casier'],
  obligatoires: [
    'fournisseur',
    'constructeur',
    'reference',
    'designation',
    'casier',
    'qteTheo',
    'comptage',
    'pa',
  ],
  intitules: INTITULES_LISTE,
  estBandeArticle: (bande) => MOTIF_MONTANT.test(bande.elements.at(-1)?.texte.trim() ?? ''),
};

function anomalie(page: number, texteBrut: string, raison: string): Anomalie {
  return { page, texteBrut, raison, bloquante: true, portee: 'ligne' };
}

function anomalieEtat(page: number, raison: string): Anomalie {
  return { page, texteBrut: '', raison, bloquante: true, portee: 'etat' };
}

/** Une rangée tracée du tableau : cadre de cellule, du haut au bas (origine haut de page). */
interface Rangee {
  yHaut: number;
  yBas: number;
}

/**
 * Rangées tracées sous la ligne d'intitulés : côtés gauches des cadres de cellule posés sur le
 * bord gauche du tableau (DBS trace chaque rangée comme une suite de cadres indépendants).
 * Liste vide si le PDF ne livre pas ses traits (mode dégradé).
 */
function rangeesTracees(
  traits: readonly TraitVertical[],
  entete: EnteteTableau,
  colonnes: readonly Colonne[],
): Rangee[] {
  const bordGauche = colonnes[0]?.xDebut;
  if (bordGauche === undefined || entete.mode !== 'traits') return [];
  const rangees: Rangee[] = [];
  const cotes = traits
    .filter((t) => Math.abs(t.x - bordGauche) <= FUSION_BORD && t.yHaut > entete.y)
    .sort((a, b) => a.yHaut - b.yHaut);
  for (const cote of cotes) {
    const derniere = rangees.at(-1);
    // Même cadre tracé deux fois : une seule rangée.
    if (derniere !== undefined && Math.abs(cote.yHaut - derniere.yHaut) <= FUSION_BORD) continue;
    rangees.push({ yHaut: cote.yHaut, yBas: cote.yBas });
  }
  return rangees;
}

/**
 * Pied de page : la bande « Dealer Business … » si elle existe (comme l'état d'écarts) ;
 * sinon la dernière bande de la page, en bas de page, située sous la dernière rangée tracée
 * ou, en mode dégradé, nettement séparée de la bande précédente. Le modèle DBS n'a qu'un pied
 * gauche (« SOCIETE - NN - SITE - UTILISATEUR »).
 */
function trouverPied(
  page: PageTexte,
  bandes: readonly Bande[],
  rangees: readonly Rangee[],
): Bande | null {
  const dealer = bandePiedDePage(page);
  if (dealer !== null) return dealer;
  const derniere = bandes.at(-1);
  if (derniere === undefined || derniere.y < page.hauteur * ZONE_PIED) return null;
  if (rangees.length > 0) {
    const basTableau = Math.max(...rangees.map((r) => r.yBas));
    return derniere.y > basTableau ? derniere : null;
  }
  const precedente = bandes.at(-2);
  return precedente === undefined || derniere.y - precedente.y > ECART_MIN_PIED ? derniere : null;
}

/** Textes de la moitié gauche d'une bande (bloc des filtres, « Listing n° »). */
function texteGauche(page: PageTexte, bande: Bande): string {
  return bande.elements
    .filter((e) => e.x < page.largeur / 2)
    .map((e) => e.texte.trim())
    .join(' ')
    .trim();
}

interface EnTetePage {
  numeroListing: string;
  filtres: string[];
}

/**
 * « Listing n° … » et bloc des filtres (moitié gauche, entre « Inventaire du … » et la ligne
 * d'intitulés ; le cadre Comptage / Signature est à droite). « Le … » est ignoré (D2-06).
 */
function lireEnTetePage(page: PageTexte, entete: EnteteTableau): EnTetePage {
  const bandes = regrouperParBande(page.elements.filter((e) => e.y < entete.y - TOLERANCE_BANDE));
  let numeroListing = '';
  let yDebutFiltres = -Infinity;
  for (const bande of bandes) {
    const texte = texteGauche(page, bande);
    if (lireDateInventaire({ ...page, elements: bande.elements }) !== null) {
      yDebutFiltres = Math.max(yDebutFiltres, bande.y);
    }
    const listing = MOTIF_LISTING.exec(texte);
    if (listing !== null) {
      numeroListing = (listing[1] ?? '').trim();
      yDebutFiltres = Math.max(yDebutFiltres, bande.y);
    }
  }
  const filtres = Number.isFinite(yDebutFiltres)
    ? bandes
        .filter((b) => b.y > yDebutFiltres + TOLERANCE_BANDE)
        .map((b) => texteGauche(page, b))
        .filter((t) => t !== '')
    : [];
  return { numeroListing, filtres };
}

type Interpretation = { ligne: LigneListe } | { anomalie: Anomalie };

/**
 * Contrôles de découpage. Texte à cheval sur deux colonnes : bloquant dans les deux modes.
 * DBS coupe ses textes à la largeur de la cellule (sur le modèle, 5,3 pt au moins entre deux
 * cellules), mais pdf.js fusionne deux morceaux voisins séparés de moins de 0,6 corps (4,2 pt
 * en corps 7) : un Casier collé à une Désignation pleine serait sinon lu comme Désignation et
 * la ligne triée « sans casier ». Mode dégradé (bornes estimées) : un montant en colonne texte
 * trahit aussi un glissement.
 */
function problemesDecoupage(brute: LigneBrute, mode: ModeBornes): string[] {
  const problemes: string[] = [];
  if (mode === 'donnees') {
    for (const nom of COLONNES_TEXTE) {
      const valeur = (brute.cellules[nom] ?? '').trim();
      if (MOTIF_MONTANT.test(valeur)) {
        problemes.push(`montant dans la colonne ${INTITULES_LISTE[nom]} (« ${valeur} »)`);
      }
    }
  }
  if (brute.aCheval.length > 0) {
    problemes.push(`texte à cheval sur deux colonnes (« ${brute.aCheval.join(' ')} »)`);
  }
  return problemes;
}

/**
 * Ligne article = Référence non vide + PA lisible ; Qté théo. doit être un nombre et Comptag
 * vide ou un nombre. Les textes sont repris tels quels.
 */
function interpreterLigne(brute: LigneBrute, page: number, mode: ModeBornes): Interpretation {
  const cellule = (nom: NomColonne): string => brute.cellules[nom] ?? '';
  const problemes: string[] = [];
  if (cellule('reference').trim() === '') problemes.push(`${INTITULES_LISTE.reference} absente`);
  if (essayerCentiemes(cellule('pa')) === null) {
    problemes.push(`${INTITULES_LISTE.pa} illisible (« ${cellule('pa').trim()} »)`);
  }
  if (essayerCentiemes(cellule('qteTheo')) === null) {
    problemes.push(`${INTITULES_LISTE.qteTheo} illisible (« ${cellule('qteTheo').trim()} »)`);
  }
  const comptage = cellule('comptage').trim();
  if (comptage !== '' && essayerCentiemes(comptage) === null) {
    problemes.push(`${INTITULES_LISTE.comptage} illisible (« ${comptage} »)`);
  }
  if (brute.horsColonnes.length > 0) {
    problemes.push(`texte hors colonnes (« ${brute.horsColonnes.join(' ')} »)`);
  }
  problemes.push(...problemesDecoupage(brute, mode));
  if (problemes.length > 0) {
    return {
      anomalie: anomalie(page, brute.texteBrut, `Ligne illisible : ${problemes.join(' ; ')}`),
    };
  }
  return {
    ligne: {
      page,
      fournisseur: cellule('fournisseur'),
      constructeur: cellule('constructeur'),
      reference: cellule('reference'),
      designation: cellule('designation'),
      casier: cellule('casier'),
      qteTheo: cellule('qteTheo').trim(),
      comptage,
      pa: cellule('pa').trim(),
      texteBrut: brute.texteBrut,
    },
  };
}

interface LecturePage {
  lignes: LigneListe[];
  anomalies: Anomalie[];
  nbRangees: number;
  enTete: EnTetePage | null;
  pied: PiedDePage | null;
}

function lirePage(page: PageTexte): LecturePage {
  const resultat: LecturePage = {
    lignes: [],
    anomalies: [],
    nbRangees: 0,
    enTete: null,
    pied: null,
  };
  const entete = repererEntete(page, PROFIL_LISTE);
  if (entete === null) {
    resultat.anomalies.push(anomalieEtat(page.numero, 'Intitulés de colonnes introuvables'));
    return resultat;
  }
  const manquantes = colonnesManquantes(entete.colonnes, PROFIL_LISTE.obligatoires);
  if (manquantes.length > 0) {
    resultat.anomalies.push(
      anomalieEtat(
        page.numero,
        `Colonnes introuvables : ${manquantes.map((nom) => INTITULES_LISTE[nom]).join(', ')}`,
      ),
    );
    return resultat;
  }
  resultat.enTete = lireEnTetePage(page, entete);

  const rangees = rangeesTracees(page.traits, entete, entete.colonnes);
  const sousEntete = page.elements.filter((e) => e.y > entete.y + TOLERANCE_BANDE);
  const bandePied = trouverPied(page, regrouperParBande(sousEntete), rangees);
  if (bandePied !== null) resultat.pied = lirePiedDeBande(page, bandePied);
  const limiteBasse = bandePied === null ? Infinity : bandePied.y - TOLERANCE_BANDE;
  const corps = sousEntete.filter((e) => e.y < limiteBasse);

  const brutes = regrouperLignes(corps, entete.colonnes);
  // Complétude : rangées tracées si le PDF livre ses traits, sinon bandes de texte du tableau.
  resultat.nbRangees = rangees.length > 0 ? rangees.length : brutes.length;
  for (const brute of brutes) {
    if (rangees.length > 0 && !rangees.some((r) => brute.y > r.yHaut && brute.y < r.yBas)) {
      resultat.anomalies.push(
        anomalie(page.numero, brute.texteBrut, 'Texte hors des rangées du tableau'),
      );
      continue;
    }
    const interpretation = interpreterLigne(brute, page.numero, entete.mode);
    if ('ligne' in interpretation) resultat.lignes.push(interpretation.ligne);
    else resultat.anomalies.push(interpretation.anomalie);
  }
  return resultat;
}

/** Message d'un PDF qui n'est pas une liste de comptage (avec renvoi s'il s'agit d'un état d'écarts). */
function erreurPasListe(pages: readonly PageTexte[]): ErreurLecture {
  if (pages.some(estPageEcarts)) {
    return new ErreurLecture('etatEcartsSurTri', MESSAGES.etatEcartsSurTri, 'ecarts');
  }
  return new ErreurLecture('pasListeComptage', MESSAGES.pasListeComptage);
}

/**
 * Orchestration : pages « LISTE DE COMPTAGE » → en-tête → colonnes → rangées → lignes.
 * Lève ErreurLecture (pdfScanne, pasListeComptage, etatEcartsSurTri) quand le PDF n'est pas
 * exploitable ; les incohérences de contenu sont renvoyées en anomalies (controlesListe.ts).
 */
export function lireListeComptage(pages: readonly PageTexte[]): ResultatLectureListe {
  verifierTextePresent(pages);
  const pagesListe = pages.filter(estPageListeComptage);
  if (pagesListe.length === 0) throw erreurPasListe(pages);

  const dateInventaire = pagesListe.map(lireDateInventaire).find((d) => d !== null) ?? null;
  if (dateInventaire === null) throw erreurPasListe(pages);

  const lignes: LigneListe[] = [];
  const anomalies: Anomalie[] = [];
  let nbRangeesTableau = 0;
  let enTete: EnTetePage | null = null;
  let pied: PiedDePage | null = null;
  for (const page of pagesListe) {
    const lecture = lirePage(page);
    lignes.push(...lecture.lignes);
    anomalies.push(...lecture.anomalies);
    nbRangeesTableau += lecture.nbRangees;
    enTete ??= lecture.enTete;
    pied ??= lecture.pied;
  }

  const entete: EnTeteListe = {
    dateInventaire,
    numeroListing: enTete?.numeroListing ?? '',
    filtres: enTete?.filtres ?? [],
    piedGauche: pied?.gauche ?? '',
    piedDroit: pied?.droit ?? '',
  };
  const numerosListe = new Set(pagesListe.map((p) => p.numero));
  return {
    entete,
    lignes,
    anomalies,
    diagnostic: {
      pagesListe: [...numerosListe],
      pagesIgnorees: pages.map((p) => p.numero).filter((n) => !numerosListe.has(n)),
      datesInventaire: datesInventaireDistinctes(pagesListe),
      nbRangeesTableau,
    },
  };
}
