/**
 * Bouton « Imprimer » : le fichier garde son nom (liste_de_comptage_<SITE>.pdf, outil 1 ;
 * liste_de_comptage_triee_<SITE>.pdf, outil 2 ; liste_de_comptage_N3_<SITE>.pdf, outil 3)
 * quel que soit le chemin — lib/app/impression.ts.
 *
 * Chromium (headless) : la boîte d'impression native ne s'ouvre pas, on vérifie donc ce qui la
 * nourrit : appel de print() sur le cadre du PDF, titre de la page (Chromium en tire le nom
 * proposé par « Enregistrer au format PDF »), aucun onglet de visionneuse. Vérification de la
 * boîte elle-même : docs/tracabilite-tests.md (vérification manuelle).
 */
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { readFileSync } from 'node:fs';
import { DUREE_TITRE_IMPRESSION_MS } from '../../lib/app/impression';
import { MESSAGES } from '../../lib/messages';
import {
  deposerParBouton,
  desactiverVisionneusePdf,
  espionnerImpressionCadre,
  impressionsCadre,
  recommencer,
  simulerNavigateurNonChromium,
  surveiller,
  type Surveillance,
} from './outils';

interface CasOutil {
  outil: string;
  chemin: string;
  fixture: string;
  titre: string;
}

const OUTILS: readonly CasOutil[] = [
  {
    outil: 'outil 1',
    chemin: '/ecarts',
    fixture: 'exemple3.pdf',
    titre: 'liste_de_comptage_CAMPING_CAR_DE_L_ODON',
  },
  {
    outil: 'outil 2',
    chemin: '/',
    fixture: 'liste_melangee_2p.pdf',
    titre: 'liste_de_comptage_triee_CAMPING_CAR_DE_L_ODON',
  },
  {
    outil: 'outil 3',
    chemin: '/ecarts-n2',
    fixture: 'exemple3.pdf',
    titre: 'liste_de_comptage_N3_CAMPING_CAR_DE_L_ODON',
  },
];

const cadre = (page: Page) => page.getByTestId('cadre-impression');
const UUID_PDF = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/;

/** Cadre de la visionneuse PDF de Chromium (extension intégrée), chargé dans `page`. */
const visionneuse = (page: Page) =>
  page.frames().find((f) => f.url().startsWith('chrome-extension://'));

test.describe('Imprimer garde le nom du fichier', () => {
  let surveillance: Surveillance;

  test.beforeEach(async ({ page, baseURL }) => {
    surveillance = surveiller(page, new URL(baseURL ?? '').origin);
  });

  test.afterEach(() => {
    expect(surveillance.requetesInterdites, 'requêtes réseau interdites').toEqual([]);
    expect(surveillance.erreursConsole, 'erreurs console').toEqual([]);
  });

  for (const { outil, chemin, fixture, titre } of OUTILS) {
    test(`Chromium, ${outil} : cadre caché imprimé, titre « ${titre} », aucun onglet`, async ({
      page,
      context,
    }) => {
      await espionnerImpressionCadre(page);
      await page.goto(chemin);
      const titreSite = await page.title();
      await deposerParBouton(page, fixture);
      await expect(page.getByTestId('recapitulatif')).toBeVisible();
      let onglets = 0;
      context.on('page', () => onglets++);

      await page.getByRole('button', { name: 'Imprimer' }).click();
      await expect.poll(() => impressionsCadre(page), { timeout: 15_000 }).toBe(1);
      await expect(page.getByRole('button', { name: 'Imprimer' })).toBeEnabled();
      // Nom proposé par « Enregistrer au format PDF » : titre de l'onglet à l'ouverture de
      // l'aperçu ; la page reprend ensuite son titre.
      await expect(page).toHaveTitle(titre);
      expect(onglets, 'aucun onglet de visionneuse (ni son bouton de téléchargement)').toBe(0);

      // Cadre invisible, hors accessibilité et clavier ; PDF affiché par la visionneuse (pas
      // bloqué par la CSP héritée par l'URL blob).
      await expect(cadre(page)).toHaveCount(1);
      await expect(cadre(page)).toHaveAttribute('src', /^blob:http:\/\/localhost:\d+\//);
      await expect(cadre(page)).toHaveAttribute('aria-hidden', 'true');
      await expect(cadre(page)).toHaveAttribute('inert', '');
      await expect(cadre(page)).toBeHidden();
      await expect.poll(() => visionneuse(page) !== undefined).toBe(true);
      await expect(page).toHaveTitle(titreSite, { timeout: DUREE_TITRE_IMPRESSION_MS + 3_000 });

      // Nouvelle impression : l'ancien cadre est remplacé, jamais empilé.
      await page.getByRole('button', { name: 'Imprimer' }).click();
      await expect.poll(() => impressionsCadre(page), { timeout: 15_000 }).toBe(2);
      await expect(cadre(page)).toHaveCount(1);
      await expect(page).toHaveTitle(titre);

      // « Traiter un autre fichier » : cadre retiré, titre rendu.
      await recommencer(page);
      await expect(cadre(page)).toHaveCount(0);
      await expect(page).toHaveTitle(titreSite);
      expect(onglets).toBe(0);
    });
  }

  test('Firefox / Safari (sans userAgentData) : onglet, nom du fichier en fragment', async ({
    page,
    context,
  }) => {
    await simulerNavigateurNonChromium(page);
    await page.goto('/ecarts');
    await deposerParBouton(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toBeVisible();
    const nouvelOnglet = context.waitForEvent('page');
    await page.getByRole('button', { name: 'Imprimer' }).click();
    const onglet = await nouvelOnglet;
    // Fragment lu par pdf.js (visionneuse de Firefox) pour nommer le téléchargement :
    // tests/unit/impression.test.ts le vérifie avec la fonction même de pdf.js.
    await expect
      .poll(() => onglet.url(), { timeout: 10_000 })
      .toMatch(
        /^blob:http:\/\/localhost:\d+\/[0-9a-f-]{36}#nom=liste_de_comptage_CAMPING_CAR_DE_L_ODON\.pdf$/,
      );
    await expect(cadre(page)).toHaveCount(0);

    // Constat qui justifie le cadre sous Chromium : sa visionneuse ignore le fragment et la
    // métadonnée Title, et nomme le téléchargement d'après l'UUID de l'URL blob.
    await expect.poll(() => visionneuse(onglet) !== undefined).toBe(true);
    const telechargement = onglet.waitForEvent('download');
    await visionneuse(onglet)!.locator('#save').click();
    expect((await telechargement).suggestedFilename()).toMatch(UUID_PDF);
    await onglet.close();
  });

  test('visionneuse PDF désactivée : Imprimer enregistre le PDF sous son nom', async ({
    page,
    context,
  }) => {
    await desactiverVisionneusePdf(page);
    await page.goto('/ecarts');
    await deposerParBouton(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toBeVisible();
    let onglets = 0;
    context.on('page', () => onglets++);
    const attente = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Imprimer' }).click();
    const telechargement = await attente;
    expect(telechargement.suggestedFilename()).toBe('liste_de_comptage_CAMPING_CAR_DE_L_ODON.pdf');
    const octets = readFileSync(await telechargement.path());
    const document = await PDFDocument.load(octets, { updateMetadata: false });
    expect(document.getTitle()).toBe('liste_de_comptage_CAMPING_CAR_DE_L_ODON');
    expect(onglets).toBe(0);
    await expect(cadre(page)).toHaveCount(0);
  });

  test('cadre qui refuse l’impression → « impressionImpossible », Télécharger reste possible', async ({
    page,
  }) => {
    // print() du cadre qui lève une exception (cas d'un navigateur qui refuserait l'accès).
    await page.addInitScript(() => {
      Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get: () => null });
    });
    await page.goto('/ecarts');
    await deposerParBouton(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toBeVisible();
    const titreSite = await page.title();
    await page.getByRole('button', { name: 'Imprimer' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: MESSAGES.impressionImpossible }),
    ).toBeVisible();
    await expect(cadre(page)).toHaveCount(0);
    await expect(page).toHaveTitle(titreSite);
    surveillance.erreursConsole = surveillance.erreursConsole.filter(
      (e) => !e.includes('ErreurImpression'),
    );
    const attente = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Télécharger la liste de comptage' }).click();
    await attente;
  });
});
