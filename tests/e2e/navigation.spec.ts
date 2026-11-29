/**
 * Demande 2 — barre de navigation entre les deux outils (présente sur toutes les pages) :
 * liens, page active (aria-current), clavier, titres propres à chaque page, aucun appel réseau.
 */
import { expect, test, type Page } from '@playwright/test';
import { capturer, surveiller, type Surveillance } from './outils';

const ECARTS = 'Liste des écarts → Liste de comptage';
const TRI = 'Trier la liste des pièces non comptées';

const navigation = (page: Page) => page.getByRole('navigation', { name: 'Outils' });
const lien = (page: Page, nom: string) => navigation(page).getByRole('link', { name: nom });

async function verifierActif(page: Page, actif: string, inactif: string): Promise<void> {
  await expect(lien(page, actif)).toHaveAttribute('aria-current', 'page');
  await expect(lien(page, inactif)).not.toHaveAttribute('aria-current');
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

  test('deux onglets ; la page courante est mise en évidence ; navigation à la souris', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(navigation(page).getByRole('link')).toHaveText([ECARTS, TRI]);
    await verifierActif(page, ECARTS, TRI);
    await expect(page.getByRole('heading', { level: 1, name: 'Liste de comptage' })).toBeVisible();

    await lien(page, TRI).click();
    await expect(page).toHaveURL(/\/tri-liste$/);
    await expect(page.getByRole('heading', { level: 1, name: TRI })).toBeVisible();
    await expect(page).toHaveTitle(TRI);
    await verifierActif(page, TRI, ECARTS);
    await expect(page.getByText(/il n’est envoyé nulle part/)).toBeVisible();

    await lien(page, ECARTS).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Liste de comptage' })).toBeVisible();
    await verifierActif(page, ECARTS, TRI);
  });

  test('libellés longs : la barre tient sur une ligne dès 1024 px, sans défilement horizontal', async ({
    page,
  }) => {
    for (const largeur of [1024, 1280]) {
      await page.setViewportSize({ width: largeur, height: 800 });
      await page.goto('/');
      const mesure = await navigation(page).evaluate((nav) => {
        const liens = [...nav.querySelectorAll('a')];
        // Nombre de lignes du texte de chaque onglet : sommets distincts des boîtes du texte.
        const lignes = (a: HTMLAnchorElement) => {
          const texte = [...a.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
          if (texte === undefined) return 0;
          const plage = document.createRange();
          plage.selectNodeContents(texte);
          return new Set([...plage.getClientRects()].map((r) => Math.round(r.top))).size;
        };
        return {
          lignesParLien: liens.map(lignes),
          droite: Math.max(...liens.map((a) => a.getBoundingClientRect().right)),
          largeurPage: document.documentElement.scrollWidth,
        };
      });
      expect(mesure.lignesParLien).toEqual([1, 1]);
      expect(mesure.droite).toBeLessThanOrEqual(largeur);
      expect(mesure.largeurPage).toBe(largeur);
    }
  });

  test('textes à l’infinitif : aucun verbe à la 2e personne du pluriel, ni « vous / votre »', async ({
    page,
  }) => {
    const deuxiemePersonne = /\p{L}{2,}ez\b|\b(?:vous|votre|vos)\b/iu;
    for (const chemin of ['/', '/tri-liste']) {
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
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/tri-liste$/);
    await verifierActif(page, TRI, ECARTS);
    // La barre fait partie de la coque commune : le focus reste sur le lien activé, et la
    // tabulation suivante atteint directement le dépôt de la nouvelle page.
    await expect(lien(page, TRI)).toBeFocused();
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
    await verifierActif(page, ECARTS, TRI);
  });

  test('accès direct à /tri-liste : en-têtes de sécurité, onglet actif, dépôt propre à la page', async ({
    page,
  }, info) => {
    const reponse = await page.goto('/tri-liste');
    expect(reponse?.headers()['content-security-policy']).toContain("object-src 'none'");
    expect(reponse?.headers()['x-robots-tag']).toContain('noindex');
    await verifierActif(page, TRI, ECARTS);
    await expect(page.getByText('Glisser-déposer ici la « Liste de comptage »')).toBeVisible();
    await expect(page.getByLabel('Fichier PDF « Liste de comptage »')).toHaveAttribute(
      'accept',
      'application/pdf',
    );
    await capturer(page, 'tri-accueil', info.project.use.viewport?.width ?? 0);
  });
});
