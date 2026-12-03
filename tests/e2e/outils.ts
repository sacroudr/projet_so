/**
 * Outils partagés des tests de bout en bout : surveillance réseau / console, dépôt de fichiers
 * (bouton ou vrai glisser-déposer), captures d'écran relues à la main, retour à l'accueil.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type ConsoleMessage, type Page, type Request } from '@playwright/test';
import { cleZone } from '../../lib/domain/zone';
import { chargerPdf } from '../../lib/extraction/chargerPdf';
import { chargeurNode } from '../../lib/extraction/pdfjsNode';
import { ENTETE, PAGE, TABLEAU, yBasLigne, type JeuColonnes } from '../../lib/generation/gabarit';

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

/**
 * Navigateur sans User-Agent Client Hints (Firefox, Safari) : `navigator.userAgentData` absent,
 * ce qui fait imprimer dans un onglet (lib/app/impression.ts). À appeler avant `page.goto`.
 */
export async function simulerNavigateurNonChromium(page: Page): Promise<void> {
  await page.addInitScript(() => {
    delete (Navigator.prototype as { userAgentData?: unknown }).userAgentData;
  });
}

/** Visionneuse PDF du navigateur désactivée (`navigator.pdfViewerEnabled === false`). */
export async function desactiverVisionneusePdf(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'pdfViewerEnabled', { get: () => false });
  });
}

/**
 * Remplace `print()` de la fenêtre d'un cadre par un compteur (`window.__impressionsCadre`).
 * L'application lit `contentWindow` au moment d'imprimer, une fois le PDF chargé : la fenêtre
 * remplacée est bien celle du PDF. Le vrai print() n'est PAS appelé : sur un cadre PDF, il fait
 * planter la page en Chromium headless piloté par Playwright (constaté avec Playwright 1.65 ; ni
 * en mode fenêtré, ni en headless sans Playwright), et la boîte d'impression ne s'ouvre de toute
 * façon pas en headless. Vérification fenêtrée : docs/tracabilite-tests.md.
 */
export async function espionnerImpressionCadre(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const espion = window as Window & { __impressionsCadre?: number };
    espion.__impressionsCadre = 0;
    const descripteur = Object.getOwnPropertyDescriptor(
      HTMLIFrameElement.prototype,
      'contentWindow',
    );
    const lire = descripteur?.get;
    if (lire === undefined) return;
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      configurable: true,
      get(this: HTMLIFrameElement) {
        const fenetre = lire.call(this) as Window | null;
        if (fenetre !== null) {
          fenetre.print = () => {
            espion.__impressionsCadre = (espion.__impressionsCadre ?? 0) + 1;
          };
        }
        return fenetre;
      },
    });
  });
}

export const impressionsCadre = (page: Page): Promise<number> =>
  page.evaluate(() => (window as Window & { __impressionsCadre?: number }).__impressionsCadre ?? 0);

/** Ce qu'imprime une feuille d'une liste générée, relu dans le PDF téléchargé. */
export interface FeuilleRelue {
  /** Libellés de zone sur la ligne de « Page n° » (« Zone B », « Sans casier ») : un seul attendu. */
  zones: string[];
  /** Zones (cleZone) des casiers imprimés dans la colonne Casier de la feuille. */
  zonesCasiers: string[];
  /** Nombre de rangées articles (références imprimées). */
  nbLignes: number;
}

const TOLERANCE_Y = 1;
const MOTIF_ZONE = /^(Zone \S+|Sans casier)$/;

/**
 * Relit chaque feuille du PDF téléchargé (pdf.js côté Node) : zone imprimée en tête, et zone de
 * chaque casier du tableau (colonnes de `jeu`), pour vérifier « une seule zone par feuille ».
 */
export async function relireFeuilles(
  octets: Uint8Array,
  jeu: JeuColonnes,
): Promise<FeuilleRelue[]> {
  const colonne = (cle: string) => {
    const trouvee = jeu.colonnes.find((c) => c.cle === cle);
    if (trouvee === undefined) throw new Error(`colonne ${cle} absente du jeu`);
    return trouvee;
  };
  const casier = colonne('casier');
  const reference = colonne('reference');
  const yZone = PAGE.hauteur - ENTETE.zone.position.y;
  const pages = await chargerPdf(octets, { chargeur: chargeurNode });
  return pages.map((page) => {
    const textesRangee = (index: number, c: { xGauche: number; xDroite: number }) => {
      const y = PAGE.hauteur - (yBasLigne(index) + TABLEAU.lignes.decalageTexte);
      return page.elements
        .filter((e) => {
          const milieu = e.x + e.largeur / 2;
          return Math.abs(e.y - y) < TOLERANCE_Y && milieu > c.xGauche && milieu < c.xDroite;
        })
        .map((e) => e.texte)
        .join('')
        .trim();
    };
    let nbLignes = 0;
    while (nbLignes < TABLEAU.lignes.nombre && textesRangee(nbLignes, reference) !== '') nbLignes++;
    return {
      zones: page.elements
        .filter((e) => Math.abs(e.y - yZone) < TOLERANCE_Y && MOTIF_ZONE.test(e.texte.trim()))
        .map((e) => e.texte.trim()),
      zonesCasiers: [
        ...new Set(Array.from({ length: nbLignes }, (_, i) => cleZone(textesRangee(i, casier)))),
      ],
      nbLignes,
    };
  });
}

/**
 * Contrôle « une zone par feuille » d'un PDF téléchargé : chaque feuille porte exactement un
 * libellé de zone, ses casiers sont tous de cette zone, et la suite des feuilles est `attendu`
 * (« Zone B:40 » = zone imprimée et nombre de rangées articles).
 */
export async function verifierFeuillesParZone(
  octets: Uint8Array,
  jeu: JeuColonnes,
  attendu: readonly string[],
): Promise<void> {
  const feuilles = await relireFeuilles(octets, jeu);
  for (const [index, feuille] of feuilles.entries()) {
    expect(feuille.zones, `feuille ${index + 1} : une seule zone imprimée`).toHaveLength(1);
    const [libelle = ''] = feuille.zones;
    const cle = libelle === 'Sans casier' ? '' : libelle.replace(/^Zone /, '');
    if (feuille.nbLignes > 0) {
      expect(feuille.zonesCasiers, `feuille ${index + 1} : casiers de la zone`).toEqual([cle]);
    }
  }
  expect(feuilles.map((f) => `${f.zones.join('+')}:${f.nbLignes}`)).toEqual(attendu);
}
