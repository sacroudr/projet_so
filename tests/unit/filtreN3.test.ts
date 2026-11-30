/**
 * Demande 3 — filtre de la liste de comptage N°3 (gros écarts, décision du 30/11/2026) :
 * bornes incluses, calcul en entiers, Mont. Ecart vide = 0 €, « au moins une condition ».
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
  it('5 unités et 150 €, en centièmes / centimes entiers', () => {
    expect(SEUIL_ECART).toBe(5);
    expect(SEUIL_MONTANT_ECART_EUROS).toBe(150);
    expect(SEUIL_ECART_CENTIEMES).toBe(500);
    expect(SEUIL_MONTANT_ECART_CENTIMES).toBe(15_000);
    expect(Number.isSafeInteger(SEUIL_ECART_CENTIEMES)).toBe(true);
    expect(Number.isSafeInteger(SEUIL_MONTANT_ECART_CENTIMES)).toBe(true);
  });

  it('rappel affiché, tiré des constantes', () => {
    expect(RAPPEL_CONDITIONS_N3).toBe('Écart ≤ -5 ou ≥ 5, ou Mont. Ecart ≤ -150 € ou ≥ 150 €');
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

describe('condition 2 : |Mont. Ecart| ≥ 150 €, bornes incluses, vide = 0 €', () => {
  it.each([
    [0, false],
    [14_999, false], // 149,99
    [-14_999, false], // -149,99
    [15_000, true], // 150,00 (TV1964, exemple 1)
    [-15_000, true], // -150,00 (TV1963, exemple 1)
    [15_100, true], // 151
    [-15_100, true], // -151
    [16_000, true], // 160
    [-16_000, true], // -160,00 (GC4075, exemple 1)
    [12_000, false], // 120
    [-14_000, false], // -140
    [12_465, false], // 124,65 (A0007796, exemple 3)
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
    ['aucune : bornes juste en dessous', l(499, 14_999), false],
    ['aucune : bornes négatives juste en dessous', l(-499, -14_999), false],
    ['aucune : Ecart faible et Mont. vide → écarté', l(200, null), false],
    ['condition 1 seule : A0007796 15 / 124,65', l(1_500, 12_465), true],
    ['condition 1 seule : Ecart = -5,00 exactement', l(-500, -100), true],
    ['condition 1 seule : Ecart ≥ 5 et Mont. vide → retenu', l(-500, null), true], // X822062
    ['condition 2 seule : GC4075 -4 / -160,00', l(-400, -16_000), true],
    ['condition 2 seule : Mont. = 150,00 exactement', l(100, 15_000), true], // TV1964
    ['les deux : HN8835 122 / 400,16', l(12_200, 40_016), true],
    ['les deux : 827018 -15 / -150,75', l(-1_500, -15_075), true],
  ])('%s', (_cas, ligne, attendu) => {
    expect(estRetenuN3(ligne)).toBe(attendu);
  });

  it('filtrerN3 partage les lignes en gardant leur ordre', () => {
    const lignes = [l(100, 100), l(600, 20_000), l(600, null), l(-100, -15_001), l(0, 0)];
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
