import { preparerLignesN3, valeurEcartsN3 } from '../domain/filtreN3';
import { extraireSite } from '../domain/site';
import type { LigneComptageN3, ResultatLecture } from '../domain/types';
import { lireEcarts } from '../extraction/lireEcarts';
import type { ListeComptageN3 } from '../generation/genererListeComptageN3';
import { MESSAGES } from '../messages';
import { controler, estBloquant, verifierArticlesPresents } from '../validation/controles';
import {
  chargerPolices,
  echec,
  nbPagesSortie,
  traiterAvec,
  versEchec,
  type FichierDepose,
  type OptionsGeneration,
  type OptionsTraitement,
  type Recapitulatif,
  type ResultatTraitementDe,
} from './traiterFichier';

/*
 * Orchestration de la page 3 (demande 3), sans React ni DOM : même lecture et mêmes contrôles
 * que la page 1 (D3-02), puis filtre N°3 (D3-03 à D3-06) et tri. Génération à la demande.
 */

export interface RecapitulatifN3 extends Omit<Recapitulatif, 'valeurEcartsCentimes'> {
  /** Somme des Mont. Ecart des articles retenus (calculée, ≠ valeur DBS de l'état complet). */
  valeurEcartsCentimes: number;
  /** Articles de l'état exclus par le filtre (|Ecart| < 5 et |Mont. Ecart| < 100 €). */
  nbEcartes: number;
  /** Articles lus dans l'état (retenus + écartés). */
  nbArticlesEtat: number;
}

export type ResultatTraitementN3 = ResultatTraitementDe<{
  lecture: ResultatLecture;
  /** Lignes retenues, triées, telles qu'imprimées. */
  lignes: LigneComptageN3[];
  recapitulatif: RecapitulatifN3;
}>;

/**
 * Après lecture : contrôles (identiques à la page 1), filtre, tri, récapitulatif. Aucun article
 * retenu → message « aucunArticleRetenuN3 », pas de liste (D3-11). Fonction pure.
 */
export function analyserLectureN3(lecture: ResultatLecture): ResultatTraitementN3 {
  const anomalies = [...lecture.anomalies, ...controler(lecture)];
  if (estBloquant(anomalies)) {
    return {
      statut: 'anomalies',
      message: MESSAGES.lignesIllisibles,
      anomalies: anomalies.filter((a) => a.bloquante),
    };
  }
  try {
    verifierArticlesPresents(lecture, anomalies);
  } catch (cause) {
    return versEchec(cause);
  }

  const { lignes, nbEcartees } = preparerLignesN3(lecture.lignes);
  if (lignes.length === 0) return echec('aucunArticleRetenuN3');
  return {
    statut: 'succes',
    lecture,
    lignes,
    avertissements: anomalies,
    recapitulatif: {
      nbArticles: lignes.length,
      nbEcartes: nbEcartees,
      nbArticlesEtat: lecture.lignes.length,
      nbSansCasier: lignes.filter((l) => l.casier.trim() === '').length,
      // Rangée « Valeur des écarts » (articles retenus) sous la dernière zone.
      nbPages: nbPagesSortie(lignes, true),
      valeurEcartsCentimes: valeurEcartsN3(lignes),
      dateInventaire: lecture.entete.dateInventaire,
      site: extraireSite(lecture.entete.piedGauche),
    },
  };
}

/** Traite le fichier déposé sur la page 3 ; ne lève jamais, renvoie un résultat typé. */
export function traiterFichiersN3(
  fichiers: ArrayLike<FichierDepose>,
  options: OptionsTraitement = {},
): Promise<ResultatTraitementN3> {
  return traiterAvec(fichiers, options, (pages) => analyserLectureN3(lireEcarts(pages)));
}

/** Génère la liste N°3 (pdf-lib chargé à la demande, au clic). */
export async function genererListeN3(
  lecture: ResultatLecture,
  options: OptionsGeneration = {},
): Promise<ListeComptageN3> {
  const [{ construireListeComptageN3 }, polices] = await Promise.all([
    import('../generation/genererListeComptageN3'),
    chargerPolices(options.telecharger),
  ]);
  return construireListeComptageN3(lecture, {
    dateGeneration: options.dateGeneration ?? new Date(),
    polices,
  });
}
