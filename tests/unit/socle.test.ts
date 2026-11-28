import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '@/lib/messages';

const dossierFixtures = fileURLToPath(new URL('../fixtures/', import.meta.url));
const fixtures = ['exemple1.pdf', 'exemple2.pdf', 'exemple3.pdf', 'modele.pdf'];

describe('socle', () => {
  it.each(fixtures)('la fixture %s existe et est un PDF', (nom) => {
    const chemin = join(dossierFixtures, nom);
    expect(existsSync(chemin)).toBe(true);
    expect(readFileSync(chemin).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  it("l'alias @/ résout lib/", () => {
    expect(MESSAGES.pasUnPdf).toContain('PDF');
  });
});
