/**
 * Lot L4 — robustesse du parcours dans le navigateur (complète parcours.spec.ts sans le
 * dupliquer) : écran « anomalies » (RG-15) sur un état synthétique, RG-16, deux dates,
 * redépôts successifs sans résidu, « Traiter un autre fichier », clavier jusqu'au
 * téléchargement, faux PDF (PNG renommé), fichier de plus de 10 Mo.
 * Les PDF synthétiques sont fabriqués côté Node (pdf-lib), puis déposés par l'input fichier.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { JEU_ECARTS } from '../../lib/generation/gabarit';
import { MESSAGES } from '../../lib/messages';
import {
  LIGNES_MAX_PAR_PAGE,
  OCTETS_PNG,
  article,
  etatSynthetique,
  pagesPour,
  pdfProtege,
  type PageSynth,
} from '../unit/robustesse-outils';
import { verifierFeuillesParZone } from './outils';

const dossierFixtures = fileURLToPath(new URL('../fixtures/', import.meta.url));
const dossierCaptures = fileURLToPath(new URL('../../../sorties/apercus/', import.meta.url));
const PROTOCOLES_LOCAUX = new Set(['blob:', 'data:', 'chrome:', 'chrome-extension:']);
const TAILLE_MAX = 10 * 1024 * 1024;

const input = (page: Page) => page.locator('input[type="file"]');
const alerte = (page: Page, texte: string) => page.getByRole('alert').filter({ hasText: texte });

async function deposerFixture(page: Page, nom: string): Promise<void> {
  await input(page).setInputFiles(join(dossierFixtures, nom));
}

async function deposerOctets(page: Page, nom: string, octets: Uint8Array): Promise<void> {
  await input(page).setInputFiles({
    name: nom,
    mimeType: 'application/pdf',
    buffer: Buffer.from(octets),
  });
}

async function deposerEtat(page: Page, nom: string, pages: readonly PageSynth[]): Promise<void> {
  await deposerOctets(page, nom, await etatSynthetique(pages));
}

async function capturer(page: Page, nom: string, largeur: number): Promise<void> {
  mkdirSync(dossierCaptures, { recursive: true });
  await page.screenshot({ path: join(dossierCaptures, `ui-${nom}-${largeur}.png`) });
}

/** État de 2 pages dont la 3e ligne de la page 2 a un PMP illisible (« 1O,60 »). */
function etatIllisible(): PageSynth[] {
  const lignes = Array.from({ length: LIGNES_MAX_PAR_PAGE + 5 }, (_, i) =>
    article(i + 1, i === LIGNES_MAX_PAR_PAGE + 2 ? { pmp: '1O,60' } : {}),
  );
  return pagesPour(lignes);
}

test.describe('robustesse du parcours', () => {
  const requetesInterdites: string[] = [];
  const erreursConsole: string[] = [];

  test.beforeEach(async ({ page, baseURL }) => {
    requetesInterdites.length = 0;
    erreursConsole.length = 0;
    const origine = new URL(baseURL ?? '').origin;
    page.on('request', (requete) => {
      const url = new URL(requete.url());
      if (PROTOCOLES_LOCAUX.has(url.protocol)) return;
      if (requete.method() !== 'GET' || url.origin !== origine || requete.postData() !== null) {
        requetesInterdites.push(`${requete.method()} ${requete.url()}`);
      }
    });
    page.on('console', (m) => {
      if (m.type() === 'error') erreursConsole.push(m.text());
    });
    page.on('pageerror', (e) => erreursConsole.push(e.message));
    await page.goto('/ecarts');
    // Hydratation : le bouton doit répondre avant tout dépôt.
    await expect(page.getByRole('button', { name: 'Choisir un fichier' })).toBeEnabled();
  });

  test.afterEach(() => {
    expect(
      requetesInterdites,
      'requêtes réseau interdites (le PDF ne quitte pas le poste)',
    ).toEqual([]);
    expect(erreursConsole, 'erreurs console').toEqual([]);
  });

  test('RG-15 : ligne illisible → écran « anomalies », génération bloquée', async ({
    page,
  }, info) => {
    await deposerEtat(page, 'etat-ligne-illisible.pdf', etatIllisible());

    const titre = page.getByRole('heading', { name: 'Liste non générée' });
    await expect(titre).toBeVisible();
    await expect(titre).toBeFocused();
    await expect(alerte(page, MESSAGES.lignesIllisibles)).toBeVisible();
    // Seule la ligne réellement illisible est comptée ; le contrôle global est énoncé à part.
    await expect(page.getByText(/^1 ligne en cause\./)).toBeVisible();
    const constats = page.getByRole('list', { name: 'Contrôles de l’état' });
    await expect(constats.getByRole('listitem')).toHaveText([
      '1 ligne du tableau n’a pas pu être lue.',
    ]);
    await expect(page.getByText('Fichier : etat-ligne-illisible.pdf')).toBeVisible();

    const tableau = page.getByRole('table', { name: 'Lignes qui n’ont pas pu être lues' });
    const enCause = tableau.locator('tbody tr').filter({ hasText: 'PMP illisible' });
    await expect(enCause).toHaveCount(1);
    await expect(enCause.locator('td').nth(0)).toHaveText('2');
    await expect(enCause.locator('td').nth(1)).toContainText('R00040');
    await expect(enCause.locator('td').nth(1)).toContainText('1O,60');
    // Tableau : uniquement des lignes du tableau, jamais de constat « (aucun texte) ».
    await expect(tableau.locator('tbody tr')).toHaveCount(1);
    await expect(tableau).not.toContainText('(aucun texte)');

    await expect(page.getByRole('button', { name: /Télécharger/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Imprimer' })).toHaveCount(0);
    await expect(page.getByTestId('recapitulatif')).toHaveCount(0);
    await capturer(page, 'anomalies', info.project.use.viewport?.width ?? 0);
  });

  test('RG-16 : état sans aucun article → « Aucun article en écart », pas de PDF', async ({
    page,
  }) => {
    await deposerEtat(page, 'etat-vide.pdf', [{ lignes: [], valeurEcarts: '0,00' }]);
    await expect(alerte(page, MESSAGES.aucunArticle)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Fichier refusé' })).toBeFocused();
    await expect(page.getByRole('button', { name: /Télécharger/ })).toHaveCount(0);
  });

  test('deux dates d’inventaire différentes → blocage', async ({ page }) => {
    await deposerEtat(page, 'etat-deux-dates.pdf', [
      { lignes: [article(1)] },
      {
        lignes: [article(2)],
        dateInventaire: 'Inventaire du 15/09/2026 à 08:00',
        valeurEcarts: '-21,20',
      },
    ]);
    await expect(page.getByRole('heading', { name: 'Liste non générée' })).toBeVisible();
    // Constat global sur l'état : énoncé à part, pas compté comme une ligne en cause.
    const constats = page.getByRole('list', { name: 'Contrôles de l’état' });
    await expect(constats.getByRole('listitem')).toHaveText([
      /^Plusieurs dates d'inventaire différentes dans le même état : Inventaire du 14\/09\/2026 à 07:38 \/ Inventaire du 15\/09\/2026 à 08:00 \(page 1\)\.$/,
    ]);
    await expect(page.getByText(/ligne.? en cause/)).toHaveCount(0);
    await expect(page.getByRole('table')).toHaveCount(0);
  });

  test('PDF de pages « Réajustement valeur stock » seulement → pasEtatEcarts', async ({ page }) => {
    await deposerEtat(page, 'reajustement.pdf', [
      {
        titre: 'Réajustement valeur stock - Edition définitive',
        edition: null,
        lignes: [article(1)],
      },
    ]);
    await expect(alerte(page, MESSAGES.pasEtatEcarts)).toBeVisible();
  });

  test('US-02 : PNG renommé en .pdf → « doit être un PDF »', async ({ page }) => {
    await deposerOctets(page, 'photo-inventaire.pdf', OCTETS_PNG);
    await expect(alerte(page, MESSAGES.pasUnPdf)).toBeVisible();
    await expect(page.getByText('Fichier : photo-inventaire.pdf')).toBeVisible();
  });

  test('§7 : fichier de plus de 10 Mo refusé', async ({ page }) => {
    const gros = new Uint8Array(TAILLE_MAX + 1);
    gros.set(new TextEncoder().encode('%PDF-1.7\n'));
    await deposerOctets(page, 'enorme.pdf', gros);
    await expect(alerte(page, MESSAGES.tropVolumineux)).toBeVisible();
  });

  test('redépôt après un succès : aucun résidu du premier fichier', async ({ page }) => {
    await deposerFixture(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '38 articles · 5 sans casier · 4 pages',
    );

    await page.getByRole('button', { name: 'Traiter un autre fichier' }).click();
    await deposerFixture(page, 'exemple2.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '240 articles · 3 sans casier · 12 pages',
      { timeout: 20_000 },
    );
    await expect(page.getByTestId('date-inventaire')).toHaveText('14/09/2026 à 07:38');
    await expect(page.getByTestId('site')).toHaveText('SECLIN');
    await expect(page.getByTestId('valeur-ecarts')).toHaveText('-4 128,53');
    await expect(page.getByText('exemple2.pdf', { exact: true })).toBeVisible();
    await expect(page.getByText('exemple3.pdf')).toHaveCount(0);

    const apercu = page.getByRole('region', { name: 'Aperçu de la liste de comptage' });
    // 240 articles + un repère « Page n · zone » (aria-hidden) au début de chacune des 12 feuilles
    // (une zone par feuille ; la Valeur des écarts suit la dernière ligne, en pied d'aperçu).
    await expect(apercu.locator('tbody tr:not([aria-hidden="true"])')).toHaveCount(240);
    await expect(apercu.locator('tbody tr[aria-hidden="true"]')).toHaveText([
      'Page 1 · Sans casier',
      'Page 2 · Zone A',
      'Page 3 · Zone C',
      'Page 4 · Zone C',
      'Page 5 · Zone D',
      'Page 6 · Zone V',
      'Page 7 · Zone V',
      'Page 8 · Zone W',
      'Page 9 · Zone X',
      'Page 10 · Zone Z',
      'Page 11 · Zone Z',
      'Page 12 · Zone Z',
    ]);
    // Références propres à exemple3, absentes d'exemple2.
    for (const reference of ['RD 082 080 0', '55560000', 'A0000525']) {
      await expect(apercu.locator('tbody tr').filter({ hasText: reference })).toHaveCount(0);
    }

    const attente = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Télécharger la liste de comptage' }).click();
    const telechargement = await attente;
    expect(telechargement.suggestedFilename()).toBe('liste_de_comptage_SECLIN.pdf');
    const octets = new Uint8Array(readFileSync(await telechargement.path()));
    expect((await PDFDocument.load(octets)).getPageCount()).toBe(12);
    await verifierFeuillesParZone(octets, JEU_ECARTS, [
      'Sans casier:3',
      'Zone A:11',
      'Zone C:40',
      'Zone C:1',
      'Zone D:22',
      'Zone V:40',
      'Zone V:6',
      'Zone W:1',
      'Zone X:1',
      'Zone Z:40',
      'Zone Z:40',
      'Zone Z:35',
    ]);
  });

  test('redépôt après des anomalies puis une erreur : l’écran repart propre', async ({ page }) => {
    await deposerEtat(page, 'etat-ligne-illisible.pdf', etatIllisible());
    await expect(page.getByRole('heading', { name: 'Liste non générée' })).toBeVisible();
    await page.getByRole('button', { name: 'Choisir un autre fichier' }).click();
    await expect(page.getByRole('table', { name: /pas pu être lues/ })).toHaveCount(0);

    await deposerOctets(page, 'photo.pdf', OCTETS_PNG);
    await expect(alerte(page, MESSAGES.pasUnPdf)).toBeVisible();
    await page.getByRole('button', { name: 'Choisir un autre fichier' }).click();

    await deposerFixture(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '38 articles · 5 sans casier · 4 pages',
    );
    await expect(page.getByRole('heading', { name: 'Liste non générée' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Fichier refusé' })).toHaveCount(0);
    await expect(alerte(page, MESSAGES.pasUnPdf)).toHaveCount(0);
  });

  test('« Traiter un autre fichier » : retour à l’accueil, focus, même fichier redéposable', async ({
    page,
  }) => {
    await deposerFixture(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toBeVisible();

    await page.getByRole('button', { name: 'Traiter un autre fichier' }).click();
    await expect(page.getByRole('button', { name: 'Choisir un fichier' })).toBeFocused();
    await expect(page.getByTestId('zone-depot')).toBeVisible();
    await expect(page.getByTestId('recapitulatif')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Aperçu de la liste de comptage' })).toHaveCount(
      0,
    );
    await expect(page.getByRole('button', { name: /Télécharger/ })).toHaveCount(0);
    await expect(input(page)).toHaveValue('');

    // Le même fichier, redéposé, est retraité (l'input a bien été vidé).
    await deposerFixture(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '38 articles · 5 sans casier · 4 pages',
    );
  });

  test('accessibilité : du résultat au téléchargement uniquement au clavier', async ({ page }) => {
    await deposerFixture(page, 'exemple3.pdf');
    const titre = page.getByRole('heading', { name: 'Liste de comptage prête' });
    await expect(titre).toBeFocused();
    await expect(page.getByRole('status')).toContainText('Liste prête : 38 articles');

    const bouton = page.getByRole('button', { name: 'Télécharger la liste de comptage' });
    let tabulations = 0;
    while (!(await bouton.evaluate((el) => el === document.activeElement)) && tabulations < 15) {
      await page.keyboard.press('Tab');
      tabulations++;
    }
    await expect(bouton).toBeFocused();
    expect(tabulations).toBeLessThanOrEqual(3);

    const attente = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    const telechargement = await attente;
    expect(telechargement.suggestedFilename()).toBe('liste_de_comptage_CAMPING_CAR_DE_L_ODON.pdf');

    // Tab suivant : Imprimer, puis Traiter un autre fichier (Espace) → accueil.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Imprimer' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Traiter un autre fichier' })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: 'Choisir un fichier' })).toBeFocused();
  });
  test('§7 performance navigateur : exemple1 (23 pages) jusqu’au récapitulatif en < 10 s', async ({
    page,
  }, info) => {
    const debut = Date.now();
    await deposerFixture(page, 'exemple1.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '646 articles · 202 sans casier · 24 pages',
      { timeout: 10_000 },
    );
    const lecture = Date.now() - debut;
    const attente = page.waitForEvent('download');
    const debutGeneration = Date.now();
    await page.getByRole('button', { name: 'Télécharger la liste de comptage' }).click();
    await attente;
    const generation = Date.now() - debutGeneration;
    process.stdout.write(
      `[perf] navigateur ${info.project.name} exemple1 : lecture ${lecture} ms, génération ${generation} ms\n`,
    );
    expect(lecture + generation).toBeLessThan(10_000);
  });
  test('US-02 : PDF réellement chiffré → « protégé par mot de passe »', async ({ page }) => {
    await deposerOctets(page, 'protege.pdf', pdfProtege());
    await expect(alerte(page, MESSAGES.protege)).toBeVisible();
  });

  test('§7 confidentialité : ni cookie ni stockage local après un traitement complet', async ({
    page,
    context,
  }) => {
    await deposerFixture(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toBeVisible();
    const attente = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Télécharger la liste de comptage' }).click();
    await attente;
    expect(await context.cookies()).toEqual([]);
    const stockage = await page.evaluate(async () => ({
      cookie: document.cookie,
      local: window.localStorage.length,
      session: window.sessionStorage.length,
      bases: (await indexedDB.databases()).length,
    }));
    expect(stockage).toEqual({ cookie: '', local: 0, session: 0, bases: 0 });
  });
  test('§6 : messages « scanné » et « vide ou corrompu » affichés dans le navigateur', async ({
    page,
  }) => {
    const scanne = await PDFDocument.create();
    scanne.addPage([842, 595]).drawRectangle({ x: 50, y: 50, width: 300, height: 200 });
    await deposerOctets(page, 'scanne.pdf', await scanne.save());
    await expect(alerte(page, MESSAGES.pdfScanne)).toBeVisible();

    const choisirAutre = page.getByRole('button', { name: 'Choisir un autre fichier' });
    await choisirAutre.click();
    const complet = await etatSynthetique(pagesPour([article(1)]));
    await deposerOctets(page, 'tronque.pdf', complet.subarray(0, 200));
    await expect(alerte(page, MESSAGES.videOuCorrompu)).toBeVisible();

    await choisirAutre.click();
    await deposerOctets(page, 'vide.pdf', new Uint8Array());
    await expect(alerte(page, MESSAGES.videOuCorrompu)).toBeVisible();
  });
  test('Imprimer avec fenêtres bloquées → message « fenetreBloquee », Télécharger reste possible', async ({
    page,
  }) => {
    // Onglet d'impression : Firefox / Safari seulement (Chromium imprime dans un cadre caché,
    // lib/app/impression.ts) ; on retire donc userAgentData pour simuler ces navigateurs.
    await page.evaluate(() => {
      delete (Navigator.prototype as { userAgentData?: unknown }).userAgentData;
      window.open = () => null;
    });
    await deposerFixture(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toBeVisible();
    await page.getByRole('button', { name: 'Imprimer' }).click();
    await expect(alerte(page, MESSAGES.fenetreBloquee)).toBeVisible();
    const attente = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Télécharger la liste de comptage' }).click();
    await attente;
    await expect(alerte(page, MESSAGES.fenetreBloquee)).toHaveCount(0);
  });

  test('polices introuvables → « generationImpossible », aucun téléchargement', async ({
    page,
  }) => {
    await page.route('**/fonts/**', (route) => route.fulfill({ status: 404, body: '' }));
    await deposerFixture(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toBeVisible();
    let telecharge = false;
    page.on('download', () => {
      telecharge = true;
    });
    await page.getByRole('button', { name: 'Télécharger la liste de comptage' }).click();
    await expect(alerte(page, MESSAGES.generationImpossible)).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Télécharger la liste de comptage' }),
    ).toBeEnabled();
    expect(telecharge).toBe(false);
    // Erreurs attendues ici (404 des polices, journalisation de la cause) : seules celles-là.
    expect(erreursConsole.length).toBeGreaterThan(0);
    expect(erreursConsole.every((e) => /404|fonts|HTTP|Failed to load/i.test(e))).toBe(true);
    erreursConsole.length = 0;
  });
});
