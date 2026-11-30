/**
 * Demande 3 — page « Liste des écarts N°2 → Liste de comptage N°3 » (/ecarts-n2) : parcours
 * complet sur exemple1 (161 articles retenus, 485 écartés, 5 pages, téléchargement nommé),
 * colonne Mont. Ecart de l'aperçu, écran « aucun article » (état synthétique), dépôt croisé,
 * aucune requête réseau sortante ; captures 1280 × 800 et 1920 × 1080 (sorties/apercus/demande3).
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { MESSAGES, RENVOIS } from '../../lib/messages';
import { article, etatSynthetique, pagesPour } from '../unit/robustesse-outils';
import { deposerParBouton, recommencer, surveiller, type Surveillance } from './outils';

const TITRE = 'Liste des écarts N°2 → Liste de comptage N°3';
const dossierCaptures = fileURLToPath(
  new URL('../../../sorties/apercus/demande3/', import.meta.url),
);
const apercu = (page: Page) =>
  page.getByRole('region', { name: 'Aperçu de la liste de comptage N°3' });
/** Lignes articles de l'aperçu (les repères de page sont aria-hidden). */
const lignesApercu = (page: Page) => apercu(page).locator('tbody tr:not([aria-hidden])');

/**
 * État dont aucun article ne dépasse les seuils (gros écarts) : Ecart 4,99 / Mont. Ecart
 * 149,99 €, et Ecart -1 / Mont. Ecart -10,60 € (article par défaut).
 */
async function etatSansArticleRetenu(): Promise<Uint8Array> {
  const sousLesSeuils = (n: number) =>
    article(n, {
      qteTheo: '4,00',
      qteCompt: '8,99',
      ecart: '4,99',
      pmp: '30,06',
      montantEcart: '149,99',
    });
  return etatSynthetique(pagesPour([sousLesSeuils(1), sousLesSeuils(2), article(3)], {}, '289,38'));
}

test.describe('page 3 : écarts N°2 → liste de comptage N°3', () => {
  let surveillance: Surveillance;

  test.beforeEach(async ({ page, baseURL }) => {
    surveillance = surveiller(page, new URL(baseURL ?? '').origin);
    const reponse = await page.goto('/ecarts-n2');
    expect(reponse?.headers()['content-security-policy']).toContain("object-src 'none'");
    expect(reponse?.headers()['x-robots-tag']).toContain('noindex');
  });

  test.afterEach(() => {
    expect(surveillance.requetesInterdites, 'requêtes réseau interdites').toEqual([]);
    expect(surveillance.erreursConsole, 'erreurs console').toEqual([]);
  });

  test('accueil : titre, onglet actif, pastille « Étape 3 », dépôt d’un PDF', async ({ page }) => {
    await expect(page).toHaveTitle(TITRE);
    await expect(page.getByRole('heading', { level: 1, name: TITRE })).toBeVisible();
    await expect(page.getByText('Étape 3 · Écarts N°2')).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Étapes du parcours' })
        .getByRole('link', { name: `Étape 3 : ${TITRE}` }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(page.getByLabel('Fichier PDF « Ecarts d’inventaire »')).toHaveAttribute(
      'accept',
      'application/pdf',
    );
  });

  test('exemple1 : 161 retenus, 485 écartés, 5 pages ; aperçu Mont. Ecart ; téléchargement nommé', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await deposerParBouton(page, 'exemple1.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '161 articles · 69 sans casier · 5 pages',
      { timeout: 20_000 },
    );
    await expect(page.getByRole('heading', { name: 'Liste de comptage N°3 prête' })).toBeFocused();
    await expect(page.getByRole('status')).toContainText('Liste prête : 161 articles');
    const tuiles = page.getByRole('definition').filter({ hasText: /^\d+$/ });
    await expect(page.getByRole('term').filter({ hasText: 'Articles retenus' })).toBeVisible();
    await expect(page.getByTestId('ecartes')).toHaveText('485');
    await expect(tuiles).toHaveText(['161', '485', '69', '5']);
    await expect(page.getByTestId('rappel')).toHaveText(
      'Conditions : Écart ≤ -5 ou ≥ 5, ou Mont. Ecart ≤ -150 € ou ≥ 150 €.',
    );
    await expect(page.getByTestId('site')).toHaveText('AMIENS - DURY');
    await expect(page.getByTestId('valeur-ecarts')).toHaveCount(0);

    // Aperçu : Mont. Ecart à la place du PMP, pas de pied « Valeur des écarts ».
    await expect(apercu(page).getByRole('columnheader', { name: 'Mont. Ecart' })).toBeVisible();
    await expect(apercu(page).getByRole('columnheader', { name: 'PMP' })).toHaveCount(0);
    await expect(apercu(page).locator('tfoot')).toHaveCount(0);
    await expect(lignesApercu(page)).toHaveCount(161);
    // Petits écarts (|Ecart| < 5 et |Mont. Ecart| < 150 €) : écartés.
    for (const ecarte of ['005581', '005584', '006000', '008000', '008731']) {
      await expect(lignesApercu(page).filter({ hasText: ecarte })).toHaveCount(0);
    }
    const montant = (reference: string) =>
      lignesApercu(page).filter({ hasText: reference }).locator('td').last();
    await expect(montant('GC4075')).toHaveText('-160,00'); // Mont. Ecart seul
    await expect(montant('HN8835')).toHaveText('400,16'); // les deux conditions
    await expect(montant('TV1963')).toHaveText('-150,00'); // borne incluse
    await expect(montant('X822062')).toHaveText(''); // Ecart -5, Mont. Ecart vide

    const attente = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Télécharger la liste de comptage N°3' }).click();
    const telechargement = await attente;
    expect(telechargement.suggestedFilename()).toBe('liste_de_comptage_N3_AMIENS_DURY.pdf');
    const octets = readFileSync(await telechargement.path());
    const document = await PDFDocument.load(octets, { updateMetadata: false });
    expect(document.getPageCount()).toBe(5);
    expect(document.getTitle()).toBe('liste_de_comptage_N3_AMIENS_DURY');
  });

  test('exemple3 : 1 article (A0007796, par l’écart), 37 écartés dont 330058', async ({ page }) => {
    await deposerParBouton(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '1 article · 1 sans casier · 1 page',
    );
    await expect(page.getByTestId('ecartes')).toHaveText('37');
    await expect(lignesApercu(page)).toHaveCount(1);
    await expect(lignesApercu(page).first()).toContainText('A0007796');
    await expect(lignesApercu(page).first().locator('td').last()).toHaveText('124,65');
    await expect(lignesApercu(page).filter({ hasText: '330058' })).toHaveCount(0);
  });

  test('aucun article ne respecte les conditions → message, aucun PDF', async ({ page }) => {
    await page.locator('input[type="file"]').setInputFiles({
      name: 'etat-hors-conditions.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(await etatSansArticleRetenu()),
    });
    const alerte = page.getByRole('alert').filter({ hasText: MESSAGES.aucunArticleRetenuN3 });
    await expect(alerte).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Fichier refusé' })).toBeFocused();
    await expect(page.getByRole('button', { name: /Télécharger/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Imprimer' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /^Aller à/ })).toHaveCount(0);
    await recommencer(page);
  });

  test('dépôt croisé : une liste de comptage ici → même refus que la page 1, renvoi vers le tri', async ({
    page,
  }) => {
    await deposerParBouton(page, 'liste_melangee_2p.pdf');
    const alerte = page.getByRole('alert').filter({ hasText: MESSAGES.pasEtatEcarts });
    await expect(alerte).toContainText(RENVOIS.listeComptage);
    await page
      .getByRole('link', { name: 'Aller à « Trier la liste des pièces non comptées »' })
      .click();
    await expect(page).toHaveURL(/\/tri-liste$/);
  });

  test('écran étroit (< 1104 px) : aperçu sans N° ni Constr., Mont. Ecart visible', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await deposerParBouton(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toBeVisible();
    await expect(apercu(page).getByRole('columnheader')).toHaveText([
      'Fournis.',
      'Référence',
      'Désignation',
      'Casier',
      'Qté compt',
      'Mont. Ecart',
    ]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1100);
  });
});

test.describe('captures de la demande 3', () => {
  test('accueil, succès exemple1 et navbar à 1280 × 800 et 1920 × 1080', async ({ page }, info) => {
    test.skip(info.project.name !== 'chromium-1280', 'captures prises une seule fois');
    test.setTimeout(90_000);
    mkdirSync(dossierCaptures, { recursive: true });
    for (const [largeur, hauteur] of [
      [1280, 800],
      [1920, 1080],
    ] as const) {
      await page.setViewportSize({ width: largeur, height: hauteur });
      await page.goto('/ecarts-n2');
      await expect(page.getByTestId('zone-depot')).toBeVisible();
      await page.screenshot({ path: join(dossierCaptures, `accueil-${largeur}.png`) });
      await page.screenshot({
        path: join(dossierCaptures, `navbar-${largeur}.png`),
        clip: { x: 0, y: 0, width: largeur, height: 72 },
      });
      await deposerParBouton(page, 'exemple1.pdf');
      await expect(page.getByTestId('recapitulatif')).toBeVisible({ timeout: 20_000 });
      await page.mouse.move(0, hauteur - 1);
      await page.screenshot({ path: join(dossierCaptures, `succes-exemple1-${largeur}.png`) });
    }
    // Navbar à 1024 px (plus petit écran supporté) : libellés sur deux lignes.
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('/ecarts-n2');
    await page.screenshot({
      path: join(dossierCaptures, 'navbar-1024.png'),
      clip: { x: 0, y: 0, width: 1024, height: 72 },
    });
  });
});
