/**
 * Captures de relecture du parcours en 4 étapes (navbar « stepper », design-system.md §6) aux
 * deux tailles d'écran de référence, 1280 × 800 et 1920 × 1080, dans
 * ../sorties/apercus/etapes/ : la barre seule (`navbar-etape<N>-<largeur>.png`) et l'accueil de
 * chaque étape (`accueil-etape<N>-<largeur>.png`). Chaque écran est vérifié : aucun débordement
 * horizontal, aucune erreur console, aucun envoi réseau. Exécuté une seule fois (chromium-1280).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { surveiller, type Surveillance } from './outils';

const dossier = fileURLToPath(new URL('../../../sorties/apercus/etapes/', import.meta.url));
const TAILLES = [
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
] as const;
const ETAPES = ['/', '/tri-liste', '/ecarts-n2', '/controle-stock'] as const;

test.describe('captures du parcours en étapes', () => {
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

  test('navbar et accueil de chaque étape, 1280 × 800 et 1920 × 1080', async ({ page }) => {
    mkdirSync(dossier, { recursive: true });
    for (const taille of TAILLES) {
      await page.setViewportSize(taille);
      for (const [index, chemin] of ETAPES.entries()) {
        const etape = index + 1;
        await page.goto(chemin);
        await expect(page.getByTestId('zone-depot')).toBeVisible();
        const deborde = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(deborde, `étape ${etape}, ${taille.width} px : débordement horizontal`).toBe(false);
        await page.screenshot({ path: join(dossier, `accueil-etape${etape}-${taille.width}.png`) });
        await page
          .locator('.sticky')
          .first()
          .screenshot({ path: join(dossier, `navbar-etape${etape}-${taille.width}.png`) });
      }
    }
  });
});
