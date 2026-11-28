import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerPdf } from '@/lib/extraction/chargerPdf';
import type { PageTexte } from '@/lib/extraction/elementsTexte';
import { chargeurNode } from '@/lib/extraction/pdfjsNode';

const dossierTests = fileURLToPath(new URL('../../', import.meta.url));

export function lireFixture(nom: string): Uint8Array {
  return new Uint8Array(readFileSync(join(dossierTests, 'fixtures', nom)));
}

export function lireAttendu<T>(nom: string): T {
  return JSON.parse(readFileSync(join(dossierTests, 'attendus', nom), 'utf8')) as T;
}

/** Charge une fixture avec le build Node de pdf.js. */
export function chargerFixture(nom: string): Promise<PageTexte[]> {
  return chargerPdf(lireFixture(nom), { chargeur: chargeurNode });
}

export function chargerDonnees(donnees: Uint8Array): Promise<PageTexte[]> {
  return chargerPdf(donnees, { chargeur: chargeurNode });
}
