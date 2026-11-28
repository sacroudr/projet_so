/**
 * Demande 2 — page « Trier une liste de comptage » : parcours complet sur la petite liste
 * mélangée (2 pages, fabriquée à partir du modèle DBS), liste complète de 28 pages, dépôts
 * croisés (mauvais fichier sur chaque page, avec renvoi vers le bon onglet), ligne illisible,
 * aucun envoi réseau. Captures relues : ../sorties/apercus/ui-tri-*.png.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import type { EnTeteListe, LigneListe } from '../../lib/domain/types';
import { JEU_MODELE_DBS } from '../../lib/generation/gabarit';
import { genererListeDbs } from '../../lib/generation/genererListeTriee';
import { MESSAGES, RENVOIS } from '../../lib/messages';
import {
  capturer,
  deposerParBouton,
  deposerParGlisser,
  recommencer,
  surveiller,
  type Surveillance,
} from './outils';

const racine = fileURLToPath(new URL('../../', import.meta.url));
const apercu = (page: Page) => page.getByRole('region', { name: 'Aperçu de la liste triée' });
const largeur = (info: { project: { use: { viewport?: { width: number } | null } } }) =>
  info.project.use.viewport?.width ?? 0;

test.describe('trier une liste de comptage', () => {
  let surveillance: Surveillance;

  test.beforeEach(async ({ page, baseURL }) => {
    surveillance = surveiller(page, new URL(baseURL ?? '').origin);
    await page.goto('/tri-liste');
  });

  test.afterEach(() => {
    expect(surveillance.requetesInterdites, 'requêtes réseau interdites').toEqual([]);
    expect(surveillance.erreursConsole, 'erreurs console').toEqual([]);
  });

  test('petite liste mélangée : récapitulatif, aperçu trié sans Qté théo., téléchargement', async ({
    page,
  }, info) => {
    await deposerParGlisser(page, 'liste_melangee_2p.pdf');
    await expect(page.getByRole('heading', { name: 'Liste triée prête' })).toBeFocused();
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '60 articles · 5 sans casier · 2 pages',
    );
    await expect(page.getByRole('status')).toContainText('Liste prête : 60 articles');
    await expect(page.getByTestId('date-inventaire')).toHaveText('20/11/2026 à 17:14');
    await expect(page.getByTestId('site')).toHaveText("CAMPING CAR DE L'ODON");
    await expect(page.getByTestId('listing')).toHaveText('1');

    const tableau = apercu(page);
    await expect(tableau.getByRole('columnheader')).toHaveText([
      'N°',
      'Fournis.',
      'Constr.',
      'Référence',
      'Désignation',
      'Casier',
      'Comptag',
      'PA',
    ]);
    const lignes = tableau.locator('tbody tr:not([aria-hidden])');
    await expect(lignes).toHaveCount(60);
    // 5 sans casier en tête, puis le casier « 0 », puis A02A00…
    for (let i = 0; i < 5; i++) await expect(lignes.nth(i).locator('td').nth(5)).toHaveText('');
    await expect(lignes.nth(5).locator('td').nth(5)).toHaveText('0');
    await expect(tableau.getByText('Page 2')).toBeVisible();
    await expect(lignes.filter({ hasText: 'A0020348' }).locator('td').nth(7)).toHaveText(
      '1 374,80',
    );
    await expect(lignes.filter({ hasText: 'A0020348' }).locator('td').nth(5)).toHaveText('B01A01');
    await capturer(page, 'tri-succes', largeur(info));

    const attente = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Télécharger la liste triée' }).click();
    const telechargement = await attente;
    expect(telechargement.suggestedFilename()).toBe(
      'liste_de_comptage_triee_CAMPING_CAR_DE_L_ODON.pdf',
    );
    const octets = readFileSync(await telechargement.path());
    expect(octets.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const document = await PDFDocument.load(octets, { updateMetadata: false });
    expect(document.getPageCount()).toBe(2);
    expect(document.getTitle()).toBe('liste_de_comptage_triee_CAMPING_CAR_DE_L_ODON');
    await expect(page.getByRole('button', { name: 'Imprimer' })).toBeEnabled();

    await recommencer(page);
    await expect(page.getByTestId('recapitulatif')).toHaveCount(0);
  });

  test('liste complète mélangée (28 pages) : 1 094 articles triés en moins de 10 s', async ({
    page,
  }) => {
    await deposerParBouton(page, 'liste_melangee.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '1094 articles · 19 sans casier · 28 pages',
      { timeout: 10_000 },
    );
    await expect(apercu(page).locator('tbody tr:not([aria-hidden])').last()).toContainText(
      'FP2026FR',
    );
  });

  test('dépôt croisé : un état « Ecarts d’inventaire » ici → refus et renvoi vers la page 1', async ({
    page,
  }, info) => {
    await deposerParBouton(page, 'exemple3.pdf');
    const alerte = page.getByRole('alert').filter({ hasText: MESSAGES.etatEcartsSurTri });
    await expect(alerte).toBeVisible();
    await expect(alerte).toContainText(RENVOIS.ecarts);
    await expect(page.getByRole('heading', { name: 'Fichier refusé' })).toBeFocused();
    await expect(page.getByRole('button', { name: /Télécharger/ })).toHaveCount(0);
    await capturer(page, 'tri-erreur', largeur(info));

    await page.getByRole('link', { name: 'Aller à « Écarts → Liste de comptage »' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('zone-depot')).toBeVisible();
  });

  test('dépôt croisé réciproque : une liste de comptage sur la page 1 → renvoi vers le tri', async ({
    page,
  }) => {
    await page.goto('/');
    await deposerParBouton(page, 'liste_melangee_2p.pdf');
    const alerte = page.getByRole('alert').filter({ hasText: MESSAGES.pasEtatEcarts });
    await expect(alerte).toBeVisible();
    await expect(alerte).toContainText(RENVOIS.triListe);
    await page.getByRole('link', { name: 'Aller à « Trier une liste de comptage »' }).click();
    await expect(page).toHaveURL(/\/tri-liste$/);
    await deposerParBouton(page, 'liste_melangee_2p.pdf');
    await expect(page.getByTestId('recapitulatif')).toHaveText(
      '60 articles · 5 sans casier · 2 pages',
    );
  });

  test('ligne illisible (Casier fusionné à la Désignation) : liste non générée, détail affiché', async ({
    page,
  }, info) => {
    // Imprimée en Arimo (plus large que l'Helvetica de DBS), la Désignation pleine finit à
    // moins de 4,2 pt du Casier : pdf.js fusionne les deux cellules → ligne bloquante.
    const entete: EnTeteListe = {
      dateInventaire: 'Inventaire du 20/11/2026 à 17:14',
      numeroListing: '1',
      filtres: ['Tri par référence', 'Tous les constructeurs'],
      piedGauche: 'SOCIETE TEST - 13 - SITE TEST - UTILISATEUR',
      piedDroit: '',
    };
    const ligne = (reference: string, designation: string, casier: string): LigneListe => ({
      page: 1,
      fournisseur: 'INTERMED',
      constructeur: 'INTERMED',
      reference,
      designation,
      casier,
      qteTheo: '3,00',
      comptage: '',
      pa: '1,00',
      texteBrut: '',
    });
    const police = (nom: string) =>
      new Uint8Array(readFileSync(join(racine, 'public', 'fonts', nom)));
    const octets = await genererListeDbs({
      entete,
      lignes: [
        ligne('ID337650', 'ENTRETOISE DE MONTAGE POUR INSTALL', 'W'),
        ligne('ID000001', 'COURTE', 'A01A00'),
      ],
      filtres: entete.filtres,
      dateGeneration: new Date(2026, 10, 20, 17, 15),
      polices: { regular: police('Arimo-Regular.ttf'), bold: police('Arimo-Bold.ttf') },
      jeu: JEU_MODELE_DBS,
      titre: 'LISTE DE COMPTAGE',
    });
    await page.locator('input[type="file"]').setInputFiles({
      name: 'liste_fusion.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(octets),
    });
    await expect(page.getByRole('heading', { name: 'Liste non générée' })).toBeFocused();
    await expect(page.getByText(MESSAGES.lignesIllisiblesTri)).toBeVisible();
    const tableau = page.getByRole('table', { name: 'Lignes qui n’ont pas pu être lues' });
    await expect(tableau.locator('tbody tr')).toHaveCount(1);
    await expect(tableau).toContainText('texte à cheval sur deux colonnes');
    await expect(page.getByRole('button', { name: /Télécharger/ })).toHaveCount(0);
    await capturer(page, 'tri-anomalies', largeur(info));
  });
});
