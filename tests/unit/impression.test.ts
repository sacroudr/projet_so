/**
 * Impression sans perte du nom de fichier (lib/app/impression.ts) : choix du mode selon le
 * navigateur, et nom lu par pdf.js (visionneuse de Firefox) dans l'URL de l'onglet d'impression.
 * Le comportement réel dans Chromium (cadre, aperçu, téléchargement) : tests/e2e/parcours.spec.ts.
 */
import { getPdfFilenameFromUrl } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { choisirModeImpression, urlOngletImpression } from '@/lib/app/impression';
import { nomFichierListeTriee, nomFichierSortie } from '@/lib/domain/site';

/** navigator.userAgentData d'un navigateur Chromium (Chrome, Edge). */
const CLIENT_HINTS = { brands: [{ brand: 'Chromium', version: '140' }], mobile: false };
const URL_BLOB = 'blob:https://liste-comptage.example/d934ec1b-4c38-4590-be4d-e93d1a216071';
const PIED_SECLIN = 'JACQUELINE SAS - 11 - SECLIN - ALEXANDRE JULIENNE';
const PIED_ODON = "JACQUELINE SAS - 13 - CAMPING CAR DE L'ODON - Mathieu ROUSSELET";

describe('choisirModeImpression', () => {
  it('Chromium avec visionneuse (Chrome, Edge) → cadre caché, sans onglet', () => {
    expect(choisirModeImpression({ pdfViewerEnabled: true, userAgentData: CLIENT_HINTS })).toBe(
      'cadre',
    );
  });

  it('Firefox, Safari (pas de userAgentData) → onglet', () => {
    expect(choisirModeImpression({ pdfViewerEnabled: true })).toBe('onglet');
    expect(choisirModeImpression({ pdfViewerEnabled: true, userAgentData: null })).toBe('onglet');
  });

  it('pdfViewerEnabled non exposé (navigateur ancien) → onglet, même sous Chromium', () => {
    expect(choisirModeImpression({})).toBe('onglet');
    expect(choisirModeImpression({ userAgentData: CLIENT_HINTS })).toBe('onglet');
  });

  it('visionneuse PDF désactivée → téléchargement sous le bon nom', () => {
    expect(choisirModeImpression({ pdfViewerEnabled: false, userAgentData: CLIENT_HINTS })).toBe(
      'telechargement',
    );
    expect(choisirModeImpression({ pdfViewerEnabled: false })).toBe('telechargement');
  });
});

describe('urlOngletImpression — nom repris par pdf.js (Firefox)', () => {
  it('l’URL blob seule donne un nom générique (constat du bug)', () => {
    expect(getPdfFilenameFromUrl(URL_BLOB)).toBe('document.pdf');
  });

  it.each([
    ['outil 1', nomFichierSortie({ piedGauche: PIED_SECLIN }), 'liste_de_comptage_SECLIN.pdf'],
    [
      'outil 2',
      nomFichierListeTriee({ piedGauche: PIED_ODON }),
      'liste_de_comptage_triee_CAMPING_CAR_DE_L_ODON.pdf',
    ],
  ])('%s : %s', (_outil, nomFichier, attendu) => {
    expect(nomFichier).toBe(attendu);
    const url = urlOngletImpression(URL_BLOB, nomFichier);
    expect(url).toBe(`${URL_BLOB}#nom=${attendu}`);
    expect(getPdfFilenameFromUrl(url)).toBe(attendu);
    // L'URL blob elle-même est inchangée (le fragment n'entre pas dans la résolution du blob).
    expect(new URL(url).href.split('#')[0]).toBe(URL_BLOB);
  });
});
