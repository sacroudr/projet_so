/**
 * Demande 3 — filtre de la liste de comptage N°3 (D3-03 à D3-06) : bornes incluses, calcul
 * en entiers, Mont. Ecart vide = 0 €, « au moins une condition ».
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
    expect(RAPPEL_CONDITIONS_N3).toBe('Écart entre -5 et 5, ou Mont. Ecart entre -150 € et 150 €');
  });
});

describe('condition 1 : |Ecart| ≤ 5, bornes incluses (D3-03)', () => {
  it.each([
    [0, true],
    [100, true],
    [-100, true],
    [500, true], // 5,00
    [-500, true], // -5,00
    [501, false], // 5,01
    [-501, false], // -5,01
    [600, false],
    [-1_500, false],
  ])('Ecart %i centièmes → %s', (ecart, attendu) => {
    expect(respecteConditionEcart(l(ecart, 99_999))).toBe(attendu);
  });
});

describe('condition 2 : |Mont. Ecart| ≤ 150 €, bornes incluses, vide = 0 € (D3-04, D3-06)', () => {
  it.each([
    [0, true],
    [15_000, true], // 150,00
    [-15_000, true], // -150,00
    [15_001, false], // 150,01
    [-15_001, false], // -150,01
    [-15_075, false], // -150,75 (827018, exemple 1)
    [12_465, true], // 124,65 (A0007796, exemple 3)
  ])('Mont. Ecart %i centimes → %s', (montant, attendu) => {
    expect(respecteConditionMontant(l(99_900, montant))).toBe(attendu);
  });

  it('Mont. Ecart vide (null) = 0 € → condition respectée', () => {
    expect(respecteConditionMontant(l(99_900, null))).toBe(true);
  });
});

describe('au moins une condition (D3-05)', () => {
  it.each<[string, CleFiltreN3, boolean]>([
    ['les deux respectées', l(-100, -1_060), true], // 330058 : -1 / -10,60
    ['condition 1 seule', l(500, -16_000), true],
    ['condition 2 seule', l(1_500, 12_465), true], // A0007796 : 15 / 124,65
    ['aucune : bornes juste dépassées', l(501, 15_001), false],
    ['aucune : bornes négatives juste dépassées', l(-501, -15_001), false],
    ['Ecart = 5,00 exactement, Mont. énorme', l(-500, -999_999), true],
    ['Mont. = 150,00 exactement, Ecart énorme', l(12_200, 15_000), true],
    ['Ecart > 5 et Mont. vide → retenu', l(2_000, null), true],
    ['HN8835 : 122 / 400,16 → écarté', l(12_200, 40_016), false],
    ['827018 : -15 / -150,75 → écarté', l(-1_500, -15_075), false],
  ])('%s', (_cas, ligne, attendu) => {
    expect(estRetenuN3(ligne)).toBe(attendu);
  });

  it('filtrerN3 partage les lignes en gardant leur ordre', () => {
    const lignes = [l(100, 100), l(600, 20_000), l(600, null), l(-700, -15_001), l(0, 0)];
    const { retenues, ecartees } = filtrerN3(lignes);
    expect(retenues).toEqual([lignes[0], lignes[2], lignes[4]]);
    expect(ecartees).toEqual([lignes[1], lignes[3]]);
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
      ecart('B2', 'Z09', -100, -1_060),
      ecart('OUT', 'A01', 900, 90_000),
      ecart('A1', '', 1_500, 12_465),
      ecart('B1', 'Z09', 200, null),
    ]);
    expect(nbEcartees).toBe(1);
    expect(lignes.map((x) => [x.reference, x.casier, x.montantEcartCentimes])).toEqual([
      ['A1', '', 12_465],
      ['B1', 'Z09', null],
      ['B2', 'Z09', -1_060],
    ]);
    expect(lignes[0]?.qteComptCentiemes).toBe(300);
  });
});
