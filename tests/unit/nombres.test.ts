import { describe, expect, it } from 'vitest';
import { FormatInvalideError } from '@/lib/erreurs';
import {
  essayerCentiemes,
  formaterCentimes,
  formaterValeurTotal,
  versCentiemes,
} from '@/lib/extraction/nombres';

describe('versCentiemes', () => {
  it.each([
    ['1 374,80', 137480],
    ['-2 749,60', -274960],
    ['2,98', 298],
    ['1,50', 150],
    ['-1,00', -100],
    ['0,00', 0],
    ['0', 0],
    ['1 199,01', 119901],
    ['-37 087,00', -3708700],
    ['-4 128,53', -412853],
    ['42,32', 4232],
    ['1 234 567,89', 123456789],
    ['12,5', 1250],
    ['883,00', 88300],
  ])('« %s » → %i', (texte, attendu) => {
    expect(versCentiemes(texte)).toBe(attendu);
  });

  it('accepte les espaces insécables et fines insécables comme séparateurs de milliers', () => {
    expect(versCentiemes('1 374,80')).toBe(137480);
    expect(versCentiemes('-2 749,60')).toBe(-274960);
  });

  it('accepte le signe moins Unicode et les blancs extérieurs', () => {
    expect(versCentiemes('−2,98')).toBe(-298);
    expect(versCentiemes('  2,98 ')).toBe(298);
  });

  it('ne produit jamais -0', () => {
    expect(Object.is(versCentiemes('-0,00'), 0)).toBe(true);
  });

  it('reste exact là où les flottants se trompent', () => {
    // 0,1 + 0,2 en flottant ≠ 0,3 ; en centièmes : 10 + 20 = 30.
    expect(versCentiemes('0,10') + versCentiemes('0,20')).toBe(versCentiemes('0,30'));
    expect(versCentiemes('1 614,20')).toBe(161420);
  });

  it.each([
    '',
    ' ',
    'abc',
    '1.374,80',
    '1,2,3',
    '12,345',
    '1 23,00',
    '12 3456,00',
    '--1,00',
    '1 374,80€',
    ',',
  ])('refuse « %s »', (texte) => {
    expect(() => versCentiemes(texte)).toThrow(FormatInvalideError);
    expect(essayerCentiemes(texte)).toBeNull();
  });
});

describe('formaterCentimes', () => {
  it.each([
    [137480, '1 374,80'],
    [-274960, '-2 749,60'],
    [298, '2,98'],
    [0, '0,00'],
    [5, '0,05'],
    [-5, '-0,05'],
    [-3708700, '-37 087,00'],
    [123456789, '1 234 567,89'],
  ])('%i → « %s »', (centimes, attendu) => {
    expect(formaterCentimes(centimes)).toBe(attendu);
  });

  it('est l’inverse de versCentiemes', () => {
    for (const valeur of [0, 1, -1, 99, 100, 119901, -412853, 1000000]) {
      expect(versCentiemes(formaterCentimes(valeur))).toBe(valeur);
    }
  });

  it('refuse un nombre non entier', () => {
    expect(() => formaterCentimes(1.5)).toThrow(FormatInvalideError);
  });
});

describe('formaterValeurTotal (Total valorisation DBS)', () => {
  it.each([
    ['15259.64', '15 259,64'],
    ['15 259,64', '15 259,64'],
    ['-1234.5', '-1 234,50'],
    ['42', '42,00'],
    ['0.00', '0,00'],
    ['abc', 'abc'],
  ])('%s → %s', (entree, attendu) => {
    expect(formaterValeurTotal(entree)).toBe(attendu);
  });
});
