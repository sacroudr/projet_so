import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  expect,
  test,
  type ConsoleMessage,
  type FileChooser,
  type Page,
  type Request,
} from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { MESSAGES } from '../../lib/messages';

const dossierFixtures = fileURLToPath(new URL('../fixtures/', import.meta.url));
/** Captures d'écran relues à la main (hors du projet, à côté des aperçus PDF). */
const dossierCaptures = fileURLToPath(new URL('../../../sorties/apercus/', import.meta.url));

const fixture = (nom: string): string => join(dossierFixtures, nom);

const PROTOCOLES_LOCAUX = new Set(['blob:', 'data:', 'chrome:', 'chrome-extension:']);

interface Surveillance {
  requetesInterdites: string[];
  erreursConsole: string[];
}

/**
 * Surveille la page : seules des requêtes GET vers le site lui-même sont permises (le PDF ne
 * doit jamais quitter le navigateur), et aucune erreur console (CSP comprise) n'est tolérée.
 */
function surveiller(page: Page, origine: string): Surveillance {
  const surveillance: Surveillance = { requetesInterdites: [], erreursConsole: [] };
  const verifierRequete = (requete: Request) => {
    const url = new URL(requete.url());
    // blob:/data: : contenu local ; chrome:// et chrome-extension:// : visionneuse PDF intégrée.
    if (PROTOCOLES_LOCAUX.has(url.protocol)) return;
    if (requete.method() !== 'GET' || url.origin !== origine || requete.postData() !== null) {
      surveillance.requetesInterdites.push(`${requete.method()} ${requete.url()}`);
    }
  };
  const verifierConsole = (message: ConsoleMessage) => {
    if (message.type() === 'error') surveillance.erreursConsole.push(message.text());
  };
  page.on('request', verifierRequete);
  page.on('console', verifierConsole);
  page.on('pageerror', (erreur) => surveillance.erreursConsole.push(erreur.message));
  page.on('popup', (onglet) => {
    onglet.on('request', verifierRequete);
    onglet.on('console', verifierConsole);
  });
  return surveillance;
}

async function deposerParBouton(page: Page, ...noms: string[]): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles(noms.map(fixture));
}

/** Vrai glisser-déposer (événement drop) avec un ou plusieurs fichiers. */
async function deposerParGlisser(page: Page, ...noms: string[]): Promise<void> {
  const fichiers = noms.map((nom) => ({
    nom,
    base64: readFileSync(fixture(nom)).toString('base64'),
  }));
  const transfert = await page.evaluateHandle((liste) => {
    const dt = new DataTransfer();
    for (const { nom, base64 } of liste) {
      const octets = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      dt.items.add(new File([octets], nom, { type: 'application/pdf' }));
    }
    return dt;
  }, fichiers);
  const zone = page.getByTestId('zone-depot');
  await zone.dispatchEvent('dragenter', { dataTransfer: transfert });
  await zone.dispatchEvent('dragover', { dataTransfer: transfert });
  await zone.dispatchEvent('drop', { dataTransfer: transfert });
}

async function capturer(page: Page, nom: string, largeur: number): Promise<void> {
  mkdirSync(dossierCaptures, { recursive: true });
  await page.screenshot({ path: join(dossierCaptures, `ui-${nom}-${largeur}.png`) });
}

async function recommencer(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: /Traiter un autre fichier|Choisir un autre fichier/ })
    .click();
  await expect(page.getByRole('button', { name: 'Choisir un fichier' })).toBeFocused();
}

test.describe('parcours complet', () => {
  let surveillance: Surveillance;

  test.beforeEach(async ({ page, baseURL }) => {
    surveillance = surveiller(page, new URL(baseURL ?? '').origin);
    const reponse = await page.goto('/');
    expect(reponse?.headers()['x-robots-tag']).toContain('noindex');
    expect(reponse?.headers()['content-security-policy']).toContain("object-src 'none'");
  });

  test.afterEach(() => {
    expect(surveillance.requetesInterdites, 'requêtes réseau interdites').toEqual([]);
    expect(surveillance.erreursConsole, 'erreurs console').toEqual([]);
  });

  test('accueil en français, dépôt accessible au clavier', async ({ page }, info) => {
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.getByRole('heading', { level: 1, name: 'Liste de comptage' })).toBeVisible();
    await expect(
      page.getByText('Votre fichier est traité sur votre ordinateur, il n’est envoyé nulle part.'),
    ).toBeVisible();
    await expect(page.locator('input[type="file"]')).toHaveAttribute('accept', 'application/pdf');

    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Choisir un fichier' })).toBeFocused();
    // Réessai : avant l'hydratation de React, Entrée n'ouvre pas encore le sélecteur.
    let selecteur: FileChooser | undefined;
    await expect(async () => {
      const attente = page.waitForEvent('filechooser', { timeout: 1_000 });
      await page.keyboard.press('Enter');
      selecteur = await attente;
    }).toPass({ timeout: 10_000 });
    await selecteur?.setFiles(fixture('exemple3.pdf'));
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '38 articles · 5 sans casier · 1 page',
    );
    await recommencer(page);
    await capturer(page, 'accueil', info.project.use.viewport?.width ?? 0);
  });

  test('exemple3 puis exemple1 : récapitulatif, aperçu et téléchargement', async ({
    page,
  }, info) => {
    // exemple3 par glisser-déposer.
    await deposerParGlisser(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '38 articles · 5 sans casier · 1 page',
    );
    await expect(page.getByTestId('date-inventaire')).toHaveText('14/09/2026 à 07:32');
    await expect(page.getByTestId('site')).toHaveText("CAMPING CAR DE L'ODON");
    await expect(page.getByTestId('valeur-ecarts')).toHaveText('42,32');
    const apercu = page.getByRole('region', { name: 'Aperçu de la liste de comptage' });
    await expect(apercu.getByRole('columnheader', { name: 'Qté compt' })).toBeVisible();
    await expect(apercu.getByTestId('apercu-valeur-ecarts')).toHaveText(
      /Valeur des écarts\s*42,32/,
    );
    // En-tête + 38 lignes, la 6e en A02A00 (5 sans casier en tête).
    await expect(apercu.locator('tbody tr')).toHaveCount(38);
    await expect(apercu.locator('tbody tr').nth(0)).toContainText('55560000');
    await expect(apercu.locator('tbody tr').nth(5)).toContainText('A02A00');
    const ligne330058 = apercu.locator('tbody tr').filter({ hasText: '330058' });
    await expect(ligne330058).toContainText('10,60');
    await expect(ligne330058.locator('td').nth(6)).toHaveText('3,00');
    await expect(
      apercu.locator('tbody tr').filter({ hasText: 'A0007796' }).locator('td').nth(6),
    ).toHaveText('14,00');

    const telechargement3 = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Télécharger la liste de comptage' }).click();
    const fichier3 = await telechargement3;
    expect(fichier3.suggestedFilename()).toBe('liste_de_comptage_CAMPING_CAR_DE_L_ODON.pdf');
    expect(
      readFileSync(await fichier3.path())
        .subarray(0, 5)
        .toString('latin1'),
    ).toBe('%PDF-');

    // exemple1 (23 pages, 17 pages en sortie) par le bouton.
    await recommencer(page);
    await deposerParBouton(page, 'exemple1.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '646 articles · 202 sans casier · 17 pages',
      {
        timeout: 20_000,
      },
    );
    await expect(page.getByTestId('site')).toHaveText('AMIENS - DURY');
    await expect(page.getByTestId('valeur-ecarts')).toHaveText('-37 087,00');
    await expect(page.getByText(/taille réelle/)).toBeVisible();

    // En-tête collant : visible après défilement interne de l'aperçu.
    const apercu1 = page.getByRole('region', { name: 'Aperçu de la liste de comptage' });
    await apercu1.evaluate((el) => el.scrollTo(0, 4000));
    await expect(apercu1.getByRole('columnheader', { name: 'Référence' })).toBeInViewport();
    await apercu1.evaluate((el) => el.scrollTo(0, 0));
    await capturer(page, 'succes-exemple1', info.project.use.viewport?.width ?? 0);

    const telechargement1 = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Télécharger la liste de comptage' }).click();
    const fichier1 = await telechargement1;
    expect(fichier1.suggestedFilename()).toBe('liste_de_comptage_AMIENS_DURY.pdf');
    const octets1 = readFileSync(await fichier1.path());
    expect(octets1.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const document1 = await PDFDocument.load(octets1, { updateMetadata: false });
    expect(document1.getPageCount()).toBe(17);
    expect(document1.getTitle()).toBe('liste_de_comptage_AMIENS_DURY');
  });

  test('Imprimer ouvre le PDF dans un nouvel onglet (URL blob)', async ({ page, context }) => {
    await deposerParBouton(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toBeVisible();
    const nouvelOnglet = context.waitForEvent('page');
    await page.getByRole('button', { name: 'Imprimer' }).click();
    const onglet = await nouvelOnglet;
    await expect
      .poll(() => onglet.url(), { timeout: 10_000 })
      .toMatch(/^blob:http:\/\/localhost:\d+\//);
    // Visionneuse PDF de Chromium chargée (pas bloquée par la CSP héritée par l'URL blob).
    await expect
      .poll(() => onglet.frames().some((cadre) => cadre.url().startsWith('chrome-extension://')))
      .toBe(true);
    // Nom de l'onglet : non vérifiable ici (la visionneuse PDF de Chromium headless expose un
    // document.title vide). La métadonnée Title + DisplayDocTitle qui le fixe est vérifiée par
    // tests/unit/generation.test.ts et par le téléchargement d'exemple1 ci-dessus.
    await onglet.close();
  });

  test('erreurs : PDF qui n’est pas un état, fichier texte, plusieurs fichiers', async ({
    page,
  }, info) => {
    await deposerParBouton(page, 'modele.pdf');
    // Le routeur Next.js a sa propre région role="alert" (vide) : on cible notre encadré.
    const alerte = page.getByRole('alert').filter({ hasText: "n'est pas un état" });
    await expect(alerte).toBeVisible();
    await expect(alerte).toContainText(MESSAGES.pasEtatEcarts);
    await expect(page.getByRole('button', { name: /Télécharger/ })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Fichier refusé' })).toBeFocused();
    await capturer(page, 'erreur', info.project.use.viewport?.width ?? 0);

    await recommencer(page);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Ceci n’est pas un PDF.'),
    });
    await expect(page.getByRole('alert').filter({ hasText: MESSAGES.pasUnPdf })).toBeVisible();

    await recommencer(page);
    await deposerParGlisser(page, 'exemple3.pdf', 'exemple2.pdf');
    await expect(page.getByRole('alert').filter({ hasText: MESSAGES.unSeulFichier })).toBeVisible();
  });
});
