import { readFileSync } from 'node:fs';
import { expect, test, type FileChooser } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { JEU_ECARTS } from '../../lib/generation/gabarit';
import { MESSAGES } from '../../lib/messages';
import {
  capturer,
  deposerParBouton,
  deposerParGlisser,
  fixture,
  recommencer,
  surveiller,
  verifierFeuillesParZone,
  type Surveillance,
} from './outils';

test.describe('parcours complet', () => {
  let surveillance: Surveillance;

  test.beforeEach(async ({ page, baseURL }) => {
    surveillance = surveiller(page, new URL(baseURL ?? '').origin);
    const reponse = await page.goto('/ecarts');
    expect(reponse?.headers()['x-robots-tag']).toContain('noindex');
    expect(reponse?.headers()['content-security-policy']).toContain("object-src 'none'");
  });

  test.afterEach(() => {
    expect(surveillance.requetesInterdites, 'requêtes réseau interdites').toEqual([]);
    expect(surveillance.erreursConsole, 'erreurs console').toEqual([]);
  });

  test('accueil en français, dépôt accessible au clavier', async ({ page }, info) => {
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.getByRole('heading', { level: 1, name: 'Liste de comptage' })).toBeVisible();
    await expect(
      page.getByText('Le fichier est traité sur cet ordinateur, il n’est envoyé nulle part.'),
    ).toBeVisible();
    await expect(page.locator('input[type="file"]')).toHaveAttribute('accept', 'application/pdf');

    // Ordre de tabulation : lien d'évitement, logo, les 4 étapes de la barre, puis le dépôt.
    for (let i = 0; i < 7; i++) await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Choisir un fichier' })).toBeFocused();
    // Réessai : avant l'hydratation de React, Entrée n'ouvre pas encore le sélecteur.
    let selecteur: FileChooser | undefined;
    await expect(async () => {
      const attente = page.waitForEvent('filechooser', { timeout: 1_000 });
      await page.keyboard.press('Enter');
      selecteur = await attente;
    }).toPass({ timeout: 10_000 });
    await selecteur?.setFiles(fixture('exemple3.pdf'));
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '38 articles · 5 sans casier · 4 pages',
    );
    await recommencer(page);
    await capturer(page, 'accueil', info.project.use.viewport?.width ?? 0);
  });

  test('exemple3 puis exemple1 : récapitulatif, aperçu et téléchargement', async ({
    page,
  }, info) => {
    // exemple3 par glisser-déposer.
    await deposerParGlisser(page, 'exemple3.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '38 articles · 5 sans casier · 4 pages',
    );
    await expect(page.getByTestId('date-inventaire')).toHaveText('14/09/2026 à 07:32');
    await expect(page.getByTestId('site')).toHaveText("CAMPING CAR DE L'ODON");
    await expect(page.getByTestId('valeur-ecarts')).toHaveText('42,32');
    const apercu = page.getByRole('region', { name: 'Aperçu de la liste de comptage' });
    // Qté compt retirée de l'onglet 1 (décision du 30/11/2026) : … Casier · PMP.
    await expect(apercu.getByRole('columnheader', { name: 'Qté compt' })).toHaveCount(0);
    await expect(apercu.getByRole('columnheader', { name: 'PMP' })).toBeVisible();
    await expect(apercu.getByTestId('apercu-valeur-ecarts')).toHaveText(
      /Valeur des écarts\s*42,32/,
    );
    // 38 lignes, la 6e en A02A00 (5 sans casier en tête) ; un repère « Page n · zone » par feuille.
    const lignesApercu = apercu.locator('tbody tr:not([aria-hidden])');
    await expect(lignesApercu).toHaveCount(38);
    await expect(lignesApercu.nth(0)).toContainText('55560000');
    await expect(lignesApercu.nth(5)).toContainText('A02A00');
    await expect(apercu.getByTestId('repere-page')).toHaveText([
      'Page 1 · Sans casier',
      'Page 2 · Zone A',
      'Page 3 · Zone V',
      'Page 4 · Zone Z',
    ]);
    const ligne330058 = lignesApercu.filter({ hasText: '330058' });
    // N° · Fournis. · Constr. · Référence · Désignation · Casier · PMP : 7 cellules.
    await expect(ligne330058.locator('td')).toHaveCount(7);
    await expect(ligne330058.locator('td').nth(5)).toHaveText('A02B00');
    await expect(ligne330058.locator('td').nth(6)).toHaveText('10,60');
    await expect(ligne330058).not.toContainText('3,00'); // sa Qté compt, plus affichée
    await expect(lignesApercu.filter({ hasText: 'A0007796' }).locator('td').nth(6)).toHaveText(
      '8,31',
    );

    const telechargement3 = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Télécharger la liste de comptage' }).click();
    const fichier3 = await telechargement3;
    expect(fichier3.suggestedFilename()).toBe('liste_de_comptage_CAMPING_CAR_DE_L_ODON.pdf');
    const octets3 = new Uint8Array(readFileSync(await fichier3.path()));
    expect(Buffer.from(octets3.subarray(0, 5)).toString('latin1')).toBe('%PDF-');
    // Une feuille par zone, « Zone X » imprimé sur chacune (décision du 03/12/2026).
    await verifierFeuillesParZone(octets3, JEU_ECARTS, [
      'Sans casier:5',
      'Zone A:14',
      'Zone V:2',
      'Zone Z:17',
    ]);

    // exemple1 (23 pages, 24 pages en sortie : une zone par feuille) par le bouton.
    await recommencer(page);
    await deposerParBouton(page, 'exemple1.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '646 articles · 202 sans casier · 24 pages',
      {
        timeout: 20_000,
      },
    );
    await expect(page.getByTestId('site')).toHaveText('AMIENS - DURY');
    await expect(page.getByTestId('valeur-ecarts')).toHaveText('-37 087,00');
    await expect(page.getByText(/taille réelle/)).toBeVisible();

    // En-tête collant : visible après défilement jusqu'à la 200e ligne (défilement interne de
    // l'aperçu sur écran haut, de la page entière sur écran bas, design-system §7).
    const apercu1 = page.getByRole('region', { name: 'Aperçu de la liste de comptage' });
    await apercu1.locator('tbody tr').nth(200).scrollIntoViewIfNeeded();
    await expect(apercu1.locator('tbody tr').nth(200)).toBeInViewport();
    await expect(apercu1.getByRole('columnheader', { name: 'Référence' })).toBeInViewport();
    await apercu1.evaluate((el) => {
      el.scrollTo(0, 0);
      window.scrollTo(0, 0);
    });
    await capturer(page, 'succes-exemple1', info.project.use.viewport?.width ?? 0);

    const telechargement1 = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Télécharger la liste de comptage' }).click();
    const fichier1 = await telechargement1;
    expect(fichier1.suggestedFilename()).toBe('liste_de_comptage_AMIENS_DURY.pdf');
    const octets1 = readFileSync(await fichier1.path());
    expect(octets1.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const document1 = await PDFDocument.load(octets1, { updateMetadata: false });
    expect(document1.getPageCount()).toBe(24);
    expect(document1.getTitle()).toBe('liste_de_comptage_AMIENS_DURY');
    await verifierFeuillesParZone(new Uint8Array(octets1), JEU_ECARTS, [
      ...Array.from({ length: 5 }, () => 'Sans casier:40'),
      'Sans casier:2',
      ...Array.from({ length: 4 }, () => 'Zone B:40'),
      'Zone B:10',
      'Zone C:1',
      'Zone D:7',
      'Zone E:36',
      'Zone F:1',
      'Zone G:6',
      'Zone V:19',
      'Zone W:1',
      ...Array.from({ length: 5 }, () => 'Zone Z:40'),
      'Zone Z:3',
    ]);
  });

  test('erreurs : PDF qui n’est pas un état, fichier texte, plusieurs fichiers', async ({
    page,
  }, info) => {
    await deposerParBouton(page, 'modele.pdf');
    // Le routeur Next.js a sa propre région role="alert" (vide) : on cible notre encadré.
    const alerte = page.getByRole('alert').filter({ hasText: "n'est pas un état" });
    await expect(alerte).toBeVisible();
    await expect(alerte).toContainText(MESSAGES.pasEtatEcarts);
    await expect(page.getByRole('button', { name: /Télécharger/ })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Fichier refusé' })).toBeFocused();
    await capturer(page, 'erreur', info.project.use.viewport?.width ?? 0);

    await recommencer(page);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Ceci n’est pas un PDF.'),
    });
    await expect(page.getByRole('alert').filter({ hasText: MESSAGES.pasUnPdf })).toBeVisible();

    await recommencer(page);
    await deposerParGlisser(page, 'exemple3.pdf', 'exemple2.pdf');
    await expect(page.getByRole('alert').filter({ hasText: MESSAGES.unSeulFichier })).toBeVisible();
  });
});
