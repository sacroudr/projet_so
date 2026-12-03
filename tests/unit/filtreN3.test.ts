/**
 * Demande 3 — filtre de la liste de comptage N°3 (gros écarts, décision du 30/11/2026 ; seuil du
 * montant abaissé de 150 € à 100 € le 03/12/2026) : bornes incluses, calcul en entiers, Mont. Ecart vide = 0 €, « au moins une condition ».
 */
import { describe, expect, it } from 'vitest';
import {
  RAPPEL_CONDITIONS_N3,
  SEUIL_ECART,
  SEUIL_ECART_CENTIEMES,
  SEUIL_MONTANT_ECART_CENTIMES,
  SEUIL_MONTANT_ECART_EUROS,
  estRetenuN3,
  filtrerN3,
  preparerLignesN3,
  respecteConditionEcart,
  respecteConditionMontant,
  type CleFiltreN3,
} from '@/lib/domain/filtreN3';
import type { LigneEcart } from '@/lib/domain/types';

/** Ecart en centièmes, Mont. Ecart en centimes (null = cellule vide dans DBS). */
const l = (ecartCentiemes: number, montantEcartCentimes: number | null): CleFiltreN3 => ({
  ecartCentiemes,
  montantEcartCentimes,
});

describe('seuils (constantes nommées)', () => {
  it('5 unités et 100 €, en centièmes / centimes entiers', () => {
    expect(SEUIL_ECART).toBe(5);
    expect(SEUIL_MONTANT_ECART_EUROS).toBe(100);
    expect(SEUIL_ECART_CENTIEMES).toBe(500);
    expect(SEUIL_MONTANT_ECART_CENTIMES).toBe(10_000);
    expect(Number.isSafeInteger(SEUIL_ECART_CENTIEMES)).toBe(true);
    expect(Number.isSafeInteger(SEUIL_MONTANT_ECART_CENTIMES)).toBe(true);
  });

  it('rappel affiché, tiré des constantes', () => {
    expect(RAPPEL_CONDITIONS_N3).toBe('Écart ≤ -5 ou ≥ 5, ou Mont. Ecart ≤ -100 € ou ≥ 100 €');
  });
});

describe('condition 1 : |Ecart| ≥ 5, bornes incluses', () => {
  it.each([
    [0, false],
    [100, false],
    [-100, false],
    [499, false], // 4,99
    [-499, false], // -4,99
    [500, true], // 5,00
    [-500, true], // -5,00
    [600, true], // 6
    [700, true], // 7
    [-600, true], // -6
    [-1_500, true],
  ])('Ecart %i centièmes → %s', (ecart, attendu) => {
    expect(respecteConditionEcart(l(ecart, 0))).toBe(attendu);
  });
});

describe('condition 2 : |Mont. Ecart| ≥ 100 €, bornes incluses, vide = 0 €', () => {
  it.each([
    [0, false],
    [9_999, false], // 99,99
    [-9_999, false], // -99,99
    [10_000, true], // 100,00
    [-10_000, true], // -100,00
    [10_001, true], // 100,01
    [-10_001, true], // -100,01
    [9_000, false], // 90
    [-6_386, false], // -63,86 (005581, exemple 1)
    [12_000, true], // 120 (écarté avec l'ancien seuil de 150 €)
    [-14_000, true], // -140
    [12_465, true], // 124,65 (A0007796, exemple 3 : retenue désormais par les deux conditions)
    [15_000, true], // 150,00 (TV1964, exemple 1)
    [-16_000, true], // -160,00 (GC4075, exemple 1)
  ])('Mont. Ecart %i centimes → %s', (montant, attendu) => {
    expect(respecteConditionMontant(l(0, montant))).toBe(attendu);
  });

  it('Mont. Ecart vide (null) = 0 € → condition non respectée', () => {
    expect(respecteConditionMontant(l(0, null))).toBe(false);
  });
});

describe('au moins une condition', () => {
  it.each<[string, CleFiltreN3, boolean]>([
    ['aucune : 330058 -1 / -10,60 → écarté', l(-100, -1_060), false],
    ['aucune : bornes juste en dessous', l(499, 9_999), false],
    ['aucune : bornes négatives juste en dessous', l(-499, -9_999), false],
    ['aucune : 005581 -1 / -63,86', l(-100, -6_386), false],
    ['aucune : Ecart faible et Mont. vide → écarté', l(200, null), false],
    ['condition 1 seule : Ecart 15 / Mont. 99,99', l(1_500, 9_999), true],
    ['condition 1 seule : Ecart = -5,00 exactement', l(-500, -100), true],
    ['condition 1 seule : Ecart ≥ 5 et Mont. vide → retenu', l(-500, null), true], // X822062
    ['condition 2 seule : GC4075 -4 / -160,00', l(-400, -16_000), true],
    ['condition 2 seule : Mont. = 100,00 exactement', l(100, 10_000), true],
    ['condition 2 seule : Mont. = -100,00 exactement', l(-100, -10_000), true],
    ['les deux : HN8835 122 / 400,16', l(12_200, 40_016), true],
    ['les deux : 827018 -15 / -150,75', l(-1_500, -15_075), true],
    ['les deux : A0007796 15 / 124,65', l(1_500, 12_465), true],
  ])('%s', (_cas, ligne, attendu) => {
    expect(estRetenuN3(ligne)).toBe(attendu);
  });

  it('filtrerN3 partage les lignes en gardant leur ordre', () => {
    const lignes = [l(100, 100), l(600, 20_000), l(600, null), l(-100, -10_001), l(0, 9_999)];
    const { retenues, ecartees } = filtrerN3(lignes);
    expect(retenues).toEqual([lignes[1], lignes[2], lignes[3]]);
    expect(ecartees).toEqual([lignes[0], lignes[4]]);
  });
});

describe('preparerLignesN3 : filtre, conversion et tri', () => {
  const base: LigneEcart = {
    page: 1,
    fournisseur: 'F',
    constructeur: 'C',
    reference: 'R',
    designation: 'D',
    localisation: '',
    famille: 'X',
    date: '14/09/2026',
    qteTheoCentiemes: 0,
    qteComptCentiemes: 300,
    qteStockCentiemes: 0,
    ecartCentiemes: 0,
    pmpCentimes: 0,
    montantEcartCentimes: null,
    texteBrut: '',
  };
  const ecart = (
    reference: string,
    localisation: string,
    ecartCentiemes: number,
    montantEcartCentimes: number | null,
  ): LigneEcart => ({ ...base, reference, localisation, ecartCentiemes, montantEcartCentimes });

  it('retenues triées (sans casier en tête), Mont. Ecart repris, écartées comptées', () => {
    const { lignes, nbEcartees } = preparerLignesN3([
      ecart('B2', 'Z09', -400, -16_000),
      ecart('OUT', 'A01', -100, -1_060),
      ecart('A1', '', 1_500, 12_465),
      ecart('B1', 'Z09', 500, null),
    ]);
    expect(nbEcartees).toBe(1);
    expect(lignes.map((x) => [x.reference, x.casier, x.montantEcartCentimes])).toEqual([
      ['A1', '', 12_465],
      ['B1', 'Z09', null],
      ['B2', 'Z09', -16_000],
    ]);
    expect(lignes[0]?.qteComptCentiemes).toBe(300);
  });
});
