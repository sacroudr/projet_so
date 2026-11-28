import fontkit from '@pdf-lib/fontkit';
import { PDFDocument } from 'pdf-lib';
import { versLigneComptage } from '../domain/mapping';
import { trierLignes } from '../domain/tri';
import type { EnTeteInventaire, LigneComptage, ResultatLecture } from '../domain/types';
import { ErreurLecture } from '../erreurs';
import { MESSAGES } from '../messages';
import { controler, estBloquant, verifierArticlesPresents } from '../validation/controles';
import { dessinerPage, preparerPolice, type PolicesDessin } from './dessinerPage';
import { PAGE, TABLEAU } from './gabarit';

/** Octets des polices Arimo (public/fonts/) : chargés par l'appelant, jamais lus ici. */
export interface PolicesListe {
  regular: Uint8Array;
  bold: Uint8Array;
}

export interface ParametresGeneration {
  entete: EnTeteInventaire;
  /** Lignes déjà triées (RG-09). */
  lignes: readonly LigneComptage[];
  /** Date affichée « Le jj/mm/aaaa à hh:mm » (heure locale). */
  dateGeneration: Date;
  polices: PolicesListe;
}

/** Métadonnées neutres : aucune donnée personnelle (pas d'auteur, ni de logiciel nommé). */
const METADONNEES = {
  titre: 'Liste de comptage',
  producteur: 'Liste de comptage',
} as const;

const deuxChiffres = (n: number): string => n.toString().padStart(2, '0');

/** « Le 26/11/2026 à 14:30 » (RG-13), heure locale. */
export function formaterDateGeneration(date: Date): string {
  const jour = `${deuxChiffres(date.getDate())}/${deuxChiffres(date.getMonth() + 1)}/${date.getFullYear()}`;
  return `Le ${jour} à ${deuxChiffres(date.getHours())}:${deuxChiffres(date.getMinutes())}`;
}

/** Découpe en pages de 40 lignes ; au moins une page (en-tête seul si aucune ligne). */
export function paginer<T>(lignes: readonly T[], parPage: number = TABLEAU.lignes.nombre): T[][] {
  if (lignes.length === 0) return [[]];
  const pages: T[][] = [];
  for (let debut = 0; debut < lignes.length; debut += parPage) {
    pages.push(lignes.slice(debut, debut + parPage));
  }
  return pages;
}

/** Génère le PDF « LISTE DE COMPTAGE » (pdf-lib + fontkit, polices sous-ensemblées), 40 lignes par page. */
export async function genererListeComptage(parametres: ParametresGeneration): Promise<Uint8Array> {
  const { entete, lignes, dateGeneration, polices } = parametres;

  const document = await PDFDocument.create({ updateMetadata: false });
  document.registerFontkit(fontkit);
  const policesDessin: PolicesDessin = {
    normale: preparerPolice(await document.embedFont(polices.regular, { subset: true })),
    grasse: preparerPolice(await document.embedFont(polices.bold, { subset: true })),
  };

  document.setTitle(METADONNEES.titre);
  document.setProducer(METADONNEES.producteur);
  document.setCreator(METADONNEES.producteur);
  document.setCreationDate(dateGeneration);
  document.setModificationDate(dateGeneration);

  const dateAffichee = formaterDateGeneration(dateGeneration);
  paginer(lignes).forEach((lignesPage, index) => {
    const page = document.addPage([PAGE.largeur, PAGE.hauteur]);
    dessinerPage(
      page,
      { numeroPage: index + 1, entete, dateGeneration: dateAffichee, lignes: lignesPage },
      policesDessin,
    );
  });

  return document.save();
}

/** « Inventaire du 14/09/2026 à 07:32 » → jour, mois, année, heure, minute. */
const MOTIF_DATE_INVENTAIRE = /(\d{2})\/(\d{2})\/(\d{4})\D+(\d{2}):(\d{2})/;
const NOM_FICHIER_PAR_DEFAUT = 'Liste de comptage.pdf';

/**
 * `Liste de comptage - Inventaire du AAAA-MM-JJ HHMM.pdf`. Si la date d'inventaire
 * est illisible (ne devrait pas arriver après lecture), nom générique plutôt qu'une erreur.
 */
export function nomFichierSortie(entete: EnTeteInventaire): string {
  const correspondance = MOTIF_DATE_INVENTAIRE.exec(entete.dateInventaire);
  if (correspondance === null) return NOM_FICHIER_PAR_DEFAUT;
  const [, jour, mois, annee, heure, minute] = correspondance;
  return `Liste de comptage - Inventaire du ${annee}-${mois}-${jour} ${heure}${minute}.pdf`;
}

export interface ListeComptage {
  octets: Uint8Array;
  nomFichier: string;
  nbArticles: number;
  nbPages: number;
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
  const octets = await genererListeComptage({ entete: resultat.entete, lignes, ...options });
  return {
    octets,
    nomFichier: nomFichierSortie(resultat.entete),
    nbArticles: lignes.length,
    nbPages: paginer(lignes).length,
  };
}
