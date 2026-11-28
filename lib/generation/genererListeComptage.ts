import { versLigneComptage } from '../domain/mapping';
import { nomFichierSortie, titreListe } from '../domain/site';
import { trierLignes } from '../domain/tri';
import type { EnTeteInventaire, LigneComptage, ResultatLecture } from '../domain/types';
import { ErreurLecture } from '../erreurs';
import { MESSAGES } from '../messages';
import { controler, estBloquant, verifierArticlesPresents } from '../validation/controles';
import { dessinerPage } from './dessinerPage';
import {
  creerDocumentDbs,
  formaterDateGeneration,
  paginer,
  type ListeComptage,
  type PolicesListe,
} from './documentDbs';
import { PAGE } from './gabarit';

export {
  formaterDateGeneration,
  paginer,
  type ListeComptage,
  type OptionsPagination,
  type PolicesListe,
} from './documentDbs';

export interface ParametresGeneration {
  entete: EnTeteInventaire;
  /** Lignes déjà triées (RG-09). */
  lignes: readonly LigneComptage[];
  /**
   * « Valeur des écarts » lue dans l'état d'écarts (valeur imprimée par DBS, jamais
   * recalculée), imprimée sous la dernière ligne. null : pas de rangée (ne devrait pas
   * arriver sur un état DBS complet, la lecture la trouve en fin d'état).
   */
  valeurEcartsCentimes: number | null;
  dateGeneration: Date;
  polices: PolicesListe;
}

/** Génère le PDF « LISTE DE COMPTAGE » (pdf-lib + fontkit, polices sous-ensemblées), 40 lignes par page. */
export async function genererListeComptage(parametres: ParametresGeneration): Promise<Uint8Array> {
  const { entete, lignes, valeurEcartsCentimes, dateGeneration, polices } = parametres;

  const { document, policesDessin } = await creerDocumentDbs(
    titreListe(entete),
    dateGeneration,
    polices,
  );

  const dateAffichee = formaterDateGeneration(dateGeneration);
  const pages = paginer(lignes, { rangeeTotal: valeurEcartsCentimes !== null });
  pages.forEach((lignesPage, index) => {
    const page = document.addPage([PAGE.largeur, PAGE.hauteur]);
    const estDerniere = index === pages.length - 1;
    dessinerPage(
      page,
      {
        numeroPage: index + 1,
        entete,
        dateGeneration: dateAffichee,
        lignes: lignesPage,
        valeurEcartsCentimes: estDerniere ? valeurEcartsCentimes : null,
      },
      policesDessin,
    );
  });

  return document.save();
}

/**
 * Orchestration : contrôles (RG-15, RG-16), mapping (RG-05 à RG-08), tri (RG-09), génération.
 * Lève ErreurLecture « lignesIllisibles » si une anomalie est bloquante, « aucunArticle » si vide :
 * jamais de liste incomplète.
 */
export async function construireListeComptage(
  resultat: ResultatLecture,
  options: { dateGeneration: Date; polices: PolicesListe },
): Promise<ListeComptage> {
  const anomalies = [...resultat.anomalies, ...controler(resultat)];
  if (estBloquant(anomalies)) {
    throw new ErreurLecture('lignesIllisibles', MESSAGES.lignesIllisibles);
  }
  verifierArticlesPresents(resultat, anomalies);

  const lignes = trierLignes(resultat.lignes.map(versLigneComptage));
  const { valeurEcartsCentimes } = resultat;
  const octets = await genererListeComptage({
    entete: resultat.entete,
    lignes,
    valeurEcartsCentimes,
    ...options,
  });
  return {
    octets,
    nomFichier: nomFichierSortie(resultat.entete),
    nbArticles: lignes.length,
    nbPages: paginer(lignes, { rangeeTotal: valeurEcartsCentimes !== null }).length,
  };
}
