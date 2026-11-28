import fontkit from '@pdf-lib/fontkit';
import { PDFDocument } from 'pdf-lib';
import { versLigneComptage } from '../domain/mapping';
import { nomFichierSortie, titreListe } from '../domain/site';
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
  /**
   * « Valeur des écarts » lue dans l'état d'écarts (valeur imprimée par DBS, jamais
   * recalculée), imprimée sous la dernière ligne. null : pas de rangée (ne devrait pas
   * arriver sur un état DBS complet, la lecture la trouve en fin d'état).
   */
  valeurEcartsCentimes: number | null;
  dateGeneration: Date;
  polices: PolicesListe;
}

/**
 * Métadonnées neutres : pas d'auteur ni de logiciel nommé. Le titre est le nom du fichier
 * sans extension (`liste_de_comptage_<SITE>`, sans le nom de l'utilisateur) : c'est lui
 * que le lecteur PDF du navigateur affiche dans l'onglet et propose à l'impression.
 */
const PRODUCTEUR = 'Liste de comptage';

const deuxChiffres = (n: number): string => n.toString().padStart(2, '0');

/** « Le 26/11/2026 à 14:30 » (RG-13), heure locale. */
export function formaterDateGeneration(date: Date): string {
  const jour = `${deuxChiffres(date.getDate())}/${deuxChiffres(date.getMonth() + 1)}/${date.getFullYear()}`;
  return `Le ${jour} à ${deuxChiffres(date.getHours())}:${deuxChiffres(date.getMinutes())}`;
}

export interface OptionsPagination {
  /** Lignes par page ; 40 par défaut (RG-14). */
  parPage?: number;
  /**
   * true : une rangée « Valeur des écarts » suit la dernière ligne. Si la dernière page
   * est pleine, elle part sur une page supplémentaire sans ligne article (comme DBS).
   */
  rangeeTotal?: boolean;
}

/**
 * Découpe en pages de 40 lignes ; au moins une page (en-tête seul si aucune ligne).
 * Avec `rangeeTotal`, ajoute une page vide si la dernière page n'a plus de place.
 */
export function paginer<T>(lignes: readonly T[], options: OptionsPagination = {}): T[][] {
  const { parPage = TABLEAU.lignes.nombre, rangeeTotal = false } = options;
  if (lignes.length === 0) return [[]];
  const pages: T[][] = [];
  for (let debut = 0; debut < lignes.length; debut += parPage) {
    pages.push(lignes.slice(debut, debut + parPage));
  }
  if (rangeeTotal && lignes.length % parPage === 0) pages.push([]);
  return pages;
}

/** Génère le PDF « LISTE DE COMPTAGE » (pdf-lib + fontkit, polices sous-ensemblées), 40 lignes par page. */
export async function genererListeComptage(parametres: ParametresGeneration): Promise<Uint8Array> {
  const { entete, lignes, valeurEcartsCentimes, dateGeneration, polices } = parametres;

  const document = await PDFDocument.create({ updateMetadata: false });
  document.registerFontkit(fontkit);
  const policesDessin: PolicesDessin = {
    normale: preparerPolice(await document.embedFont(polices.regular, { subset: true })),
    grasse: preparerPolice(await document.embedFont(polices.bold, { subset: true })),
  };

  // showInWindowTitleBar : le lecteur affiche le titre (et non « blob:… ») dans l'onglet.
  document.setTitle(titreListe(entete), { showInWindowTitleBar: true });
  document.setProducer(PRODUCTEUR);
  document.setCreator(PRODUCTEUR);
  document.setCreationDate(dateGeneration);
  document.setModificationDate(dateGeneration);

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
