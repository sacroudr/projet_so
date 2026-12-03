/**
 * Pagination par zone (décision de la cliente du 03/12/2026, les 3 étapes) : zone = 1re lettre du
 * Casier (trim, majuscule), « Sans casier » à part ; une seule zone par feuille, 40 lignes au plus,
 * rangée de total sous la dernière ligne de la dernière zone.
 */
import { describe, expect, it } from 'vitest';
import { nbPagesSortie } from '@/lib/app/traiterFichier';
import { trierLignes } from '@/lib/domain/tri';
import { cleZone, libelleZone, LIBELLE_SANS_CASIER, ZONE_SANS_CASIER } from '@/lib/domain/zone';
import { paginerParZone } from '@/lib/generation/pagination';

describe('cleZone : 1re lettre du casier, après trim, en majuscule', () => {
  it.each([
    ['B01A02', 'B'],
    ['A02A00', 'A'],
    ['Z14/X', 'Z'], // casier composé : 1re lettre
    ['Z14/A02A03/V101B04', 'Z'],
    ['Z19/', 'Z'],
    ['0', '0'], // casier « 0 » : zone « 0 »
    ['VITRINE', 'V'],
    ['V1', 'V'],
    ['V201A02', 'V'],
    ['X', 'X'],
    ['  c01b03 ', 'C'], // espaces de bord retirés, minuscule passée en majuscule
    ['é1', 'É'],
  ])('« %s » → zone « %s »', (casier, zone) => {
    expect(cleZone(casier)).toBe(zone);
  });

  it.each(['', ' ', '   ', '\t'])('casier vide ou blanc (%j) → zone « Sans casier »', (casier) => {
    expect(cleZone(casier)).toBe(ZONE_SANS_CASIER);
  });

  it('un caractère hors plan de base n’est jamais coupé en deux', () => {
    expect(cleZone('𝒜12')).toBe('𝒜');
  });
});

describe('libelleZone', () => {
  it('« Zone X » ou « Sans casier »', () => {
    expect(libelleZone('B')).toBe('Zone B');
    expect(libelleZone('0')).toBe('Zone 0');
    expect(libelleZone(ZONE_SANS_CASIER)).toBe(LIBELLE_SANS_CASIER);
    expect(LIBELLE_SANS_CASIER).toBe('Sans casier');
  });
});

/** n lignes du casier donné, numérotées pour vérifier l'ordre. */
const lignes = (casier: string, n: number, depart = 0) =>
  Array.from({ length: n }, (_, i) => ({ casier, numero: depart + i }));

/** Résumé d'une pagination : « zone:nombre de lignes » par feuille. */
const resume = (pages: { zone: string | null; lignes: unknown[] }[]) =>
  pages.map((p) => `${p.zone ?? 'aucune'}:${p.lignes.length}`);

describe('paginerParZone', () => {
  it('liste vide : une seule page, sans zone', () => {
    expect(paginerParZone([])).toEqual([{ zone: null, lignes: [] }]);
    expect(paginerParZone([], { rangeeTotal: true })).toEqual([{ zone: null, lignes: [] }]);
  });

  it.each([
    [1, ['B:1']],
    [39, ['B:39']],
    [40, ['B:40']],
    [41, ['B:40', 'B:1']],
    [80, ['B:40', 'B:40']],
    [81, ['B:40', 'B:40', 'B:1']],
  ])('une zone de %i lignes → %j', (n, attendu) => {
    expect(resume(paginerParZone(lignes('B01', n)))).toEqual(attendu);
  });

  it('saut de page à chaque changement de zone, sans casier en premier', () => {
    const entree = [
      ...lignes('', 3),
      ...lignes('0', 1),
      ...lignes('A02A00', 2),
      ...lignes('B01', 41),
      ...lignes('Z14/X', 1),
    ];
    const pages = paginerParZone(entree);
    expect(resume(pages)).toEqual(
      ['', '0', 'A', 'B', 'B', 'Z'].map((z, i) => `${z}:${[3, 1, 2, 40, 1, 1][i]}`),
    );
    // Ordre conservé, aucune ligne perdue ni dupliquée.
    expect(pages.flatMap((p) => p.lignes)).toEqual(entree);
    // Chaque feuille ne porte qu'une zone, celle annoncée.
    for (const page of pages) {
      expect(new Set(page.lignes.map((l) => cleZone(l.casier)))).toEqual(new Set([page.zone]));
    }
  });

  it('casiers de même 1re lettre regroupés quelle que soit la suite (V1, V101A00, VITRINE)', () => {
    const entree = trierLignes(
      ['VITRINE', 'V1', 'V201A02', 'V101A00', 'W'].map((casier, i) => ({
        casier,
        reference: `R${i}`,
      })),
    );
    expect(resume(paginerParZone(entree))).toEqual(['V:4', 'W:1']);
  });

  it('une zone qui reviendrait plus loin repart sur une nouvelle feuille (jamais deux zones par feuille)', () => {
    expect(
      resume(paginerParZone([...lignes('A1', 2), ...lignes('B1', 1), ...lignes('A2', 1)])),
    ).toEqual(['A:2', 'B:1', 'A:1']);
  });

  describe('rangée de total sous la dernière ligne de la dernière zone', () => {
    it('dernière feuille non pleine : pas de page de plus', () => {
      const entree = [...lignes('A1', 40), ...lignes('Z1', 39)];
      expect(resume(paginerParZone(entree, { rangeeTotal: true }))).toEqual(['A:40', 'Z:39']);
    });

    it('dernière feuille pleine (40 lignes) : page supplémentaire de la même zone, sans ligne', () => {
      const entree = [...lignes('A1', 3), ...lignes('Z1', 40)];
      expect(resume(paginerParZone(entree, { rangeeTotal: true }))).toEqual(['A:3', 'Z:40', 'Z:0']);
      expect(resume(paginerParZone(entree))).toEqual(['A:3', 'Z:40']);
    });

    it('une zone pleine AVANT la dernière ne déclenche aucune page de plus', () => {
      const entree = [...lignes('A1', 40), ...lignes('Z1', 1)];
      expect(resume(paginerParZone(entree, { rangeeTotal: true }))).toEqual(['A:40', 'Z:1']);
    });
  });

  it('accepte un autre pas et ne modifie pas l’entrée', () => {
    const entree = Object.freeze([...lignes('A1', 3), ...lignes('B1', 2)]);
    expect(resume(paginerParZone(entree, { parPage: 2 }))).toEqual(['A:2', 'A:1', 'B:2']);
    expect(resume(paginerParZone(entree, { parPage: 2, rangeeTotal: true }))).toEqual([
      'A:2',
      'A:1',
      'B:2',
      'B:0',
    ]);
    expect(entree).toHaveLength(5);
  });

  it('nbPagesSortie (récapitulatif écran) = nombre de feuilles de paginerParZone', () => {
    const entree = [
      ...lignes('', 202),
      ...lignes('B1', 170),
      ...lignes('C1', 1),
      ...lignes('Z1', 203),
    ];
    expect(nbPagesSortie(entree)).toBe(paginerParZone(entree).length);
    expect(nbPagesSortie(entree)).toBe(6 + 5 + 1 + 6);
    expect(nbPagesSortie([...entree, ...lignes('Z2', 37)], true)).toBe(6 + 5 + 1 + 7);
  });
});
