import fontkit from '@pdf-lib/fontkit';
import { PDFDocument } from 'pdf-lib';
import { preparerPolice, type PolicesDessin } from './dessinerPage';

/*
 * Socle commun des PDF au gabarit DBS (demandes 1, 2 et 3) : document, polices intégrées,
 * métadonnées neutres, date de génération, pagination.
 */

/** Octets des polices Arimo (public/fonts/) : chargés par l'appelant, jamais lus ici. */
export interface PolicesListe {
  regular: Uint8Array;
  bold: Uint8Array;
}

/**
 * Métadonnées neutres : pas d'auteur ni de logiciel nommé. Le titre est le nom du fichier
 * sans extension (sans le nom de l'utilisateur) : c'est lui que le lecteur PDF du navigateur
 * affiche dans l'onglet et propose à l'impression.
 */
const PRODUCTEUR = 'Liste de comptage';

const deuxChiffres = (n: number): string => n.toString().padStart(2, '0');

/** « Le 26/11/2026 à 14:30 » (RG-13), heure locale. */
export function formaterDateGeneration(date: Date): string {
  const jour = `${deuxChiffres(date.getDate())}/${deuxChiffres(date.getMonth() + 1)}/${date.getFullYear()}`;
  return `Le ${jour} à ${deuxChiffres(date.getHours())}:${deuxChiffres(date.getMinutes())}`;
}

// Pagination (module léger, partagé avec l'écran) : réexportée pour les appelants historiques.
export { paginer, paginerParZone, type OptionsPagination, type PageZone } from './pagination';

/** Document pdf-lib prêt à dessiner : polices Arimo sous-ensemblées, titre et métadonnées neutres. */
export async function creerDocumentDbs(
  titre: string,
  dateGeneration: Date,
  polices: PolicesListe,
): Promise<{ document: PDFDocument; policesDessin: PolicesDessin }> {
  const document = await PDFDocument.create({ updateMetadata: false });
  document.registerFontkit(fontkit);
  const policesDessin: PolicesDessin = {
    normale: preparerPolice(await document.embedFont(polices.regular, { subset: true })),
    grasse: preparerPolice(await document.embedFont(polices.bold, { subset: true })),
  };
  // showInWindowTitleBar : le lecteur affiche le titre (et non « blob:… ») dans l'onglet.
  document.setTitle(titre, { showInWindowTitleBar: true });
  document.setProducer(PRODUCTEUR);
  document.setCreator(PRODUCTEUR);
  document.setCreationDate(dateGeneration);
  document.setModificationDate(dateGeneration);
  return { document, policesDessin };
}

/** Ce que renvoie la construction d'une liste (demande 1 ou 2). */
export interface ListeComptage {
  octets: Uint8Array;
  nomFichier: string;
  nbArticles: number;
  nbPages: number;
}
