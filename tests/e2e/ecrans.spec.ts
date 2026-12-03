/**
 * Mise en page par taille d'écran (design-system.md §7), état « succès » des deux outils, de
 * 1024 × 768 à 3840 × 2160 : pas de défilement horizontal, aperçu sans débordement (PMP visible),
 * « Télécharger » visible sans défiler, et assez de lignes d'aperçu visibles après un seul
 * défilement jusqu'à l'aperçu (en-tête collant sous la navbar, jamais masqué).
 * Captures relues à la main dans ../sorties/apercus/ecrans/. Exécuté une seule fois
 * (projet chromium-1280) : la taille d'écran est fixée par test.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { deposerParBouton, surveiller, type Surveillance } from './outils';

const dossierCaptures = fileURLToPath(new URL('../../../sorties/apercus/ecrans/', import.meta.url));

interface Ecran {
  width: number;
  height: number;
  deviceScaleFactor?: number;
  /** Lignes d'aperçu entièrement visibles exigées après défilement jusqu'à l'aperçu. */
  lignesMin: number;
  /** Captures relues à la main pour cette taille. */
  capture?: boolean;
}

const ECRANS: readonly Ecran[] = [
  { width: 1024, height: 768, lignesMin: 15, capture: true },
  { width: 1280, height: 720, lignesMin: 15 },
  { width: 1366, height: 768, lignesMin: 15, capture: true },
  { width: 1536, height: 864, deviceScaleFactor: 1.25, lignesMin: 18 },
  { width: 1920, height: 1080, lignesMin: 9, capture: true },
  { width: 2560, height: 1440, lignesMin: 18 },
  { width: 3840, height: 2160, lignesMin: 36, capture: true },
];

interface Outil {
  nom: string;
  chemin: string;
  fichier: string;
  libelleApercu: string;
  /** Attend l'état « succès ». */
  attendreSucces: (page: Page) => Promise<void>;
}

const OUTILS: readonly Outil[] = [
  {
    nom: 'ecarts',
    chemin: '/',
    fichier: 'exemple1.pdf',
    libelleApercu: 'Aperçu de la liste de comptage',
    attendreSucces: (page) =>
      expect(page.getByTestId('recapitulatif')).toHaveText(
        '646 articles · 202 sans casier · 24 pages',
        { timeout: 20_000 },
      ),
  },
  {
    nom: 'tri',
    chemin: '/tri-liste',
    fichier: 'liste_reelle_non_triee.pdf',
    libelleApercu: 'Aperçu de la liste triée',
    attendreSucces: (page) =>
      expect(page.getByTestId('site')).toHaveText('SECLIN', { timeout: 20_000 }),
  },
];

/** Mesures prises dans la page après défilement jusqu'à l'aperçu. */
interface MesuresApercu {
  lignesVisibles: number;
  basNavbar: number;
  hautEntete: number;
}

/**
 * Compte les rangées (articles et repères de page) entièrement visibles entre le bas de l'en-tête collant et le
 * premier des bords suivants : bas de l'écran, bas de la carte, haut du pied collant.
 */
function mesurerApercu(region: HTMLElement): MesuresApercu {
  const navbar = document.querySelector('nav[aria-label="Étapes du parcours"]')?.parentElement
    ?.parentElement;
  const entete = region.querySelector('thead')?.getBoundingClientRect();
  const pied = region.querySelector('tfoot')?.getBoundingClientRect();
  const carte = region.getBoundingClientRect();
  const haut = entete?.bottom ?? carte.top;
  const bas = Math.min(window.innerHeight, carte.bottom, pied?.top ?? Infinity);
  // Rangées du corps : articles et repères « Page n · Zone X » (une rangée chacun ; depuis le
  // 03/12/2026, une zone par feuille multiplie les repères, qui occupent eux aussi la place).
  const lignes = [...region.querySelectorAll('tbody tr')];
  const lignesVisibles = lignes.filter((ligne) => {
    const r = ligne.getBoundingClientRect();
    return r.top >= haut - 0.5 && r.bottom <= bas + 0.5;
  }).length;
  return {
    lignesVisibles,
    basNavbar: navbar?.getBoundingClientRect().bottom ?? 0,
    hautEntete: entete?.top ?? 0,
  };
}

for (const ecran of ECRANS) {
  const { width, height, deviceScaleFactor = 1 } = ecran;
  test.describe(`écran ${width} × ${height}`, () => {
    test.use({ viewport: { width, height }, deviceScaleFactor });

    let surveillance: Surveillance;

    test.beforeEach(({ page, baseURL }, info) => {
      test.skip(info.project.name !== 'chromium-1280', 'tailles fixées par test, une seule fois');
      surveillance = surveiller(page, new URL(baseURL ?? '').origin);
    });

    test.afterEach(({}, info) => {
      if (info.status === 'skipped') return;
      expect(surveillance.requetesInterdites, 'requêtes réseau interdites').toEqual([]);
      expect(surveillance.erreursConsole, 'erreurs console').toEqual([]);
    });

    for (const outil of OUTILS) {
      test(`${outil.nom} : succès lisible sans débordement`, async ({ page }) => {
        await page.goto(outil.chemin);
        await deposerParBouton(page, outil.fichier);
        await outil.attendreSucces(page);
        const region = page.getByRole('region', { name: outil.libelleApercu });
        const pmp = region.getByRole('columnheader', { name: 'PMP' });
        const telecharger = page.getByRole('button', { name: /^Télécharger/ });

        // Aucun défilement horizontal, ni de la page ni de l'aperçu.
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
          'défilement horizontal de la page',
        ).toBeLessThanOrEqual(0);
        expect(
          await region.evaluate((el) => el.scrollWidth - el.clientWidth),
          'débordement horizontal de l’aperçu',
        ).toBeLessThanOrEqual(0);

        // « Télécharger » entièrement visible sans défiler.
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        await expect(telecharger).toBeInViewport({ ratio: 1 });

        if (ecran.capture === true) {
          mkdirSync(dossierCaptures, { recursive: true });
          await page.screenshot({ path: join(dossierCaptures, `${outil.nom}-${width}.png`) });
        }

        // Un seul défilement jusqu'à l'aperçu, d'au plus une hauteur d'écran.
        const hautAvant = (await region.boundingBox())?.y ?? 0;
        await region.evaluate((el) => el.scrollIntoView({ block: 'start' }));
        const hautApres = (await region.boundingBox())?.y ?? 0;
        expect(hautAvant - hautApres, 'défilement jusqu’à l’aperçu').toBeLessThanOrEqual(height);

        // PMP entièrement visible ; en-tête collant posé sous la navbar, jamais dessous.
        await expect(pmp).toBeInViewport({ ratio: 1 });
        const mesures = await region.evaluate(mesurerApercu);
        expect(mesures.hautEntete, 'en-tête masqué par la navbar').toBeGreaterThanOrEqual(
          mesures.basNavbar - 0.5,
        );
        expect(mesures.lignesVisibles, 'lignes d’aperçu visibles').toBeGreaterThanOrEqual(
          ecran.lignesMin,
        );
        test.info().annotations.push({
          type: 'mesure',
          description: `${outil.nom} ${width}×${height} : ${mesures.lignesVisibles} lignes visibles, défilement ${Math.round(hautAvant - hautApres)} px`,
        });

        // Après défilement (de l'aperçu ou de la page) : l'en-tête reste collé sous la navbar.
        const carte = await region.boundingBox();
        if (carte !== null) await page.mouse.move(carte.x + carte.width / 2, height - 80);
        await page.mouse.wheel(0, 600);
        await expect
          .poll(() => region.evaluate(mesurerApercu).then((m) => m.hautEntete - m.basNavbar))
          .toBeGreaterThanOrEqual(-0.5);
        await expect(pmp).toBeInViewport({ ratio: 1 });

        if (ecran.capture === true) {
          await page.screenshot({
            path: join(dossierCaptures, `${outil.nom}-${width}-apercu.png`),
          });
        }
      });
    }
  });
}
