import { extraireSite } from '../domain/site';
import { trierLignes } from '../domain/tri';
import type { LigneListe, RangeeTotalListe, ResultatLectureListe } from '../domain/types';
import type { PageTexte } from '../extraction/elementsTexte';
import { lireListeComptage } from '../extraction/lireListeComptage';
import type { ListeComptage } from '../generation/documentDbs';
import { MESSAGES, type CodeMessage } from '../messages';
import { estBloquant } from '../validation/controles';
import { controlerListe, verifierLignesPresentes } from '../validation/controlesListe';
import {
  chargerPolices,
  nbPagesSortie,
  traiterAvec,
  versEchec,
  type FichierDepose,
  type OptionsGeneration,
  type OptionsTraitement,
  type ResultatTraitementDe,
} from './traiterFichier';

/**
 * Orchestration de la page « Trier la liste des pièces non comptées » (demande 2), sur le même parcours
 * que l'état d'écarts (traiterAvec) : lecture → contrôles → tri DBS → récapitulatif ; la
 * génération (pdf-lib) n'est chargée qu'au clic.
 */

export interface RecapitulatifTri {
  nbArticles: number;
  nbSansCasier: number;
  nbPages: number;
  dateInventaire: string;
  /** Site extrait du pied de page gauche, comme pour la demande 1. */
  site: string;
  /** Numéro « Listing n° » repris de l'entrée ; chaîne vide s'il est absent. */
  numeroListing: string;
  /** Intitulé de la dernière colonne, tel que lu dans l'entrée (« PA » ou « PMP »). */
  intitulePrix: string;
  /** Rangée « Total valorisation » de l'entrée, reprise telle quelle ; null si absente. */
  totalValorisation: RangeeTotalListe | null;
}

export type ResultatTraitementTri = ResultatTraitementDe<{
  lecture: ResultatLectureListe;
  /** Lignes triées, telles qu'imprimées (D2-05). */
  lignes: LigneListe[];
  recapitulatif: RecapitulatifTri;
}>;

/** Refus génériques reformulés pour une liste de comptage (le texte d'origine cite l'état d'écarts). */
const CODES_LISTE: Partial<Record<CodeMessage, CodeMessage>> = {
  tropDePages: 'tropDePagesListe',
  tropComplexe: 'tropComplexeListe',
};

function adapterCode(code: CodeMessage): CodeMessage {
  return CODES_LISTE[code] ?? code;
}

/** Après lecture : contrôles (D2-10), tri DBS stable (D2-05), récapitulatif. Fonction pure. */
export function analyserListe(lecture: ResultatLectureListe): ResultatTraitementTri {
  const anomalies = [...lecture.anomalies, ...controlerListe(lecture)];
  if (estBloquant(anomalies)) {
    return {
      statut: 'anomalies',
      message: MESSAGES.lignesIllisiblesTri,
      anomalies: anomalies.filter((a) => a.bloquante),
    };
  }
  try {
    verifierLignesPresentes(lecture, anomalies);
  } catch (cause) {
    return versEchec(cause);
  }
  const lignes = trierLignes(lecture.lignes);
  return {
    statut: 'succes',
    lecture,
    lignes,
    avertissements: anomalies,
    recapitulatif: {
      nbArticles: lignes.length,
      nbSansCasier: lignes.filter((l) => l.casier.trim() === '').length,
      nbPages: nbPagesSortie(lignes.length, lecture.entete.totalValorisation !== null),
      dateInventaire: lecture.entete.dateInventaire,
      site: extraireSite(lecture.entete.piedGauche),
      numeroListing: lecture.entete.numeroListing,
      intitulePrix: lecture.entete.intitulePrix,
      totalValorisation: lecture.entete.totalValorisation,
    },
  };
}

/** Lit et trie une liste de comptage déposée ; ne lève jamais. */
export function traiterListeComptage(
  fichiers: ArrayLike<FichierDepose>,
  options: OptionsTraitement = {},
): Promise<ResultatTraitementTri> {
  return traiterAvec(
    fichiers,
    options,
    (pages: PageTexte[]) => analyserListe(lireListeComptage(pages)),
    adapterCode,
  );
}

/** Génère la liste triée au clic (pdf-lib chargé dynamiquement, polices en cache). */
export async function preparerListeTriee(
  lecture: ResultatLectureListe,
  options: OptionsGeneration = {},
): Promise<ListeComptage> {
  const [{ construireListeTriee }, polices] = await Promise.all([
    import('../generation/genererListeTriee'),
    chargerPolices(options.telecharger),
  ]);
  return construireListeTriee(lecture, {
    dateGeneration: options.dateGeneration ?? new Date(),
    polices,
  });
}
