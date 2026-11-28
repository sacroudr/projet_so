import { nomFichierListeTriee, titreListeTriee } from '../domain/site';
import { trierLignes } from '../domain/tri';
import type { EnTeteListe, LigneListe, ResultatLectureListe } from '../domain/types';
import { ErreurLecture } from '../erreurs';
import { MESSAGES } from '../messages';
import { estBloquant } from '../validation/controles';
import { controlerListe, verifierLignesPresentes } from '../validation/controlesListe';
import { dessinerPageListe } from './dessinerPage';
import {
  creerDocumentDbs,
  formaterDateGeneration,
  paginer,
  type ListeComptage,
  type PolicesListe,
} from './documentDbs';
import { FILTRES, JEU_TRI, PAGE, type JeuColonnes } from './gabarit';

/** 1re ligne du bloc des filtres de la liste triée (D2-06). */
export const FILTRE_TRI = FILTRES.lignes[0].texte;

/** Filtres repris de l'entrée, sauf la 1re ligne (critère de tri DBS) qui devient « Tri par casier et référence ». */
export function filtresListeTriee(filtres: readonly string[]): string[] {
  return [FILTRE_TRI, ...filtres.slice(1)];
}

export interface ParametresListeDbs {
  entete: EnTeteListe;
  /** Lignes dans l'ordre d'impression. */
  lignes: readonly LigneListe[];
  /** Filtres imprimés tels quels. */
  filtres: readonly string[];
  /** Date imprimée « Le … » et métadonnées. */
  dateGeneration: Date;
  polices: PolicesListe;
  /** Colonnes ; JEU_TRI pour la liste triée. */
  jeu: JeuColonnes;
  /** Métadonnée Title. */
  titre: string;
}

/**
 * PDF au gabarit DBS d'une liste de comptage, 40 lignes par page (D2-02, D2-08) ; intitulé de
 * la dernière colonne (PA / PMP) et rangée « Total valorisation » repris de l'en-tête lu.
 */
export async function genererListeDbs(parametres: ParametresListeDbs): Promise<Uint8Array> {
  const { entete, lignes, filtres, dateGeneration, polices, jeu, titre } = parametres;
  const { document, policesDessin } = await creerDocumentDbs(titre, dateGeneration, polices);
  const dateAffichee = formaterDateGeneration(dateGeneration);
  const total = entete.totalValorisation;
  // « Total valorisation » sous la dernière ligne ; page supplémentaire si la dernière est pleine.
  const pages = paginer(lignes, { rangeeTotal: total !== null });
  pages.forEach((lignesPage, index) => {
    const page = document.addPage([PAGE.largeur, PAGE.hauteur]);
    dessinerPageListe(
      page,
      {
        numeroPage: index + 1,
        entete,
        dateGeneration: dateAffichee,
        filtres,
        lignes: lignesPage,
        totalValorisation: index === pages.length - 1 ? total : null,
      },
      policesDessin,
      jeu,
    );
  });
  return document.save();
}

export interface ParametresListeTriee {
  entete: EnTeteListe;
  /** Lignes déjà triées (D2-05). */
  lignes: readonly LigneListe[];
  dateGeneration: Date;
  polices: PolicesListe;
}

/** Liste triée : gabarit DBS sans Qté théo. (D2-04), filtres et titre de la demande 2. */
export function genererListeTriee(parametres: ParametresListeTriee): Promise<Uint8Array> {
  return genererListeDbs({
    ...parametres,
    filtres: filtresListeTriee(parametres.entete.filtres),
    jeu: JEU_TRI,
    titre: titreListeTriee(parametres.entete),
  });
}

/**
 * Orchestration : contrôles (D2-10), tri DBS stable (D2-05), génération. Lève ErreurLecture
 * « lignesIllisiblesTri » si une anomalie est bloquante, « listeVide » si aucune ligne :
 * jamais de liste incomplète.
 */
export async function construireListeTriee(
  resultat: ResultatLectureListe,
  options: { dateGeneration: Date; polices: PolicesListe },
): Promise<ListeComptage> {
  const anomalies = [...resultat.anomalies, ...controlerListe(resultat)];
  if (estBloquant(anomalies)) {
    throw new ErreurLecture('lignesIllisiblesTri', MESSAGES.lignesIllisiblesTri);
  }
  verifierLignesPresentes(resultat, anomalies);

  const lignes = trierLignes(resultat.lignes);
  const octets = await genererListeTriee({ entete: resultat.entete, lignes, ...options });
  return {
    octets,
    nomFichier: nomFichierListeTriee(resultat.entete),
    nbArticles: lignes.length,
    nbPages: paginer(lignes, { rangeeTotal: resultat.entete.totalValorisation !== null }).length,
  };
}
