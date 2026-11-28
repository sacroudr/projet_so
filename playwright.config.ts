import { defineConfig, devices } from '@playwright/test';

/**
 * Port dédié aux tests, distinct du `next dev` (3000) : l'e2e démarre toujours son propre
 * serveur de production (`next start`) et ne teste jamais par erreur un serveur déjà lancé.
 * Surchargeable par PORT ; réutilisation d'un serveur existant seulement sur demande
 * explicite (E2E_REUTILISER_SERVEUR=1).
 */
const PORT_E2E_DEFAUT = 3107;
const port = Number(process.env.PORT ?? PORT_E2E_DEFAUT);
const baseURL = `http://localhost:${port}`;

/** Ordinateur uniquement (requirements.md §7) : plus petit écran visé et grand écran. */
const ECRANS = [
  { name: 'chromium-1280', viewport: { width: 1280, height: 800 } },
  { name: 'chromium-2560', viewport: { width: 2560, height: 1440 } },
] as const;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL, trace: 'on-first-retry' },
  projects: ECRANS.map(({ name, viewport }) => ({
    name,
    // channel 'chromium' : nouveau mode headless, avec la visionneuse PDF (test « Imprimer »).
    use: { ...devices['Desktop Chrome'], channel: 'chromium', viewport, acceptDownloads: true },
  })),
  webServer: {
    command: `npm run start -- --port ${port}`,
    url: baseURL,
    reuseExistingServer: process.env.E2E_REUTILISER_SERVEUR === '1',
    timeout: 120_000,
  },
});
