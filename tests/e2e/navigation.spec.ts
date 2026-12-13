/**
 * Demandes 2 à 4 — barre de navigation en parcours de 4 étapes (« stepper », présente sur
 * toutes les pages) : pastilles numérotées 1-2-3-4 et connecteurs, noms accessibles « Étape N :
 * <libellé> », étape active (aria-current), navigation libre, clavier, titres propres à chaque
 * page, libellés jamais tronqués de 1024 px à 4K, aucun appel réseau.
 */
import { expect, test, type Page } from '@playwright/test';
import { capturer, surveiller, type Surveillance } from './outils';

const ECARTS = 'Liste des écarts → Liste de comptage N°2';
const TRI = 'Trier la liste des pièces non comptées';
const N3 = 'Liste des écarts N°2 → Liste de comptage N°3';
const CONTROLE = 'Contrôle du stock après inventaire';
const ONGLETS = [TRI, ECARTS, N3, CONTROLE];
/** Libellés visibles sous 1536 px (extraits des titres complets) et à partir de 1536 px. */
const VISIBLES_ETROIT = [
  TRI,
  'Écarts → Liste de comptage N°2',
  'Écarts N°2 → Liste de comptage N°3',
  'Contrôle du stock',
];

/** Nom accessible complet d'un lien d'étape : « Étape N : <libellé> ». */
const nomEtape = (libelle: string) => `Étape ${ONGLETS.indexOf(libelle) + 1} : ${libelle}`;

const navigation = (page: Page) => page.getByRole('navigation', { name: 'Étapes du parcours' });
const lien = (page: Page, libelle: string) =>
  navigation(page).getByRole('link', { name: nomEtape(libelle), exact: true });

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

  test('quatre étapes numérotées dans l’ordre ; l’étape courante est mise en évidence ; navigation libre à la souris', async ({
    page,
  }) => {
    await page.goto('/ecarts');
    // Liste ordonnée de 4 étapes ; noms accessibles « Étape N : <libellé> », dans l'ordre.
    await expect(navigation(page).getByRole('list')).toHaveCount(1);
    // Les traits entre étapes sont des <li aria-hidden> : seules les étapes comptent.
    expect(await navigation(page).locator('ol > li:not([aria-hidden])').count()).toBe(4);
    const liens = navigation(page).getByRole('link');
    await expect(liens).toHaveCount(4);
    for (const [i, onglet] of ONGLETS.entries()) {
      await expect(liens.nth(i)).toHaveAccessibleName(nomEtape(onglet));
    }
    // Pastilles visibles 1 à 4 (décoratives : aria-hidden) et 3 connecteurs entre elles.
    await expect(navigation(page).locator('a > span[aria-hidden="true"]')).toHaveText([
      '1',
      '2',
      '3',
      '4',
    ]);
    await expect(navigation(page).locator('[data-connecteur-etapes]')).toHaveCount(3);
    await verifierActif(page, ECARTS);
    await expect(page.getByText('Étape 2 · Écarts d’inventaire')).toBeVisible();
    // Étape active : pastille pleine --primary (#007979), chiffre blanc ; les autres non remplies.
    const fondPastilles = await navigation(page)
      .locator('a > span[aria-hidden="true"]')
      .evaluateAll((pastilles) => pastilles.map((p) => getComputedStyle(p).backgroundColor));
    expect(fondPastilles[1]).toBe('rgb(0, 121, 121)');
    expect([fondPastilles[0], ...fondPastilles.slice(2)]).toEqual([
      'rgba(0, 0, 0, 0)',
      'rgba(0, 0, 0, 0)',
      'rgba(0, 0, 0, 0)',
    ]);

    // Navigation libre : l'étape 3 est accessible directement depuis l'étape 2.
    await lien(page, N3).click();
    await expect(page).toHaveURL(/\/ecarts-n2$/);
    await verifierActif(page, N3);
    await lien(page, ECARTS).click();
    await expect(page).toHaveURL(/\/ecarts$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Liste de comptage' })).toBeVisible();

    await lien(page, TRI).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1, name: TRI })).toBeVisible();
    await expect(page).toHaveTitle(TRI);
    await verifierActif(page, TRI);
    await expect(page.getByText('Étape 1 · Tri par casier')).toBeVisible();
    await expect(page.getByText(/il n’est envoyé nulle part/)).toBeVisible();

    await lien(page, N3).click();
    await expect(page).toHaveURL(/\/ecarts-n2$/);
    await expect(page.getByRole('heading', { level: 1, name: N3 })).toBeVisible();
    await expect(page).toHaveTitle(N3);
    await verifierActif(page, N3);
    await expect(page.getByText('Étape 3 · Écarts N°2')).toBeVisible();

    await lien(page, CONTROLE).click();
    await expect(page).toHaveURL(/\/controle-stock$/);
    await expect(page.getByRole('heading', { level: 1, name: CONTROLE })).toBeVisible();
    await expect(page).toHaveTitle(CONTROLE);
    await verifierActif(page, CONTROLE);
    await expect(page.getByText('Étape 4 · Contrôle du stock')).toBeVisible();

    await lien(page, ECARTS).click();
    await expect(page).toHaveURL(/\/ecarts$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Liste de comptage' })).toBeVisible();
    await verifierActif(page, ECARTS);
  });

  test('libellés longs : chaque titre sur une seule ligne, jamais tronqué ni superposé, de 1024 px à 4K', async ({
    page,
  }) => {
    const LARGEURS = [1024, 1100, 1280, 1366, 1440, 1536, 1920, 2560, 3840] as const;
    for (const largeur of LARGEURS) {
      await page.setViewportSize({ width: largeur, height: 800 });
      await page.goto('/controle-stock');
      const mesure = await page.evaluate(() => {
        const nav = document.querySelector('nav[aria-label="Étapes du parcours"]');
        const liens = [...(nav?.querySelectorAll('a') ?? [])];
        // Nombre de lignes du texte de chaque onglet : sommets distincts des boîtes du texte.
        const lignes = (a: HTMLAnchorElement) => {
          const libelle = a.querySelector('[data-libelle-etape]');
          if (libelle === null) return 0;
          const plage = document.createRange();
          plage.selectNodeContents(libelle);
          const boites = [...plage.getClientRects()].filter((r) => r.width > 0 && r.height > 4);
          return new Set(boites.map((r) => Math.round(r.top))).size;
        };
        // Texte visible coupé : contenu plus large que la boîte (débordement masqué ou ellipse).
        // Le préfixe « Étape N : » réservé aux lecteurs d'écran (.sr-only, 1 px) est exclu.
        const tronque = (a: HTMLAnchorElement) =>
          [...a.querySelectorAll('span:not(.sr-only)')].some(
            (s) => s.scrollWidth > s.clientWidth + 1,
          );
        const boites = liens.map((a) => a.getBoundingClientRect());
        // Pastilles : rondes (24 × 24), centrées verticalement sur leur lien.
        const pastilles = liens.map((a) => {
          const p = a.querySelector('span[aria-hidden="true"]')?.getBoundingClientRect();
          const l = a.getBoundingClientRect();
          return p === undefined
            ? false
            : Math.round(p.width) === 24 &&
                Math.round(p.height) === 24 &&
                Math.abs(p.top + p.height / 2 - (l.top + l.height / 2)) <= 1;
        });
        // Connecteurs : visibles, entre la fin d'une étape et le début de la suivante.
        const connecteurs = [...(nav?.querySelectorAll('[data-connecteur-etapes]') ?? [])].map(
          (c, i) => {
            const r = c.getBoundingClientRect();
            return (
              r.width >= 8 &&
              r.left >= (boites[i]?.right ?? 0) &&
              r.right <= (boites[i + 1]?.left ?? 0)
            );
          },
        );
        const nom = document.querySelector('header, .sticky')?.querySelector('span.text-sm');
        return {
          visibles: liens.map(
            (a) => (a.querySelector('[data-libelle-etape]') as HTMLElement | null)?.innerText ?? '',
          ),
          taillePolice: getComputedStyle(liens[0] ?? document.body).fontSize,
          lignesParLien: liens.map(lignes),
          pastilles,
          connecteurs,
          hauteurBarre: nav?.closest('.sticky')?.getBoundingClientRect().height ?? 0,
          tronques: liens.filter(tronque).length,
          // Chevauchement : chaque onglet commence après la fin du précédent.
          chevauchements: boites.slice(1).filter((b, i) => b.left < (boites[i]?.right ?? 0)).length,
          hautNav: Math.min(...boites.map((b) => b.top)),
          basNomApplication: nom?.getBoundingClientRect().bottom ?? 0,
          droite: Math.max(...boites.map((b) => b.right)),
          largeurPage: document.documentElement.scrollWidth,
        };
      });
      expect(mesure.lignesParLien, `${largeur} px`).toEqual([1, 1, 1, 1]);
      // Titres complets à partir de 1536 px ; libellés courts en dessous ; jamais sous 12,5 px.
      expect(mesure.visibles, `${largeur} px : libellés`).toEqual(
        largeur >= 1536 ? ONGLETS : VISIBLES_ETROIT,
      );
      expect(parseFloat(mesure.taillePolice), `${largeur} px : taille`).toBeGreaterThanOrEqual(
        12.5,
      );
      expect(mesure.tronques, `${largeur} px`).toBe(0);
      expect(mesure.pastilles, `${largeur} px : pastilles`).toEqual([true, true, true, true]);
      expect(mesure.connecteurs, `${largeur} px : connecteurs`).toEqual([true, true, true]);
      // Hauteur fixe de la barre (--hauteur-navbar) : rangée logo 56 px + rangée des étapes 48 px + bordures.
      expect(Math.round(mesure.hauteurBarre), `${largeur} px : hauteur`).toBe(106);
      expect(mesure.chevauchements, `${largeur} px`).toBe(0);
      // Les étapes ont leur propre rangée, sous le logo et le nom de l'application.
      expect(mesure.hautNav, `${largeur} px`).toBeGreaterThan(mesure.basNomApplication);
      expect(mesure.droite).toBeLessThanOrEqual(largeur);
      expect(mesure.largeurPage).toBe(largeur);
    }
  });

  test('textes à l’infinitif : aucun verbe à la 2e personne du pluriel, ni « vous / votre »', async ({
    page,
  }) => {
    const deuxiemePersonne = /\p{L}{2,}ez\b|\b(?:vous|votre|vos)\b/iu;
    for (const chemin of ['/', '/', '/ecarts-n2', '/controle-stock']) {
      await page.goto(chemin);
      await expect(page.getByText(/^Glisser-déposer ici/)).toBeVisible();
      expect(await page.locator('body').innerText()).not.toMatch(deuxiemePersonne);
    }
  });

  test('accessible au clavier : Tab sur les liens, Entrée pour changer de page', async ({
    page,
  }) => {
    await page.goto('/ecarts');
    // Lien d'évitement d'abord (visible au focus), puis le logo (retour à l'accueil).
    await page.keyboard.press('Tab');
    const evitement = page.getByRole('link', { name: 'Aller au contenu' });
    await expect(evitement).toBeFocused();
    await expect(evitement).toBeInViewport();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Gueudet' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(lien(page, TRI)).toBeFocused();
    // Focus visible : anneau menthe de 2 px autour de l'étape focalisée.
    await expect(lien(page, TRI)).toHaveCSS('outline-style', 'solid');
    await expect(lien(page, TRI)).toHaveCSS('outline-color', 'rgb(104, 200, 177)');
    await page.keyboard.press('Tab');
    await expect(lien(page, ECARTS)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(lien(page, N3)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(lien(page, TRI)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/$/);
    await verifierActif(page, TRI);
    // La barre fait partie de la coque commune : le focus reste sur le lien activé, et les
    // tabulations suivantes atteignent le dernier onglet puis le dépôt de la nouvelle page.
    await expect(lien(page, TRI)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(lien(page, ECARTS)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(lien(page, N3)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(lien(page, CONTROLE)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Choisir un fichier' })).toBeFocused();
  });

  test('lien d’évitement : Entrée amène au contenu ; le logo ramène à l’accueil', async ({
    page,
  }) => {
    await page.goto('/ecarts');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Choisir un fichier' })).toBeFocused();

    // Le logo ramène à l'accueil, qui est l'étape 1 (tri de la liste).
    await page.getByRole('link', { name: 'Gueudet' }).click();
    await expect(page).toHaveURL(/\/$/);
    await verifierActif(page, TRI);
  });

  test('accès direct à l’accueil (étape 1, tri) : en-têtes de sécurité, onglet actif, dépôt propre à la page', async ({
    page,
  }, info) => {
    const reponse = await page.goto('/');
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
    await page.goto('/ecarts');
    for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
    await expect(lien(page, N3)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/ecarts-n2$/);
    await verifierActif(page, N3);
    await expect(lien(page, N3)).toBeFocused();
    // Le 4e onglet (contrôle du stock), puis le dépôt de la page.
    await page.keyboard.press('Tab');
    await expect(lien(page, CONTROLE)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Choisir un fichier' })).toBeFocused();
    await expect(
      page.getByText('Glisser-déposer ici l’état « Ecarts d’inventaire » du 2ᵉ comptage'),
    ).toBeVisible();
  });
});
