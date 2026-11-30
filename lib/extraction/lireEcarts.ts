import { ErreurLecture } from '../erreurs';
import { MESSAGES } from '../messages';
import type { Anomalie, LigneEcart, ResultatLecture } from '../domain/types';
import { verifierTextePresent } from './chargerPdf';
import {
  colonnesManquantes,
  INTITULES_DBS,
  repererEntete,
  type ModeBornes,
  type NomColonne,
} from './colonnes';
import type { ElementTexte, PageTexte } from './elementsTexte';
import { regrouperLignes, regrouperParBande, TOLERANCE_BANDE, type LigneBrute } from './lignes';
import { essayerCentiemes } from './nombres';
import {
  bandePiedDePage,
  datesInventaireDistinctes,
  estPageListeComptage,
  filtrerPagesEcarts,
  lireEnTete,
  ZONE_TITRE,
} from './pages';
import { normaliserLibelle } from './texte';

/** Date de la colonne Date : `jj/mm/aaaa`, heure `hh:mm` optionnelle (« Date / heure »). */
export const MOTIF_DATE_LIGNE = /^\d{2}\/\d{2}\/\d{4}(?: \d{2}:\d{2})?$/;
const LIBELLE_VALEUR_ECARTS = 'valeur des ecarts';

/** Quantités et prix obligatoires sur une ligne article ; Mont. Ecart peut être vide. */
const COLONNES_NOMBRES_OBLIGATOIRES = ['qteTheo', 'qteCompt', 'qteStock', 'ecart', 'pmp'] as const;

/** Colonnes texte d'une ligne article (tout sauf Date et les colonnes numériques). */
const COLONNES_TEXTE: readonly NomColonne[] = [
  'fournisseur',
  'constructeur',
  'reference',
  'designation',
  'localisation',
  'famille',
];
/** Valeur qui n'a rien à faire dans une colonne texte : date ou montant au format DBS (`-1 374,80`). */
const MOTIF_DATE_OU_MONTANT = /^(?:\d{2}\/\d{2}\/\d{4}|-?\d{1,3}(?: \d{3})*,\d{2})$/;
/** Colonne « Page » (édition partielle) : un entier, ou rien. */
const MOTIF_PAGE = /^\d*$/;

function erreurPasEtatEcarts(): ErreurLecture {
  return new ErreurLecture('pasEtatEcarts', MESSAGES.pasEtatEcarts);
}

/** Ligne du tableau illisible (bloquante, RG-15). */
function anomalie(page: number, texteBrut: string, raison: string): Anomalie {
  return { page, texteBrut, raison, bloquante: true, portee: 'ligne' };
}

/** Constat bloquant sur l'état lui-même, pas sur une ligne précise. */
function anomalieEtat(page: number, raison: string): Anomalie {
  return { page, texteBrut: '', raison, bloquante: true, portee: 'etat' };
}

interface ValeurEcarts {
  y: number;
  centimes: number | null;
  texteBrut: string;
}

/** Ligne « Valeur des écarts » : libellé suivi du montant, éventuellement seule sur la page. */
function lireValeurEcarts(elements: readonly ElementTexte[]): ValeurEcarts | null {
  for (const bande of regrouperParBande(elements)) {
    const indexLibelle = bande.elements.findIndex((e) =>
      normaliserLibelle(e.texte).startsWith(LIBELLE_VALEUR_ECARTS),
    );
    if (indexLibelle < 0) continue;
    const montant = bande.elements
      .slice(indexLibelle + 1)
      .map((e) => e.texte)
      .join(' ');
    return {
      y: bande.y,
      centimes: essayerCentiemes(montant),
      texteBrut: bande.elements.map((e) => e.texte).join(' '),
    };
  }
  return null;
}

type Interpretation = { ligne: LigneEcart } | { anomalie: Anomalie };

/**
 * Contrôles de découpage propres au mode dégradé (bornes déduites des données, sans traits) :
 * au moindre signe que les colonnes ont glissé, la ligne est rejetée (RG-15) plutôt que lue
 * de travers. Ils complètent la lecture des nombres, qui rejette déjà le texte en colonne numérique.
 */
function problemesDecoupage(brute: LigneBrute): string[] {
  const problemes: string[] = [];
  for (const nom of COLONNES_TEXTE) {
    const valeur = (brute.cellules[nom] ?? '').trim();
    if (MOTIF_DATE_OU_MONTANT.test(valeur)) {
      problemes.push(`date ou montant dans la colonne ${INTITULES_DBS[nom]} (« ${valeur} »)`);
    }
  }
  const valeurPage = (brute.cellules.page ?? '').trim();
  if (!MOTIF_PAGE.test(valeurPage)) {
    problemes.push(`${INTITULES_DBS.page} illisible (« ${valeurPage} »)`);
  }
  if (brute.aCheval.length > 0) {
    problemes.push(`texte à cheval sur deux colonnes (« ${brute.aCheval.join(' ')} »)`);
  }
  return problemes;
}

/** Transforme une ligne brute en LigneEcart, ou en anomalie si un nombre est illisible. */
function interpreterLigne(brute: LigneBrute, page: number, mode: ModeBornes): Interpretation {
  const cellule = (nom: NomColonne): string => brute.cellules[nom] ?? '';
  const problemes: string[] = [];

  const nombres = {} as Record<(typeof COLONNES_NOMBRES_OBLIGATOIRES)[number], number>;
  for (const nom of COLONNES_NOMBRES_OBLIGATOIRES) {
    const valeur = essayerCentiemes(cellule(nom));
    if (valeur === null) problemes.push(`${INTITULES_DBS[nom]} illisible (« ${cellule(nom)} »)`);
    else nombres[nom] = valeur;
  }

  const texteMontant = cellule('montantEcart').trim();
  const montant = texteMontant === '' ? null : essayerCentiemes(texteMontant);
  if (texteMontant !== '' && montant === null) {
    problemes.push(`${INTITULES_DBS.montantEcart} illisible (« ${texteMontant} »)`);
  }
  if (brute.horsColonnes.length > 0) {
    problemes.push(`texte hors colonnes (« ${brute.horsColonnes.join(' ')} »)`);
  }
  if (mode === 'donnees') problemes.push(...problemesDecoupage(brute));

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
      localisation: cellule('localisation'),
      famille: cellule('famille'),
      date: cellule('date').trim(),
      qteTheoCentiemes: nombres.qteTheo,
      qteComptCentiemes: nombres.qteCompt,
      qteStockCentiemes: nombres.qteStock,
      ecartCentiemes: nombres.ecart,
      pmpCentimes: nombres.pmp,
      montantEcartCentimes: montant,
      texteBrut: brute.texteBrut,
    },
  };
}

interface LecturePage {
  lignes: LigneEcart[];
  anomalies: Anomalie[];
  nbDates: number;
  valeur: ValeurEcarts | null;
}

/** Lit le tableau d'une page d'écarts, de la ligne d'intitulés au pied (ou à « Valeur des écarts »). */
function lirePage(page: PageTexte): LecturePage {
  const pied = bandePiedDePage(page);
  const limiteBasse = pied === null ? Infinity : pied.y - TOLERANCE_BANDE;
  const entete = repererEntete(page);
  const haut = entete === null ? -Infinity : entete.y + TOLERANCE_BANDE;
  const zone = page.elements.filter((e) => e.y > haut && e.y < limiteBasse);
  const valeur = lireValeurEcarts(zone);
  const limiteTableau = valeur === null ? limiteBasse : valeur.y - TOLERANCE_BANDE;
  const corps = zone.filter((e) => e.y < limiteTableau);

  const resultat: LecturePage = { lignes: [], anomalies: [], nbDates: 0, valeur };
  if (entete === null) {
    // Page sans tableau (ex. « Valeur des écarts » seule) : tout autre texte est suspect.
    for (const bande of regrouperParBande(corps)) {
      const texte = bande.elements.map((e) => e.texte).join(' ');
      // Le titre, la date d'inventaire et « Page n » sont dans la zone de titre.
      if (bande.y > page.hauteur * ZONE_TITRE) {
        resultat.anomalies.push(
          anomalie(page.numero, texte, 'Texte hors tableau (intitulés de colonnes introuvables)'),
        );
      }
    }
    return resultat;
  }

  const manquantes = colonnesManquantes(entete.colonnes);
  if (manquantes.length > 0) {
    resultat.anomalies.push(
      anomalieEtat(
        page.numero,
        `Colonnes introuvables : ${manquantes.map((nom) => INTITULES_DBS[nom]).join(', ')}`,
      ),
    );
    return resultat;
  }

  for (const brute of regrouperLignes(corps, entete.colonnes)) {
    if (MOTIF_DATE_LIGNE.test((brute.cellules.date ?? '').trim())) resultat.nbDates++;
    const interpretation = interpreterLigne(brute, page.numero, entete.mode);
    if ('ligne' in interpretation) resultat.lignes.push(interpretation.ligne);
    else resultat.anomalies.push(interpretation.anomalie);
  }
  return resultat;
}

/**
 * Orchestration : pages → en-tête → colonnes → lignes → ResultatLecture.
 * Lève ErreurLecture (pdfScanne, pasEtatEcarts) quand le PDF n'est pas exploitable ;
 * les incohérences de contenu sont renvoyées en anomalies (voir validation/controles.ts).
 */
export function lireEcarts(pages: readonly PageTexte[]): ResultatLecture {
  verifierTextePresent(pages);
  // Une liste de comptage s'est trompée d'onglet : même message, avec renvoi vers le tri (D2-10).
  if (pages.some(estPageListeComptage)) {
    throw new ErreurLecture('pasEtatEcarts', MESSAGES.pasEtatEcarts, 'listeComptage');
  }
  const pagesEcarts = filtrerPagesEcarts(pages);
  if (pagesEcarts.length === 0) throw erreurPasEtatEcarts();

  const entete = lireEnTete(pagesEcarts);
  const numerosEcarts = new Set(pagesEcarts.map((p) => p.numero));
  const lignes: LigneEcart[] = [];
  const anomalies: Anomalie[] = [];
  let nbDatesTrouvees = 0;
  let valeur: (ValeurEcarts & { page: number }) | null = null;

  for (const page of pagesEcarts) {
    const lecture = lirePage(page);
    if (valeur !== null) {
      // L'état s'arrête à « Valeur des écarts » : une page d'écarts au-delà est incohérente.
      if (lecture.lignes.length > 0 || lecture.anomalies.length > 0) {
        anomalies.push(anomalieEtat(page.numero, 'Lignes situées après « Valeur des écarts »'));
      }
      continue;
    }
    lignes.push(...lecture.lignes);
    anomalies.push(...lecture.anomalies);
    nbDatesTrouvees += lecture.nbDates;
    if (lecture.valeur !== null) valeur = { ...lecture.valeur, page: page.numero };
  }

  if (valeur !== null && valeur.centimes === null) {
    anomalies.push(anomalie(valeur.page, valeur.texteBrut, '« Valeur des écarts » illisible'));
  }

  return {
    entete,
    lignes,
    anomalies,
    valeurEcartsCentimes: valeur?.centimes ?? null,
    diagnostic: {
      pagesEcarts: [...numerosEcarts],
      pagesIgnorees: pages.map((p) => p.numero).filter((n) => !numerosEcarts.has(n)),
      datesInventaire: datesInventaireDistinctes(pagesEcarts),
      nbDatesTrouvees,
    },
  };
}
