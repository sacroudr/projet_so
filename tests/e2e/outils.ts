/**
 * Outils partagés des tests de bout en bout : surveillance réseau / console, dépôt de fichiers
 * (bouton ou vrai glisser-déposer), captures d'écran relues à la main, retour à l'accueil.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type ConsoleMessage, type Page, type Request } from '@playwright/test';

export const dossierFixtures = fileURLToPath(new URL('../fixtures/', import.meta.url));
/** Captures d'écran relues à la main (hors du projet, à côté des aperçus PDF). */
const dossierCaptures = fileURLToPath(new URL('../../../sorties/apercus/', import.meta.url));

export const fixture = (nom: string): string => join(dossierFixtures, nom);

const PROTOCOLES_LOCAUX = new Set(['blob:', 'data:', 'chrome:', 'chrome-extension:']);

export interface Surveillance {
  requetesInterdites: string[];
  erreursConsole: string[];
}

/**
 * Surveille la page : seules des requêtes GET vers le site lui-même sont permises (le PDF ne
 * doit jamais quitter le navigateur), et aucune erreur console (CSP comprise) n'est tolérée.
 */
export function surveiller(page: Page, origine: string): Surveillance {
  const surveillance: Surveillance = { requetesInterdites: [], erreursConsole: [] };
  const verifierRequete = (requete: Request) => {
    const url = new URL(requete.url());
    // blob:/data: : contenu local ; chrome:// et chrome-extension:// : visionneuse PDF intégrée.
    if (PROTOCOLES_LOCAUX.has(url.protocol)) return;
    if (requete.method() !== 'GET' || url.origin !== origine || requete.postData() !== null) {
      surveillance.requetesInterdites.push(`${requete.method()} ${requete.url()}`);
    }
  };
  const verifierConsole = (message: ConsoleMessage) => {
    if (message.type() === 'error') surveillance.erreursConsole.push(message.text());
  };
  page.on('request', verifierRequete);
  page.on('console', verifierConsole);
  page.on('pageerror', (erreur) => surveillance.erreursConsole.push(erreur.message));
  page.on('popup', (onglet) => {
    onglet.on('request', verifierRequete);
    onglet.on('console', verifierConsole);
  });
  return surveillance;
}

export async function deposerParBouton(page: Page, ...noms: string[]): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles(noms.map(fixture));
}

/** Vrai glisser-déposer (événement drop) avec un ou plusieurs fichiers. */
export async function deposerParGlisser(page: Page, ...noms: string[]): Promise<void> {
  const fichiers = noms.map((nom) => ({
    nom,
    base64: readFileSync(fixture(nom)).toString('base64'),
  }));
  const transfert = await page.evaluateHandle((liste) => {
    const dt = new DataTransfer();
    for (const { nom, base64 } of liste) {
      const octets = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      dt.items.add(new File([octets], nom, { type: 'application/pdf' }));
    }
    return dt;
  }, fichiers);
  const zone = page.getByTestId('zone-depot');
  await zone.dispatchEvent('dragenter', { dataTransfer: transfert });
  await zone.dispatchEvent('dragover', { dataTransfer: transfert });
  await zone.dispatchEvent('drop', { dataTransfer: transfert });
}

export async function capturer(page: Page, nom: string, largeur: number): Promise<void> {
  mkdirSync(dossierCaptures, { recursive: true });
  await page.screenshot({ path: join(dossierCaptures, `ui-${nom}-${largeur}.png`) });
}

export async function recommencer(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: /Traiter un autre fichier|Choisir un autre fichier/ })
    .click();
  await expect(page.getByRole('button', { name: 'Choisir un fichier' })).toBeFocused();
}
