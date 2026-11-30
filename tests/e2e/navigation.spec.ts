/**
 * Demandes 2 et 3 — barre de navigation entre les trois outils (présente sur toutes les pages) :
 * liens, page active (aria-current), clavier, titres propres à chaque page, libellés jamais
 * tronqués de 1024 px à 4K, aucun appel réseau.
 */
import { expect, test, type Page } from '@playwright/test';
import { capturer, surveiller, type Surveillance } from './outils';

const ECARTS = 'Liste des écarts → Liste de comptage';
const TRI = 'Trier la liste des pièces non comptées';
const N3 = 'Liste des écarts N°2 → Liste de comptage N°3';
const ONGLETS = [ECARTS, TRI, N3];

const navigation = (page: Page) => page.getByRole('navigation', { name: 'Outils' });
const lien = (page: Page, nom: string) => navigation(page).getByRole('link', { name: nom });

/** Un seul onglet porte aria-current="page" : celui de la page affichée. */
async function verifierActif(page: Page, actif: string): Promise<void> {
  for (const onglet of ONGLETS) {
    if (onglet === actif) await expect(lien(page, onglet)).toHaveAttribute('aria-current', 'page');
    else await expect(lien(page, onglet)).not.toHaveAttribute('aria-current');
  }
}

test.describe('barre de navigation', () => {
  let surveillance: Surveillance;

  test.beforeEach(async ({ page, baseURL }) => {
    surveillance = surveiller(page, new URL(baseURL ?? '').origin);
  });

  test.afterEach(() => {
    expect(surveillance.requetesInterdites, 'requêtes réseau interdites').toEqual([]);
    expect(surveillance.erreursConsole, 'erreurs console').toEqual([]);
  });

  test('trois onglets ; la page courante est mise en évidence ; navigation à la souris', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(navigation(page).getByRole('link')).toHaveText(ONGLETS);
    await verifierActif(page, ECARTS);
    await expect(page.getByRole('heading', { level: 1, name: 'Liste de comptage' })).toBeVisible();

    await lien(page, TRI).click();
    await expect(page).toHaveURL(/\/tri-liste$/);
    await expect(page.getByRole('heading', { level: 1, name: TRI })).toBeVisible();
    await expect(page).toHaveTitle(TRI);
    await verifierActif(page, TRI);
    await expect(page.getByText(/il n’est envoyé nulle part/)).toBeVisible();

    await lien(page, N3).click();
    await expect(page).toHaveURL(/\/ecarts-n2$/);
    await expect(page.getByRole('heading', { level: 1, name: N3 })).toBeVisible();
    await expect(page).toHaveTitle(N3);
    await verifierActif(page, N3);
    await expect(page.getByText('Outil 3 · Écarts N°2')).toBeVisible();

    await lien(page, ECARTS).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Liste de comptage' })).toBeVisible();
    await verifierActif(page, ECARTS);
  });

  test('libellés longs : jamais tronqués ni superposés, 2 lignes sous 1536 px, 1 au-delà, de 1024 px à 4K', async ({
    page,
  }) => {
    const LARGEURS: readonly [number, number][] = [
      [1024, 2],
      [1280, 2],
      [1440, 2],
      [1535, 2],
      [1536, 1],
      [1920, 1],
      [2560, 1],
      [3840, 1],
    ];
    for (const [largeur, lignesAttendues] of LARGEURS) {
      await page.setViewportSize({ width: largeur, height: 800 });
      await page.goto('/ecarts-n2');
      const mesure = await page.evaluate(() => {
        const nav = document.querySelector('nav[aria-label="Outils"]');
        const liens = [...(nav?.querySelectorAll('a') ?? [])];
        // Nombre de lignes du texte de chaque onglet : sommets distincts des boîtes du texte.
        const lignes = (a: HTMLAnchorElement) => {
          const libelle = a.querySelector(':scope > span');
          if (libelle === null) return 0;
          const plage = document.createRange();
          plage.selectNodeContents(libelle);
          const boites = [...plage.getClientRects()].filter((r) => r.width > 0 && r.height > 4);
          return new Set(boites.map((r) => Math.round(r.top))).size;
        };
        // Texte coupé : contenu plus large que la boîte (débordement masqué ou ellipse).
        const tronque = (a: HTMLAnchorElement) =>
          [...a.querySelectorAll('span')].some((s) => s.scrollWidth > s.clientWidth + 1);
        const boites = liens.map((a) => a.getBoundingClientRect());
        const nom = document.querySelector('header, .sticky')?.querySelector('span.text-sm');
        return {
          lignesParLien: liens.map(lignes),
          tronques: liens.filter(tronque).length,
          // Chevauchement : chaque onglet commence après la fin du précédent.
          chevauchements: boites.slice(1).filter((b, i) => b.left < (boites[i]?.right ?? 0)).length,
          gaucheNav: Math.min(...boites.map((b) => b.left)),
          droiteNomApplication: nom?.getBoundingClientRect().right ?? 0,
          droite: Math.max(...boites.map((b) => b.right)),
          largeurPage: document.documentElement.scrollWidth,
        };
      });
      expect(mesure.lignesParLien, `${largeur} px`).toEqual([
        lignesAttendues,
        lignesAttendues,
        lignesAttendues,
      ]);
      expect(mesure.tronques, `${largeur} px`).toBe(0);
      expect(mesure.chevauchements, `${largeur} px`).toBe(0);
      expect(mesure.gaucheNav, `${largeur} px`).toBeGreaterThan(mesure.droiteNomApplication);
      expect(mesure.droite).toBeLessThanOrEqual(largeur);
      expect(mesure.largeurPage).toBe(largeur);
    }
  });

  test('textes à l’infinitif : aucun verbe à la 2e personne du pluriel, ni « vous / votre »', async ({
    page,
  }) => {
    const deuxiemePersonne = /\p{L}{2,}ez\b|\b(?:vous|votre|vos)\b/iu;
    for (const chemin of ['/', '/tri-liste', '/ecarts-n2']) {
      await page.goto(chemin);
      await expect(page.getByText(/^Glisser-déposer ici/)).toBeVisible();
      expect(await page.locator('body').innerText()).not.toMatch(deuxiemePersonne);
    }
  });

  test('accessible au clavier : Tab sur les liens, Entrée pour changer de page', async ({
    page,
  }) => {
    await page.goto('/');
    // Lien d'évitement d'abord (visible au focus), puis le logo (retour à l'accueil).
    await page.keyboard.press('Tab');
    const evitement = page.getByRole('link', { name: 'Aller au contenu' });
    await expect(evitement).toBeFocused();
    await expect(evitement).toBeInViewport();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Gueudet' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(lien(page, ECARTS)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(lien(page, TRI)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(lien(page, N3)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(lien(page, TRI)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/tri-liste$/);
    await verifierActif(page, TRI);
    // La barre fait partie de la coque commune : le focus reste sur le lien activé, et les
    // tabulations suivantes atteignent le dernier onglet puis le dépôt de la nouvelle page.
    await expect(lien(page, TRI)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(lien(page, N3)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Choisir un fichier' })).toBeFocused();
  });

  test('lien d’évitement : Entrée amène au contenu ; le logo ramène à l’accueil', async ({
    page,
  }) => {
    await page.goto('/tri-liste');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Choisir un fichier' })).toBeFocused();

    await page.getByRole('link', { name: 'Gueudet' }).click();
    await expect(page).toHaveURL(/\/$/);
    await verifierActif(page, ECARTS);
  });

  test('accès direct à /tri-liste : en-têtes de sécurité, onglet actif, dépôt propre à la page', async ({
    page,
  }, info) => {
    const reponse = await page.goto('/tri-liste');
    expect(reponse?.headers()['content-security-policy']).toContain("object-src 'none'");
    expect(reponse?.headers()['x-robots-tag']).toContain('noindex');
    await verifierActif(page, TRI);
    await expect(page.getByText('Glisser-déposer ici la « Liste de comptage »')).toBeVisible();
    await expect(page.getByLabel('Fichier PDF « Liste de comptage »')).toHaveAttribute(
      'accept',
      'application/pdf',
    );
    await capturer(page, 'tri-accueil', info.project.use.viewport?.width ?? 0);
  });

  test('page 3 au clavier : Entrée sur le 3e onglet, aria-current, puis le dépôt', async ({
    page,
  }) => {
    await page.goto('/');
    for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
    await expect(lien(page, N3)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/ecarts-n2$/);
    await verifierActif(page, N3);
    await expect(lien(page, N3)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Choisir un fichier' })).toBeFocused();
    await expect(
      page.getByText('Glisser-déposer ici l’état « Ecarts d’inventaire » du 2ᵉ comptage'),
    ).toBeVisible();
  });
});
