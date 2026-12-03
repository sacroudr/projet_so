/**
 * Lot L4 — exigence non fonctionnelle « Performance » (requirements.md §7) :
 * < 3 s pour 1 page, < 10 s pour ~25 pages d'écarts. Mesure en Node (pdf.js legacy, fake
 * worker) de la chaîne complète : lecture pdf.js → lireEcarts → contrôles + tri → PDF pdf-lib.
 * Les temps sont imprimés sur la sortie standard (« [perf] … ») pour être consignés.
 * Remarque : Vitest exécute les fichiers en parallèle ; la mesure inclut donc la charge des
 * autres tests (majorant pessimiste).
 *
 * Capacité (question de la cliente, 29/11/2026) : un document de 100 pages, pour chacun des deux
 * outils, est lu, contrôlé et généré en moins de 15 s, sans refus par les garde-fous
 * (PAGES_MAX, ELEMENTS_TEXTE_MAX_TOTAL, DELAI_MAX_MS), avec le bon nombre de pages et
 * d'articles en sortie. Entrées fabriquées : état synthétique varié (robustesse-outils.ts) et
 * liste de comptage non triée faite des lignes réelles du modèle (outils/fabriqueListe.ts).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyserLecture, traiterFichiers } from '@/lib/app/traiterFichier';
import { analyserListe } from '@/lib/app/traiterListe';
import type { ResultatLectureListe } from '@/lib/domain/types';
import {
  chargerPdf,
  DELAI_MAX_MS,
  ELEMENTS_TEXTE_MAX_TOTAL,
  PAGES_MAX,
  TAILLE_MAX_OCTETS,
} from '@/lib/extraction/chargerPdf';
import type { PageTexte } from '@/lib/extraction/elementsTexte';
import { lireEcarts } from '@/lib/extraction/lireEcarts';
import { lireListeComptage } from '@/lib/extraction/lireListeComptage';
import { chargeurNode } from '@/lib/extraction/pdfjsNode';
import { construireListeComptage, type PolicesListe } from '@/lib/generation/genererListeComptage';
import { construireListeTriee } from '@/lib/generation/genererListeTriee';
import { fabriquerListeVolumineuse, lignesPourPages } from './outils/fabriqueListe';
import { chargerFixture, lireFixture } from './outils/fixtures';
import { etatVolumineux } from './robustesse-outils';

const racine = fileURLToPath(new URL('../../', import.meta.url));
const polices: PolicesListe = {
  regular: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Regular.ttf'))),
  bold: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Bold.ttf'))),
};

interface Mesure {
  lecture: number;
  analyse: number;
  generation: number;
  total: number;
  pagesEntree: number;
  pagesSortie: number;
}

async function mesurer(nom: string): Promise<Mesure> {
  const donnees = lireFixture(nom);
  const t0 = performance.now();
  const pages = await chargerPdf(donnees, { chargeur: chargeurNode });
  const t1 = performance.now();
  const lecture = lireEcarts(pages);
  const resultat = analyserLecture(lecture);
  const t2 = performance.now();
  if (resultat.statut !== 'succes') throw new Error(`${nom} : ${resultat.statut}`);
  const liste = await construireListeComptage(lecture, {
    dateGeneration: new Date(2026, 10, 26, 14, 30),
    polices,
  });
  const t3 = performance.now();
  const mesure = {
    lecture: t1 - t0,
    analyse: t2 - t1,
    generation: t3 - t2,
    total: t3 - t0,
    pagesEntree: pages.length,
    pagesSortie: (await PDFDocument.load(liste.octets)).getPageCount(),
  };
  process.stdout.write(
    `[perf] ${nom} (${mesure.pagesEntree} p. → ${mesure.pagesSortie} p.) : lecture ${mesure.lecture.toFixed(0)} ms, ` +
      `analyse ${mesure.analyse.toFixed(0)} ms, génération ${mesure.generation.toFixed(0)} ms, ` +
      `total ${mesure.total.toFixed(0)} ms\n`,
  );
  return mesure;
}

describe('§7 Performance (Node)', () => {
  it('exemple3 (1 page) : lu et généré en moins de 3 s', async () => {
    const m = await mesurer('exemple3.pdf');
    expect(m.pagesEntree).toBe(1);
    expect(m.total).toBeLessThan(3_000);
  }, 15_000);

  it('exemple1 (23 pages, 646 articles) : lu et généré en moins de 10 s', async () => {
    const m = await mesurer('exemple1.pdf');
    expect(m.pagesEntree).toBe(23);
    expect(m.pagesSortie).toBe(24); // une zone par feuille (03/12/2026) ; 17 avant
    expect(m.total).toBeLessThan(10_000);
  }, 30_000);

  it('traiterFichiers(exemple1) jusqu’au récapitulatif en moins de 10 s, progression page à page', async () => {
    const donnees = lireFixture('exemple1.pdf');
    const progression: number[] = [];
    const t0 = performance.now();
    const r = await traiterFichiers(
      [
        {
          name: 'exemple1.pdf',
          size: donnees.length,
          arrayBuffer: async () => donnees.slice().buffer,
        },
      ],
      { chargeur: chargeurNode, surProgression: (lue) => progression.push(lue) },
    );
    const duree = performance.now() - t0;
    process.stdout.write(`[perf] traiterFichiers(exemple1) : ${duree.toFixed(0)} ms\n`);
    expect(r.statut).toBe('succes');
    expect(progression).toEqual(Array.from({ length: 23 }, (_, i) => i + 1));
    expect(duree).toBeLessThan(10_000);
  }, 30_000);
});

/** Document de la question de la cliente. */
const PAGES_CAPACITE = 100;
/** Seuil de la chaîne complète (lecture + contrôles + génération) pour 100 pages, en Node. */
const SEUIL_CAPACITE_MS = 15_000;
const DATE_GENERATION = new Date(2026, 10, 29, 10, 0);

/** Références imprimées dans un PDF généré, retrouvées une à une (multiensemble). */
function referencesRetrouvees(pages: readonly PageTexte[], references: readonly string[]): number {
  const restantes = new Map<string, number>();
  for (const element of pages.flatMap((p) => p.elements)) {
    const texte = element.texte.trim();
    restantes.set(texte, (restantes.get(texte) ?? 0) + 1);
  }
  let retrouvees = 0;
  for (const reference of references) {
    const n = restantes.get(reference) ?? 0;
    if (n > 0) {
      retrouvees++;
      restantes.set(reference, n - 1);
    }
  }
  return retrouvees;
}

function journal(nom: string, octets: number, temps: Record<string, number>): void {
  const detail = Object.entries(temps)
    .map(([etape, ms]) => `${etape} ${ms.toFixed(0)} ms`)
    .join(', ');
  process.stdout.write(`[perf] ${nom} (${(octets / 1024 / 1024).toFixed(2)} Mo) : ${detail}\n`);
}

describe(`Capacité : document de ${PAGES_CAPACITE} pages (Node)`, () => {
  let modele: ResultatLectureListe;

  beforeAll(async () => {
    modele = lireListeComptage(await chargerFixture('modele.pdf'));
  }, 30_000);

  it('les garde-fous laissent passer 100 pages avec une marge d’au moins 2', () => {
    expect(PAGES_MAX).toBeGreaterThanOrEqual(2 * PAGES_CAPACITE);
    // ~1 000 morceaux de texte par page sur les états DBS réels (exemples 1 à 3).
    expect(ELEMENTS_TEXTE_MAX_TOTAL).toBeGreaterThanOrEqual(2 * PAGES_CAPACITE * 1_000);
    expect(DELAI_MAX_MS).toBeGreaterThanOrEqual(4 * SEUIL_CAPACITE_MS);
  });

  it(`état « Ecarts d’inventaire » de ${PAGES_CAPACITE} pages (3 700 articles) : liste générée en moins de 15 s`, async () => {
    const { octets, nbArticles } = await etatVolumineux(PAGES_CAPACITE);
    expect(octets.length).toBeLessThan(TAILLE_MAX_OCTETS / 4);

    const t0 = performance.now();
    const pages = await chargerPdf(octets, { chargeur: chargeurNode });
    const t1 = performance.now();
    const lecture = lireEcarts(pages);
    const resultat = analyserLecture(lecture);
    const t2 = performance.now();
    expect(resultat.statut).toBe('succes');
    const liste = await construireListeComptage(lecture, {
      dateGeneration: DATE_GENERATION,
      polices,
    });
    const t3 = performance.now();
    journal(`état ${PAGES_CAPACITE} p.`, octets.length, {
      lecture: t1 - t0,
      contrôles: t2 - t1,
      génération: t3 - t2,
      total: t3 - t0,
    });

    expect(pages).toHaveLength(PAGES_CAPACITE);
    expect(lecture.lignes).toHaveLength(nbArticles);
    expect(liste.nbArticles).toBe(nbArticles);
    // Une zone par feuille, 40 lignes au plus : 102 pages (93 sans le découpage par zone).
    // Le récapitulatif écran annonce le même nombre que le PDF.
    expect(liste.nbPages).toBe(102);
    if (resultat.statut === 'succes') expect(resultat.recapitulatif.nbPages).toBe(liste.nbPages);
    expect((await PDFDocument.load(liste.octets)).getPageCount()).toBe(liste.nbPages);
    const sortie = await chargerPdf(liste.octets, { chargeur: chargeurNode });
    expect(
      referencesRetrouvees(
        sortie,
        lecture.lignes.map((l) => l.reference),
      ),
    ).toBe(nbArticles);
    expect(t3 - t0).toBeLessThan(SEUIL_CAPACITE_MS);
  }, 120_000);

  it(`liste de comptage non triée de ${PAGES_CAPACITE} pages (4 000 lignes) : liste triée en moins de 15 s`, async () => {
    const nbLignes = lignesPourPages(PAGES_CAPACITE);
    const { octets } = await fabriquerListeVolumineuse(modele, nbLignes);
    expect(octets.length).toBeLessThan(TAILLE_MAX_OCTETS / 4);

    const t0 = performance.now();
    const pages = await chargerPdf(octets, { chargeur: chargeurNode });
    const t1 = performance.now();
    const lecture = lireListeComptage(pages);
    const resultat = analyserListe(lecture);
    const t2 = performance.now();
    expect(resultat.statut).toBe('succes');
    if (resultat.statut !== 'succes') return;
    expect(resultat.avertissements).toEqual([]);
    const liste = await construireListeTriee(lecture, {
      dateGeneration: DATE_GENERATION,
      polices,
    });
    const t3 = performance.now();
    journal(`liste ${PAGES_CAPACITE} p.`, octets.length, {
      lecture: t1 - t0,
      contrôles: t2 - t1,
      génération: t3 - t2,
      total: t3 - t0,
    });

    expect(pages).toHaveLength(PAGES_CAPACITE);
    expect(lecture.lignes).toHaveLength(nbLignes);
    expect(liste.nbArticles).toBe(nbLignes);
    // Une zone par feuille : 105 pages pour les 4 000 lignes (100 sans le découpage par zone).
    expect(liste.nbPages).toBe(105);
    expect(resultat.recapitulatif.nbPages).toBe(liste.nbPages);
    expect((await PDFDocument.load(liste.octets)).getPageCount()).toBe(liste.nbPages);
    const sortie = await chargerPdf(liste.octets, { chargeur: chargeurNode });
    expect(
      referencesRetrouvees(
        sortie,
        lecture.lignes.map((l) => l.reference),
      ),
    ).toBe(nbLignes);
    expect(t3 - t0).toBeLessThan(SEUIL_CAPACITE_MS);
  }, 120_000);
});
