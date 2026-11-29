/**
 * Fabrique de « Liste de comptage » DBS NON TRIÉES (demande 2), à partir du seul exemple réel :
 * tests/fixtures/modele.pdf (liste DBS de 28 pages déjà triée par casier, colonne PA).
 * Les lignes du modèle sont mélangées avec une graine fixe puis réimprimées au gabarit DBS
 * AVEC la colonne « Qté théo. » (JEU_MODELE_DBS) : c'est une entrée réaliste, que la page
 * « Trier la liste des pièces non comptées » doit remettre dans l'ordre du modèle.
 *
 * Node uniquement (lit les polices dans public/fonts). Utilisée par les tests unitaires et par
 * scripts/generer-exemples-tri.ts, qui écrit les fixtures tests/fixtures/liste_melangee*.pdf.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, setCharacterSpacing } from 'pdf-lib';
import type { LigneListe, ResultatLectureListe } from '@/lib/domain/types';
import { dessinerPageListe, preparerPolice } from '@/lib/generation/dessinerPage';
import { formaterDateGeneration, paginer, type PolicesListe } from '@/lib/generation/documentDbs';
import { JEU_MODELE_DBS, PAGE, TABLEAU } from '@/lib/generation/gabarit';

const racine = fileURLToPath(new URL('../../../', import.meta.url));

/** Graine du mélange : la même entrée à chaque exécution. */
export const GRAINE_MELANGE = 20_261_128;
/** Nombre de lignes de la petite liste (2 pages : 40 + 20). */
export const NB_LIGNES_PETITE_LISTE = 60;
/** Critère de tri d'une liste « non triée » réaliste : DBS imprime le tri choisi en 1re ligne. */
export const FILTRE_TRI_ENTREE = 'Tri par fournisseur et référence';
/**
 * Espacement des caractères (pt) de l'entrée fabriquée. DBS place ses textes mot par mot
 * (2 886 « showText » par page) avec des avances plus serrées que les chasses Helvetica
 * standard : sur le modèle, 5,27 pt au moins séparent deux cellules. Imprimées sans cet
 * espacement, les plus longues Désignations coupées par DBS finiraient à moins de 4,2 pt du
 * Casier et pdf.js fusionnerait les deux cellules (4 lignes du modèle) : l'entrée ne serait
 * plus celle que produit DBS. Les textes, eux, sont inchangés.
 */
const ESPACEMENT_CARACTERES_DBS = -0.06;
/** « Le … » imprimé par DBS dans l'entrée : celui du modèle (20/11/2026 à 17:15, heure locale). */
export const DATE_EXPORT_DBS = new Date(2026, 10, 20, 17, 15);

export function lirePolices(): PolicesListe {
  return {
    regular: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Regular.ttf'))),
    bold: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Bold.ttf'))),
  };
}

/** Générateur pseudo-aléatoire reproductible (mulberry32), valeurs dans [0, 1[. */
export function aleatoire(graine: number): () => number {
  let etat = graine >>> 0;
  return () => {
    etat = (etat + 0x6d2b79f5) >>> 0;
    let t = etat;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Mélange de Fisher-Yates à graine fixe ; ne modifie pas l'entrée. */
export function melanger<T>(elements: readonly T[], graine: number = GRAINE_MELANGE): T[] {
  const tirage = aleatoire(graine);
  const copie = [...elements];
  for (let i = copie.length - 1; i > 0; i--) {
    const j = Math.floor(tirage() * (i + 1));
    [copie[i], copie[j]] = [copie[j] as T, copie[i] as T];
  }
  return copie;
}

/**
 * Cas pièges du modèle, toujours présents dans la petite liste (au plus `max` lignes chacun) :
 * sans casier, casier « 0 », casier composé, PA à séparateur de milliers, Qté théo. négative,
 * référence à espaces, et les deux lignes d'une égalité casier + référence (stabilité du tri).
 */
const PIEGES: ReadonlyArray<{ test: (l: LigneListe) => boolean; max: number }> = [
  { test: (l) => l.casier.trim() === '', max: 3 },
  { test: (l) => l.casier === '0', max: 1 },
  { test: (l) => l.casier === 'A03B00/V201A02', max: 1 },
  { test: (l) => l.pa === '1 374,80', max: 1 },
  { test: (l) => l.qteTheo.startsWith('-'), max: 2 },
  { test: (l) => l.reference === '133 18041', max: 1 },
  { test: (l) => l.casier === 'Z11' && l.reference === 'A0000419', max: 2 },
];

/** Échantillon de `nombre` lignes du modèle (pièges compris), dans l'ordre du modèle. */
export function echantillon(
  lignes: readonly LigneListe[],
  nombre: number = NB_LIGNES_PETITE_LISTE,
  graine: number = GRAINE_MELANGE,
): LigneListe[] {
  const retenues = new Set<LigneListe>();
  for (const { test, max } of PIEGES) {
    for (const ligne of lignes.filter(test).slice(0, max)) retenues.add(ligne);
  }
  for (const ligne of melanger(lignes, graine)) {
    if (retenues.size >= nombre) break;
    retenues.add(ligne);
  }
  return lignes.filter((l) => retenues.has(l));
}

export interface ListeFabriquee {
  /** Lignes dans l'ordre d'impression de l'entrée (mélangées). */
  lignes: LigneListe[];
  octets: Uint8Array;
}

/**
 * Imprime des lignes au gabarit DBS d'ENTRÉE (avec Qté théo., JEU_MODELE_DBS), en-tête et pied
 * du modèle, 1re ligne de filtres « Tri par fournisseur et référence ».
 *
 * Police : Helvetica STANDARD non intégrée, comme DBS (et non l'Arimo intégrée, plus large, de
 * la sortie), avec un espacement de caractères serré comme celui de DBS (voir ci-dessus).
 */
export async function imprimerListeEntree(
  modele: ResultatLectureListe,
  lignes: readonly LigneListe[],
): Promise<Uint8Array> {
  const document = await PDFDocument.create({ updateMetadata: false });
  const normale = preparerPolice(await document.embedFont(StandardFonts.Helvetica));
  const grasse = preparerPolice(await document.embedFont(StandardFonts.HelveticaBold));
  document.setTitle('LISTE DE COMPTAGE');
  document.setCreationDate(DATE_EXPORT_DBS);
  document.setModificationDate(DATE_EXPORT_DBS);
  const filtres = [FILTRE_TRI_ENTREE, ...modele.entete.filtres.slice(1)];
  const dateGeneration = formaterDateGeneration(DATE_EXPORT_DBS);
  paginer(lignes).forEach((lignesPage, index) => {
    const page = document.addPage([PAGE.largeur, PAGE.hauteur]);
    page.pushOperators(setCharacterSpacing(ESPACEMENT_CARACTERES_DBS));
    dessinerPageListe(
      page,
      {
        numeroPage: index + 1,
        entete: modele.entete,
        dateGeneration,
        filtres,
        lignes: lignesPage,
        // Entrée réaliste : l'export DBS imprime « Listing n° », pas « Comptage n° ».
        texteListing: `Listing n° ${modele.entete.numeroListing}`.trim(),
      },
      { normale, grasse },
      JEU_MODELE_DBS,
    );
  });
  return document.save();
}

/** Liste complète du modèle (1 094 lignes, 28 pages), mélangée. */
export async function fabriquerListeMelangee(
  modele: ResultatLectureListe,
): Promise<ListeFabriquee> {
  const lignes = melanger(modele.lignes);
  return { lignes, octets: await imprimerListeEntree(modele, lignes) };
}

/** Petite liste mélangée de 2 pages (60 lignes, cas pièges compris). */
export async function fabriquerPetiteListeMelangee(
  modele: ResultatLectureListe,
): Promise<ListeFabriquee> {
  const lignes = melanger(echantillon(modele.lignes), GRAINE_MELANGE + 1);
  return { lignes, octets: await imprimerListeEntree(modele, lignes) };
}

/** 1er caractère des Références reprises (rare en tête des références réelles du modèle). */
const LETTRES_REPRISE = 'QWXYJKVZ';

/** Nombre de lignes d'une liste DBS de `nbPages` pages pleines (40 lignes par page). */
export const lignesPourPages = (nbPages: number): number => nbPages * TABLEAU.lignes.nombre;

/**
 * Grande liste NON TRIÉE (mesures de capacité, 100 pages et plus) : les lignes réelles du
 * modèle, reprises autant de fois que nécessaire puis mélangées. Chaque reprise après la
 * première remplace le 1er caractère de la Référence par une lettre propre à la reprise (même
 * longueur, donc même largeur imprimée à un caractère près) : pas de doublon exact.
 */
export async function fabriquerListeVolumineuse(
  modele: ResultatLectureListe,
  nbLignes: number,
): Promise<ListeFabriquee> {
  const source = modele.lignes;
  const lignes = melanger(
    Array.from({ length: nbLignes }, (_, i): LigneListe => {
      const ligne = source[i % source.length] as LigneListe;
      const reprise = Math.floor(i / source.length);
      if (reprise === 0) return ligne;
      const reference = `${LETTRES_REPRISE[(reprise - 1) % LETTRES_REPRISE.length]}${ligne.reference.slice(1)}`;
      return { ...ligne, reference };
    }),
  );
  return { lignes, octets: await imprimerListeEntree(modele, lignes) };
}
