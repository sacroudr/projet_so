/**
 * Captures de relecture du design system (docs/design-system.md) aux deux tailles d'écran de
 * référence, 1280 × 800 et 1920 × 1080, dans ../sorties/apercus/design/. Chaque écran est aussi
 * vérifié : aucun débordement horizontal de la page, aucune erreur console, aucun envoi réseau.
 * Exécuté une seule fois (projet chromium-1280), la taille est fixée par capture.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  LIGNES_MAX_PAR_PAGE,
  article,
  etatSynthetique,
  pagesPour,
} from '../unit/robustesse-outils';
import { deposerParBouton, surveiller, type Surveillance } from './outils';

const dossier = fileURLToPath(new URL('../../../sorties/apercus/design/', import.meta.url));
const TAILLES = [
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
] as const;

type Scene = (page: Page) => Promise<void>;

/** Joue la scène à chaque taille, vérifie l'absence de débordement, puis capture. */
async function capturerScene(page: Page, nom: string, scene: Scene): Promise<void> {
  mkdirSync(dossier, { recursive: true });
  for (const taille of TAILLES) {
    await page.setViewportSize(taille);
    await scene(page);
    const deborde = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(deborde, `${nom} ${taille.width} : débordement horizontal`).toBe(false);
    await page.screenshot({ path: join(dossier, `${nom}-${taille.width}.png`) });
  }
}

/** État d'écarts de 2 pages dont une ligne a un PMP illisible (écran « anomalies »). */
async function etatIllisible(): Promise<Buffer> {
  const lignes = Array.from({ length: LIGNES_MAX_PAR_PAGE + 5 }, (_, i) =>
    article(i + 1, i === LIGNES_MAX_PAR_PAGE + 2 ? { pmp: '1O,60' } : {}),
  );
  return Buffer.from(await etatSynthetique(pagesPour(lignes)));
}

test.describe('captures du design system', () => {
  let surveillance: Surveillance;

  test.beforeEach(async ({ page, baseURL }, info) => {
    test.skip(info.project.name !== 'chromium-1280', 'captures prises une seule fois');
    surveillance = surveiller(page, new URL(baseURL ?? '').origin);
  });

  test.afterEach(({}, info) => {
    if (info.status === 'skipped') return;
    expect(surveillance.requetesInterdites, 'requêtes réseau interdites').toEqual([]);
    expect(surveillance.erreursConsole, 'erreurs console').toEqual([]);
  });

  test('page « Liste des écarts → Liste de comptage »', async ({ page }) => {
    test.setTimeout(120_000);
    await capturerScene(page, 'ecarts-accueil', async (p) => {
      await p.goto('/ecarts');
      await expect(p.getByTestId('zone-depot')).toBeVisible();
    });
    await capturerScene(page, 'ecarts-succes-exemple1', async (p) => {
      await p.goto('/ecarts');
      await deposerParBouton(p, 'exemple1.pdf');
      await expect(p.getByTestId('recapitulatif')).toHaveText(
        '646 articles · 202 sans casier · 24 pages',
        { timeout: 20_000 },
      );
    });
    await capturerScene(page, 'ecarts-erreur', async (p) => {
      await p.goto('/ecarts');
      await deposerParBouton(p, 'modele.pdf');
      await expect(p.getByRole('heading', { name: 'Fichier refusé' })).toBeFocused();
    });
    await capturerScene(page, 'ecarts-erreur-pas-pdf', async (p) => {
      await p.goto('/ecarts');
      await p.locator('input[type="file"]').setInputFiles({
        name: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('Ceci n’est pas un PDF.'),
      });
      await expect(p.getByRole('heading', { name: 'Fichier refusé' })).toBeFocused();
    });
    const illisible = await etatIllisible();
    await capturerScene(page, 'ecarts-anomalies', async (p) => {
      await p.goto('/ecarts');
      await p.locator('input[type="file"]').setInputFiles({
        name: 'etat-ligne-illisible.pdf',
        mimeType: 'application/pdf',
        buffer: illisible,
      });
      await expect(p.getByRole('heading', { name: 'Liste non générée' })).toBeFocused();
    });
    await capturerScene(page, 'navigation-focus-clavier', async (p) => {
      await p.goto('/ecarts');
      await p.keyboard.press('Tab');
      await expect(p.getByRole('link', { name: 'Aller au contenu' })).toBeFocused();
    });
  });

  test('page « Trier la liste des pièces non comptées »', async ({ page }) => {
    test.setTimeout(120_000);
    await capturerScene(page, 'tri-accueil', async (p) => {
      await p.goto('/');
      await expect(p.getByTestId('zone-depot')).toBeVisible();
    });
    await capturerScene(page, 'tri-succes-seclin', async (p) => {
      await p.goto('/');
      await deposerParBouton(p, 'liste_reelle_non_triee.pdf');
      await expect(p.getByTestId('site')).toHaveText('SECLIN', { timeout: 20_000 });
    });
    await capturerScene(page, 'tri-renvoi-croise', async (p) => {
      await p.goto('/');
      await deposerParBouton(p, 'exemple3.pdf');
      await expect(p.getByRole('heading', { name: 'Fichier refusé' })).toBeFocused();
    });
  });
});
