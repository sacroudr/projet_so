/**
 * Demande 3 — page « Liste des écarts N°2 → Liste de comptage N°3 » (/ecarts-n2) : parcours
 * complet sur exemple1 (193 articles retenus, 453 écartés, 11 pages : une zone par feuille ;
 * téléchargement nommé),
 * colonne Mont. Ecart de l'aperçu, écran « aucun article » (état synthétique), dépôt croisé,
 * aucune requête réseau sortante ; captures 1280 × 800 et 1920 × 1080 (sorties/apercus/demande3).
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { JEU_N3 } from '../../lib/generation/gabarit';
import { MESSAGES, RENVOIS } from '../../lib/messages';
import { article, etatSynthetique, pagesPour } from '../unit/robustesse-outils';
import {
  deposerParBouton,
  recommencer,
  surveiller,
  verifierFeuillesParZone,
  type Surveillance,
} from './outils';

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
 * 99,99 €, et Ecart -1 / Mont. Ecart -10,60 € (article par défaut).
 */
async function etatSansArticleRetenu(): Promise<Uint8Array> {
  const sousLesSeuils = (n: number) =>
    article(n, {
      qteTheo: '4,00',
      qteCompt: '8,99',
      ecart: '4,99',
      pmp: '20,04',
      montantEcart: '99,99',
    });
  return etatSynthetique(pagesPour([sousLesSeuils(1), sousLesSeuils(2), article(3)], {}, '189,38'));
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

  test('exemple1 : 193 retenus, 453 écartés, 11 pages (une zone par feuille) ; aperçu Mont. Ecart ; téléchargement nommé', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await deposerParBouton(page, 'exemple1.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '193 articles · 83 sans casier · 11 pages',
      { timeout: 20_000 },
    );
    await expect(page.getByRole('heading', { name: 'Liste de comptage N°3 prête' })).toBeFocused();
    await expect(page.getByRole('status')).toContainText('Liste prête : 193 articles');
    const tuiles = page.getByRole('definition').filter({ hasText: /^\d+$/ });
    await expect(page.getByRole('term').filter({ hasText: 'Articles retenus' })).toBeVisible();
    await expect(page.getByTestId('ecartes')).toHaveText('453');
    await expect(tuiles).toHaveText(['193', '453', '83', '11']);
    await expect(page.getByTestId('rappel')).toHaveText(
      'Conditions : Écart ≤ -5 ou ≥ 5, ou Mont. Ecart ≤ -100 € ou ≥ 100 €.',
    );
    await expect(page.getByTestId('site')).toHaveText('AMIENS - DURY');
    // Valeur des écarts des 193 articles retenus (calculée), pas la valeur DBS (-37 087,00).
    await expect(page.getByTestId('valeur-ecarts')).toHaveText('-32 398,38');
    await expect(page.getByTestId('apercu-valeur-ecarts')).toContainText('-32 398,38');

    // Aperçu : Mont. Ecart à la place du PMP, pied « Valeur des écarts » des articles retenus.
    await expect(apercu(page).getByRole('columnheader', { name: 'Mont. Ecart' })).toBeVisible();
    await expect(apercu(page).getByRole('columnheader', { name: 'PMP' })).toHaveCount(0);
    await expect(apercu(page).locator('tfoot')).toHaveCount(1);
    await expect(lignesApercu(page)).toHaveCount(193);
    await expect(apercu(page).getByTestId('repere-page')).toHaveText([
      'Page 1 · Sans casier',
      'Page 2 · Sans casier',
      'Page 3 · Sans casier',
      'Page 4 · Zone B',
      'Page 5 · Zone D',
      'Page 6 · Zone E',
      'Page 7 · Zone G',
      'Page 8 · Zone V',
      'Page 9 · Zone W',
      'Page 10 · Zone Z',
      'Page 11 · Zone Z',
    ]);
    // Petits écarts (|Ecart| < 5 et |Mont. Ecart| < 100 €) : écartés. (« 006000 », écarté lui
    // aussi, n'est pas cherché : il est contenu dans la référence retenue XBW28B0060005W.)
    for (const ecarte of ['005581', '005584', '008000', '008731', '009022', 'AA0110']) {
      await expect(lignesApercu(page).filter({ hasText: ecarte })).toHaveCount(0);
    }
    const montant = (reference: string) =>
      lignesApercu(page).filter({ hasText: reference }).locator('td').last();
    await expect(montant('GC4075')).toHaveText('-160,00'); // Mont. Ecart seul
    await expect(montant('HN8835')).toHaveText('400,16'); // les deux conditions
    await expect(montant('TV1963')).toHaveText('-150,00');
    await expect(montant('564004B')).toHaveText('100,14'); // juste au-dessus de 100 €
    await expect(montant('TV1933')).toHaveText('119,68'); // écarté avec l'ancien seuil de 150 €
    await expect(montant('X822062')).toHaveText(''); // Ecart -5, Mont. Ecart vide

    const attente = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Télécharger la liste de comptage N°3' }).click();
    const telechargement = await attente;
    expect(telechargement.suggestedFilename()).toBe('liste_de_comptage_N3_AMIENS_DURY.pdf');
    const octets = new Uint8Array(readFileSync(await telechargement.path()));
    const document = await PDFDocument.load(octets, { updateMetadata: false });
    expect(document.getPageCount()).toBe(11);
    expect(document.getTitle()).toBe('liste_de_comptage_N3_AMIENS_DURY');
    await verifierFeuillesParZone(octets, JEU_N3, [
      'Sans casier:40',
      'Sans casier:40',
      'Sans casier:3',
      'Zone B:16',
      'Zone D:5',
      'Zone E:17',
      'Zone G:4',
      'Zone V:7',
      'Zone W:1',
      'Zone Z:40',
      'Zone Z:20',
    ]);
  });

  test('exemple3 : 2 articles (A0007796, FH-S820DAB), 36 écartés dont 330058, 2 pages', async ({
    page,
  }) => {
    await deposerParBouton(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '2 articles · 1 sans casier · 2 pages',
    );
    await expect(page.getByTestId('ecartes')).toHaveText('36');
    await expect(lignesApercu(page)).toHaveCount(2);
    await expect(lignesApercu(page).first()).toContainText('A0007796');
    await expect(lignesApercu(page).first().locator('td').last()).toHaveText('124,65');
    await expect(lignesApercu(page).nth(1)).toContainText('FH-S820DAB');
    await expect(lignesApercu(page).nth(1).locator('td').last()).toHaveText('-133,00');
    await expect(apercu(page).getByTestId('repere-page')).toHaveText([
      'Page 1 · Sans casier',
      'Page 2 · Zone Z',
    ]);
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
