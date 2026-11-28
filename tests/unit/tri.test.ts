import { describe, expect, it } from 'vitest';
import { comparerDbs, trierLignes } from '@/lib/domain/tri';
import type { LigneComptage } from '@/lib/domain/types';

function ligne(casier: string, reference: string, fournisseur = 'F'): LigneComptage {
  return {
    fournisseur,
    constructeur: 'C',
    reference,
    designation: 'D',
    casier,
    qteComptCentiemes: 0,
    pmpCentimes: 0,
  };
}

/** Vérifie que la liste est strictement croissante selon comparerDbs. */
function croissant(valeurs: readonly string[]): void {
  for (let i = 1; i < valeurs.length; i++) {
    expect(
      comparerDbs(valeurs[i - 1] ?? '', valeurs[i] ?? ''),
      `${valeurs[i - 1]} < ${valeurs[i]}`,
    ).toBeLessThan(0);
    expect(comparerDbs(valeurs[i] ?? '', valeurs[i - 1] ?? '')).toBeGreaterThan(0);
  }
}

describe('comparerDbs', () => {
  it('vide < « 0 » < « A02A00 »', () => croissant(['', '0', 'A02A00']));
  it('« V1 » < « V101A00 » < « V2 »', () => croissant(['V1', 'V101A00', 'V2']));
  it('« Z10 » < « Z9 » (pas de tri naturel)', () => croissant(['Z10', 'Z9']));
  it('« Z16 » < « Z16/V201A02 » < « Z16B »', () => croissant(['Z16', 'Z16/V201A02', 'Z16B']));
  it('« 8020 78059 00 » < « 80207701700 » (espace avant chiffre)', () =>
    croissant(['8020 78059 00', '80207701700']));
  it('majuscules avant minuscules, sans localeCompare', () => croissant(['B', 'a']));
  it('égalité', () => expect(comparerDbs('Z19/', 'Z19/')).toBe(0));
});

describe('trierLignes', () => {
  it('liste vide', () => expect(trierLignes([])).toEqual([]));

  it('sans casier en tête, puis casier, puis référence', () => {
    const entree = [
      ligne('Z9', 'A'),
      ligne('', 'B'),
      ligne('Z10', 'A'),
      ligne('A02A00', 'Z'),
      ligne('A02A00', 'A'),
      ligne('', 'A'),
      ligne('0', 'A'),
    ];
    expect(trierLignes(entree).map((l) => `${l.casier}|${l.reference}`)).toEqual([
      '|A',
      '|B',
      '0|A',
      'A02A00|A',
      'A02A00|Z',
      'Z10|A',
      'Z9|A',
    ]);
  });

  it('est stable à casier et référence égaux (ordre d’apparition)', () => {
    const entree = [
      ligne('Z16', '026094', 'PREMIER'),
      ligne('A01', 'X', 'AUTRE'),
      ligne('Z16', '026094', 'DEUXIEME'),
      ligne('', '1TER160032', 'UN'),
      ligne('', '1TER160032', 'DEUX'),
    ];
    expect(trierLignes(entree).map((l) => l.fournisseur)).toEqual([
      'UN',
      'DEUX',
      'AUTRE',
      'PREMIER',
      'DEUXIEME',
    ]);
  });

  it('ne modifie pas le tableau d’entrée', () => {
    const entree = [ligne('Z9', 'A'), ligne('', 'B')];
    const copie = [...entree];
    trierLignes(entree);
    expect(entree).toEqual(copie);
  });

  it('un casier fait de blancs est traité comme absent', () => {
    expect(trierLignes([ligne('A', 'A'), ligne('  ', 'B')]).map((l) => l.reference)).toEqual([
      'B',
      'A',
    ]);
  });
});
