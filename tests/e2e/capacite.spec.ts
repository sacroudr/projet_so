/**
 * Capacité dans le navigateur (question de la cliente, 29/11/2026) : un document de 100 pages
 * pour chacun des deux outils, du dépôt au téléchargement, sur l'application buildée.
 * Entrées fabriquées côté Node : état « Ecarts d'inventaire » synthétique varié (3 700 articles)
 * et liste de comptage non triée faite des lignes réelles du modèle DBS (4 000 lignes).
 * Les temps sont imprimés (« [perf] … ») pour être consignés.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { chargerPdf } from '../../lib/extraction/chargerPdf';
import { lireListeComptage } from '../../lib/extraction/lireListeComptage';
import { chargeurNode } from '../../lib/extraction/pdfjsNode';
import { fabriquerListeVolumineuse, lignesPourPages } from '../unit/outils/fabriqueListe';
import { etatVolumineux } from '../unit/robustesse-outils';
import { fixture, surveiller, type Surveillance } from './outils';

const PAGES = 100;
/** Seuil du parcours complet (lecture jusqu'au récapitulatif + génération du PDF). */
const SEUIL_MS = 15_000;
/** Au-delà, l'affichage de l'aperçu serait perçu comme un blocage de la page. */
const SEUIL_IMAGE_MS = 1_000;

interface Mesure {
  lecture: number;
  generation: number;
  imageMax: number;
}

/** Durée de la plus longue image (requestAnimationFrame) à partir de maintenant. */
async function surveillerImages(page: Page): Promise<void> {
  await page.evaluate(() => {
    const fenetre = window as unknown as { imageMax: number };
    fenetre.imageMax = 0;
    let precedente = performance.now();
    const boucle = () => {
      const maintenant = performance.now();
      fenetre.imageMax = Math.max(fenetre.imageMax, maintenant - precedente);
      precedente = maintenant;
      requestAnimationFrame(boucle);
    };
    requestAnimationFrame(boucle);
  });
}

/** Dépôt → récapitulatif attendu → téléchargement ; renvoie les temps et le PDF téléchargé. */
async function parcourir(
  page: Page,
  nom: string,
  octets: Uint8Array,
  recapitulatif: string,
  libelleTelecharger: string,
): Promise<{ mesure: Mesure; pdf: Uint8Array; nomFichier: string }> {
  await surveillerImages(page);
  const debut = Date.now();
  await page.locator('input[type="file"]').setInputFiles({
    name: nom,
    mimeType: 'application/pdf',
    buffer: Buffer.from(octets),
  });
  await expect(page.getByTestId('recapitulatif')).toHaveText(recapitulatif, {
    timeout: SEUIL_MS,
  });
  const lecture = Date.now() - debut;
  const imageMax = await page.evaluate(() => (window as unknown as { imageMax: number }).imageMax);

  const debutGeneration = Date.now();
  const [telechargement] = await Promise.all([
    page.waitForEvent('download', { timeout: SEUIL_MS }),
    page.getByRole('button', { name: libelleTelecharger }).click(),
  ]);
  const generation = Date.now() - debutGeneration;
  const chemin = await telechargement.path();
  return {
    mesure: { lecture, generation, imageMax },
    pdf: new Uint8Array(readFileSync(chemin)),
    nomFichier: telechargement.suggestedFilename(),
  };
}

function journal(projet: string, outil: string, m: Mesure, pdf: Uint8Array): void {
  process.stdout.write(
    `[perf] navigateur ${projet} ${outil} ${PAGES} p. : récapitulatif ${m.lecture} ms, ` +
      `génération ${m.generation} ms, plus longue image ${m.imageMax.toFixed(0)} ms, ` +
      `PDF ${(pdf.length / 1024 / 1024).toFixed(2)} Mo\n`,
  );
}

/** Lignes d'articles de l'aperçu (hors repères « Page n »). */
const lignesApercu = (page: Page, nom: string) =>
  page.getByRole('region', { name: nom }).locator('tbody tr:not([aria-hidden])');

test.describe(`capacité : ${PAGES} pages`, () => {
  let surveillance: Surveillance;

  test.beforeEach(({ page, baseURL }) => {
    surveillance = surveiller(page, new URL(baseURL ?? '').origin);
  });

  test.afterEach(() => {
    expect(surveillance.requetesInterdites, 'requêtes réseau interdites').toEqual([]);
    expect(surveillance.erreursConsole, 'erreurs console').toEqual([]);
  });

  test(`état « Ecarts d’inventaire » de ${PAGES} pages → liste de comptage`, async ({
    page,
  }, info) => {
    test.setTimeout(90_000);
    const { octets, nbArticles, nbSansCasier } = await etatVolumineux(PAGES);
    // Une zone par feuille, 40 lignes au plus (03/12/2026) : 102 feuilles (93 sans les zones),
    // même valeur que le test de capacité Node (robustesse-performance.test.ts).
    const nbPagesSortie = 102;
    await page.goto('/');

    const { mesure, pdf, nomFichier } = await parcourir(
      page,
      `etat_${PAGES}p.pdf`,
      octets,
      `${nbArticles} articles · ${nbSansCasier} sans casier · ${nbPagesSortie} pages`,
      'Télécharger la liste de comptage',
    );
    journal(info.project.name, 'état', mesure, pdf);

    await expect(lignesApercu(page, 'Aperçu de la liste de comptage')).toHaveCount(nbArticles);
    expect(nomFichier).toMatch(/^liste_de_comptage_.+\.pdf$/);
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(nbPagesSortie);
    expect(mesure.lecture + mesure.generation).toBeLessThan(SEUIL_MS);
    expect(mesure.imageMax).toBeLessThan(SEUIL_IMAGE_MS);
  });

  test(`liste de comptage non triée de ${PAGES} pages → liste triée`, async ({ page }, info) => {
    test.setTimeout(90_000);
    const modele = lireListeComptage(
      await chargerPdf(new Uint8Array(readFileSync(fixture('modele.pdf'))), {
        chargeur: chargeurNode,
      }),
    );
    const nbLignes = lignesPourPages(PAGES);
    const { lignes, octets } = await fabriquerListeVolumineuse(modele, nbLignes);
    const nbSansCasier = lignes.filter((l) => l.casier.trim() === '').length;
    // Une zone par feuille : 105 feuilles pour 4 000 lignes (100 sans les zones).
    const nbPagesSortie = 105;
    await page.goto('/tri-liste');

    const { mesure, pdf, nomFichier } = await parcourir(
      page,
      `liste_${PAGES}p.pdf`,
      octets,
      `${nbLignes} articles · ${nbSansCasier} sans casier · ${nbPagesSortie} pages`,
      'Télécharger la liste triée',
    );
    journal(info.project.name, 'liste', mesure, pdf);

    await expect(lignesApercu(page, 'Aperçu de la liste triée')).toHaveCount(nbLignes);
    expect(nomFichier).toMatch(/^liste_de_comptage_triee_.+\.pdf$/);
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(nbPagesSortie);
    expect(mesure.lecture + mesure.generation).toBeLessThan(SEUIL_MS);
    expect(mesure.imageMax).toBeLessThan(SEUIL_IMAGE_MS);
  });
});
