import { preparerLignesN3, valeurEcartsN3 } from '../domain/filtreN3';
import { nomFichierListeN3, titreListeN3 } from '../domain/site';
import type { EnTeteInventaire, LigneComptageN3, ResultatLecture } from '../domain/types';
import { ErreurLecture } from '../erreurs';
import { MESSAGES } from '../messages';
import { controler, estBloquant, verifierArticlesPresents } from '../validation/controles';
import { dessinerPageN3 } from './dessinerPage';
import {
  creerDocumentDbs,
  formaterDateGeneration,
  type ListeComptage,
  type PolicesListe,
} from './documentDbs';
import { paginerParZone } from './pagination';
import { PAGE } from './gabarit';

/*
 * Demande 3 : état « Ecarts d'inventaire » du 2ᵉ comptage → « Liste de comptage N°3 ».
 * Même gabarit DBS que la demande 1 (en-tête, filtres, cadre de signature, pied, une zone par
 * feuille et 40 lignes au plus par feuille), avec Mont. Ecart à la place du PMP et, sous la dernière ligne, la « Valeur des écarts » des seuls articles retenus, calculée par l'outil (D3-07 à D3-09).
 */

export interface ParametresGenerationN3 {
  entete: EnTeteInventaire;
  /** Lignes retenues et déjà triées (preparerLignesN3). */
  lignes: readonly LigneComptageN3[];
  dateGeneration: Date;
  polices: PolicesListe;
}

/** Génère le PDF « LISTE DE COMPTAGE » N°3 (titre `liste_de_comptage_N3_<SITE>`, D3-10). */
export async function genererListeComptageN3(
  parametres: ParametresGenerationN3,
): Promise<Uint8Array> {
  const { entete, lignes, dateGeneration, polices } = parametres;
  const { document, policesDessin } = await creerDocumentDbs(
    titreListeN3(entete),
    dateGeneration,
    polices,
  );
  const dateAffichee = formaterDateGeneration(dateGeneration);
  const total = valeurEcartsN3(lignes);
  const pages = paginerParZone(lignes, { rangeeTotal: true });
  pages.forEach(({ zone, lignes: lignesPage }, index) => {
    const page = document.addPage([PAGE.largeur, PAGE.hauteur]);
    dessinerPageN3(
      page,
      {
        numeroPage: index + 1,
        entete,
        dateGeneration: dateAffichee,
        lignes: lignesPage,
        zone,
        valeurEcartsCentimes: index === pages.length - 1 ? total : null,
      },
      policesDessin,
    );
  });
  return document.save();
}

/** Liste N°3 construite, avec le nombre d'articles écartés par le filtre. */
export interface ListeComptageN3 extends ListeComptage {
  nbEcartes: number;
}

/**
 * Orchestration : mêmes contrôles que la demande 1 (RG-15, RG-16), filtre (D3-03 à D3-06),
 * tri, génération. Lève ErreurLecture « lignesIllisibles » si une anomalie est bloquante,
 * « aucunArticle » si l'état est vide, « aucunArticleRetenuN3 » si aucun article ne respecte
 * les conditions (D3-11) : jamais de PDF vide ni incomplet.
 */
export async function construireListeComptageN3(
  resultat: ResultatLecture,
  options: { dateGeneration: Date; polices: PolicesListe },
): Promise<ListeComptageN3> {
  const anomalies = [...resultat.anomalies, ...controler(resultat)];
  if (estBloquant(anomalies)) {
    throw new ErreurLecture('lignesIllisibles', MESSAGES.lignesIllisibles);
  }
  verifierArticlesPresents(resultat, anomalies);

  const { lignes, nbEcartees } = preparerLignesN3(resultat.lignes);
  if (lignes.length === 0) {
    throw new ErreurLecture('aucunArticleRetenuN3', MESSAGES.aucunArticleRetenuN3);
  }
  const octets = await genererListeComptageN3({ entete: resultat.entete, lignes, ...options });
  return {
    octets,
    nomFichier: nomFichierListeN3(resultat.entete),
    nbArticles: lignes.length,
    nbEcartes: nbEcartees,
    nbPages: paginerParZone(lignes, { rangeeTotal: true }).length,
  };
}
