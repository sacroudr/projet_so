/**
 * Demande 4 — page « Contrôle du stock après inventaire » (/controle-stock) : dépôt des 5
 * exports Excel réels (en une fois, puis un par un), reconnaissance automatique, verdict
 * « Non conforme » (+33,0 / +7 673,63 €), 76 anomalies, filtre par cause et recherche,
 * téléchargement du classeur nommé puis relu, refus (fichier non reconnu, doublon), aucune
 * requête réseau sortante ; captures 1280 × 800 et 1920 × 1080 (sorties/apercus/demande4).
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { lireFeuilles } from '../../lib/extraction/xlsx';
import { ecrireClasseur } from '../../lib/generation/ecrireXlsx';
import { MESSAGES } from '../../lib/messages';
import { deposerParBouton, surveiller, type Surveillance } from './outils';

const TITRE = 'Contrôle du stock après inventaire';
const dossierCaptures = fileURLToPath(
  new URL('../../../sorties/apercus/demande4/', import.meta.url),
);
const F = {
  initialPmp: 'stock/stock_initial_pmp.xlsx',
  ecarts: 'stock/ecarts_pmp.xlsx',
  finalPmp: 'stock/stock_final_pmp.xlsx',
  initialPa: 'stock/stock_initial_pa.xlsx',
  finalPa: 'stock/stock_final_pa.xlsx',
} as const;
const TOUS = [F.finalPa, F.ecarts, F.initialPmp, F.finalPmp, F.initialPa];

const lancer = (page: Page) => page.getByRole('button', { name: 'Lancer le contrôle' });
const lignes = (page: Page) => page.getByTestId('ligne-anomalie');

async function capturer(page: Page, nom: string): Promise<void> {
  mkdirSync(dossierCaptures, { recursive: true });
  const largeur = page.viewportSize()?.width ?? 0;
  await page.screenshot({ path: join(dossierCaptures, `${nom}-${largeur}.png`) });
}

async function deposerTout(page: Page): Promise<void> {
  await deposerParBouton(page, ...TOUS);
  await expect(page.getByTestId('compte-obligatoires')).toHaveText('3 / 3 obligatoires déposés');
}

test.describe('page 4 : contrôle du stock après inventaire', () => {
  let surveillance: Surveillance;

  test.beforeEach(async ({ page, baseURL }) => {
    surveillance = surveiller(page, new URL(baseURL ?? '').origin);
    const reponse = await page.goto('/controle-stock');
    expect(reponse?.headers()['content-security-policy']).toContain("object-src 'none'");
    await expect(page.getByRole('heading', { level: 1, name: TITRE })).toBeVisible();
  });

  test.afterEach(() => {
    expect(surveillance.requetesInterdites, 'requêtes réseau interdites').toEqual([]);
    expect(surveillance.erreursConsole, 'erreurs console').toEqual([]);
  });

  test('5 fichiers en une fois : reconnus, verdict, équation, 76 anomalies, filtre, Excel', async ({
    page,
  }) => {
    await expect(lancer(page)).toBeDisabled();
    await capturer(page, 'depot-vide');
    await deposerTout(page);
    for (const [emplacement, nom] of [
      ['initialPmp', 'stock_initial_pmp.xlsx'],
      ['ecartsPmp', 'ecarts_pmp.xlsx'],
      ['finalPmp', 'stock_final_pmp.xlsx'],
      ['initialPa', 'stock_initial_pa.xlsx'],
      ['finalPa', 'stock_final_pa.xlsx'],
    ] as const) {
      await expect(page.getByTestId(`fichier-${emplacement}`)).toContainText(nom);
    }
    await expect(page.getByTestId('fichier-initialPmp')).toContainText(
      'Édité le 14/09/2026 à 07:44 · 4 068 articles',
    );
    await expect(lancer(page)).toBeEnabled();
    await capturer(page, 'depot');

    await lancer(page).click();
    await expect(page.getByTestId('verdict')).toHaveText('Non conforme');
    await expect(page.getByTestId('verdict')).toBeFocused();
    await expect(page.getByTestId('site')).toHaveText('CAEN - VERSON');
    await expect(page.getByTestId('tuile-articles')).toHaveText('4 307');
    await expect(page.getByTestId('tuile-anomalies')).toHaveText('76');
    await expect(page.getByTestId('tuile-ecart-qte')).toHaveText('+33,0');
    await expect(page.getByTestId('tuile-ecart-valeur')).toHaveText('+7 673,63 €');
    const equation = page.getByTestId('equation');
    for (const valeur of [
      '21 707,7',
      '611 471,76\u00a0€',
      '2 258,0',
      '30 568,72\u00a0€',
      '2 783,2',
      '47 021,96\u00a0€',
      '21 182,5',
      '595 018,52\u00a0€',
      '21 215,5',
      '602 692,15\u00a0€',
    ]) {
      await expect(equation).toContainText(valeur);
    }
    await expect(page.getByTestId('difference-qte')).toHaveText('+33,0');
    await expect(page.getByTestId('difference-valeur')).toHaveText('+7 673,63 €');
    await expect(lignes(page)).toHaveCount(76);
    // Trié par écart de valeur décroissant (valeur absolue) : 1 132,31 € en tête.
    await expect(lignes(page).first().getByTestId('reference')).toHaveText('1I0I40000074AE8');
    await capturer(page, 'resultat');

    // Filtre par cause (répartition ou pastilles) et recherche par référence.
    await page.locator('[data-filtre="C"]').click();
    await expect(lignes(page)).toHaveCount(5);
    await expect(page.getByTestId('compte-anomalies')).toHaveText('5 anomalies affichées');
    await page.getByRole('button', { name: 'Détail de 1I0I40000074AE8' }).click();
    await expect(
      page.getByText('Quantité modifiée hors inventaire.', { exact: true }),
    ).toBeVisible();
    await page.getByTestId('tableau-anomalies').scrollIntoViewIfNeeded();
    await capturer(page, 'filtre');
    await page.locator('[data-cause="A"]').first().click();
    await expect(lignes(page)).toHaveCount(23);
    await page.locator('[data-filtre="toutes"]').click();
    await page.getByLabel('Rechercher une référence').fill('2019888-02');
    await expect(lignes(page)).toHaveCount(1);
    await expect(lignes(page).first()).toHaveAttribute('data-cause', 'D');
    await expect(lignes(page).first().getByTestId('difference')).toContainText('-237,70 €');
    await page.getByLabel('Rechercher une référence').fill('');

    // Classeur Excel : nom, feuilles, totaux relus.
    const [telechargement] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Télécharger le contrôle (Excel)' }).click(),
    ]);
    expect(telechargement.suggestedFilename()).toBe('controle_stock_CAEN_VERSON_2026-09-14.xlsx');
    const chemin = await telechargement.path();
    const feuilles = lireFeuilles(new Uint8Array(readFileSync(chemin)));
    expect(feuilles.map((f) => f.nom)).toEqual(['Synthèse', 'Anomalies', 'Tous les articles']);
    const difference = feuilles[0]?.lignes.find(
      (l) => l.cellules[0] === 'Différence (stock final DBS − théorique)',
    );
    expect(difference?.cellules.slice(1, 3)).toEqual([33, 7673.63]);
    expect(feuilles[1]?.lignes).toHaveLength(77);

    // Modifier les fichiers : retour au dépôt, fichiers conservés.
    await page.getByRole('button', { name: 'Modifier les fichiers' }).click();
    await expect(page.getByTestId('compte-obligatoires')).toHaveText('3 / 3 obligatoires déposés');
  });

  test('un par un, sans les stocks au PA : stock final reconnu à sa date, inversion possible', async ({
    page,
  }) => {
    await deposerParBouton(page, F.finalPmp);
    await expect(page.getByTestId('compte-obligatoires')).toHaveText('1 / 3 obligatoires déposés');
    await deposerParBouton(page, F.ecarts);
    // Édité après l'inventaire : placé en stock final.
    await expect(page.getByTestId('fichier-finalPmp')).toContainText('stock_final_pmp.xlsx');
    await expect(lancer(page)).toBeDisabled();
    await deposerParBouton(page, F.initialPmp);
    await expect(page.getByTestId('fichier-initialPmp')).toContainText('stock_initial_pmp.xlsx');
    // Inverser puis rétablir.
    const inverserPmp = page.getByRole('button', { name: 'Inverser stock initial et final PMP' });
    await inverserPmp.click();
    await expect(page.getByTestId('fichier-initialPmp')).toContainText('stock_final_pmp.xlsx');
    await expect(page.getByText(/est plus récent que le stock final PMP/)).toBeVisible();
    await inverserPmp.click();
    await expect(page.getByTestId('fichier-initialPmp')).toContainText('stock_initial_pmp.xlsx');
    await lancer(page).click();
    await expect(page.getByTestId('verdict')).toHaveText('Non conforme');
    await expect(lignes(page)).toHaveCount(76);
  });

  test('refus : fichier non reconnu, PDF, deux fichiers du même type', async ({ page }) => {
    const autre = ecrireClasseur(
      [{ nom: 'Budget', largeurs: [], lignes: [[{ valeur: 'Budget 2026' }]] }],
      { titre: 'budget', date: new Date(2026, 0, 1) },
    );
    await page.locator('input[type="file"]').setInputFiles([
      {
        name: 'budget.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: Buffer.from(autre),
      },
      { name: 'etat.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\n') },
    ]);
    const alerte = page.getByRole('alert').filter({ hasText: '2 fichiers refusés' });
    await expect(alerte).toContainText('budget.xlsx');
    await expect(alerte).toContainText(MESSAGES.exportNonReconnu);
    await expect(alerte).toContainText(MESSAGES.xlsxPdf);
    await capturer(page, 'erreur-non-reconnu');

    await deposerParBouton(page, F.ecarts, F.ecarts);
    await expect(page.getByRole('alert').filter({ hasText: 'Fichier refusé' })).toContainText(
      'Une liste « Écarts d’inventaire » est déjà déposée (ecarts_pmp.xlsx) : retirer l’un des deux fichiers.',
    );
    await expect(page.getByTestId('compte-obligatoires')).toHaveText('1 / 3 obligatoires déposés');
    await capturer(page, 'erreur-doublon');
    // Retirer le fichier : l'emplacement se vide.
    await page.getByRole('button', { name: 'Retirer ecarts_pmp.xlsx (Écarts PMP)' }).click();
    await expect(page.getByTestId('compte-obligatoires')).toHaveText('0 / 3 obligatoires déposés');
  });
});

test.describe('captures de la page 4 (1280 × 800 et 1920 × 1080)', () => {
  test('dépôt, résultat, filtre ; aucun débordement horizontal', async ({
    page,
    baseURL,
  }, info) => {
    test.skip(info.project.name !== 'chromium-1280', 'captures prises une seule fois');
    const surveillance = surveiller(page, new URL(baseURL ?? '').origin);
    for (const taille of [
      { width: 1280, height: 800 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(taille);
      await page.goto('/controle-stock');
      await capturer(page, 'depot-vide');
      await deposerTout(page);
      await capturer(page, 'depot');
      await lancer(page).click();
      await expect(page.getByTestId('verdict')).toHaveText('Non conforme');
      await capturer(page, 'resultat');
      await page.locator('[data-filtre="C"]').click();
      await page.getByRole('button', { name: 'Détail de 1I0I40000074AE8' }).click();
      await page.getByTestId('tableau-anomalies').scrollIntoViewIfNeeded();
      await capturer(page, 'filtre');
      const deborde = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(deborde, `${taille.width} px : débordement horizontal`).toBe(false);
    }
    // Barre de navigation à 4 étapes : chaque titre sur une ligne.
    for (const largeur of [1024, 1280, 1920]) {
      await page.setViewportSize({ width: largeur, height: 800 });
      await page.goto('/controle-stock');
      await page
        .locator('.sticky')
        .first()
        .screenshot({ path: join(dossierCaptures, `navbar-${largeur}.png`) });
    }
    expect(surveillance.requetesInterdites).toEqual([]);
    expect(surveillance.erreursConsole).toEqual([]);
  });
});
