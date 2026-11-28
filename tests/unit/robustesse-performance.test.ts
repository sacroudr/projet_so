/**
 * Lot L4 — exigence non fonctionnelle « Performance » (requirements.md §7) :
 * < 3 s pour 1 page, < 10 s pour ~25 pages d'écarts. Mesure en Node (pdf.js legacy, fake
 * worker) de la chaîne complète : lecture pdf.js → lireEcarts → contrôles + tri → PDF pdf-lib.
 * Les temps sont imprimés sur la sortie standard (« [perf] … ») pour être consignés.
 * Remarque : Vitest exécute les fichiers en parallèle ; la mesure inclut donc la charge des
 * autres tests (majorant pessimiste).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { analyserLecture, traiterFichiers } from '@/lib/app/traiterFichier';
import { chargerPdf } from '@/lib/extraction/chargerPdf';
import { lireEcarts } from '@/lib/extraction/lireEcarts';
import { chargeurNode } from '@/lib/extraction/pdfjsNode';
import { construireListeComptage, type PolicesListe } from '@/lib/generation/genererListeComptage';
import { lireFixture } from './outils/fixtures';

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
    expect(m.pagesSortie).toBe(17);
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
