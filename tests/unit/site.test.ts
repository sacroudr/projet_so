import { describe, expect, it } from 'vitest';
import { extraireSite, nomFichierSortie, titreListe } from '@/lib/domain/site';
import type { ResultatLecture } from '@/lib/domain/types';
import { lireAttendu } from './outils/fixtures';

const entete = (piedGauche: string) => ({ piedGauche });

describe('extraireSite — pied gauche « SOCIETE - NN - SITE - UTILISATEUR »', () => {
  it.each([
    ["JACQUELINE SAS - 13 - CAMPING CAR DE L'ODON - Mathieu ROUSSELET", "CAMPING CAR DE L'ODON"],
    ['JACQUELINE SAS - 11 - SECLIN - ALEXANDRE JULIENNE', 'SECLIN'],
    ['JACQUELINE SAS - 09 - AMIENS - DURY - SACROUD SONYA', 'AMIENS - DURY'],
  ])('« %s » → « %s »', (pied, site) => {
    expect(extraireSite(pied)).toBe(site);
  });

  it.each([
    ['exemple3.json', "CAMPING CAR DE L'ODON"],
    ['exemple2.json', 'SECLIN'],
    ['exemple1.json', 'AMIENS - DURY'],
  ])('fichier d’or %s → « %s »', (fichier, site) => {
    const { entete: e } = lireAttendu<{ resultat: ResultatLecture }>(fichier).resultat;
    expect(extraireSite(e.piedGauche)).toBe(site);
  });

  it('un tiret collé ne sépare pas (« SAINT-OMER », « JEAN-PIERRE »)', () => {
    expect(extraireSite('SOC - 05 - SAINT-OMER - JEAN-PIERRE MARTIN')).toBe('SAINT-OMER');
  });

  it('blancs multiples ou en bord tolérés', () => {
    expect(extraireSite('  SOC  -  11  -  SECLIN  -  UTIL  ')).toBe('SECLIN');
  });

  it.each([
    ['moins de 4 segments', 'SOCIETE - 11 - SECLIN'],
    ['2e segment non numérique', 'SOCIETE - XI - SECLIN - UTIL'],
    ['2e segment vide', 'SOCIETE -  - SECLIN - UTIL'],
    ['aucun séparateur', 'SITE UNIQUE'],
  ])('format inattendu (%s) → pied gauche entier', (_cas, pied) => {
    expect(extraireSite(pied)).toBe(pied.trim());
  });

  it('pied vide → site vide', () => {
    expect(extraireSite('')).toBe('');
    expect(extraireSite('   ')).toBe('');
  });
});

describe('nomFichierSortie / titreListe', () => {
  it.each([
    [
      "JACQUELINE SAS - 13 - CAMPING CAR DE L'ODON - Mathieu ROUSSELET",
      'liste_de_comptage_CAMPING_CAR_DE_L_ODON',
    ],
    ['JACQUELINE SAS - 11 - SECLIN - ALEXANDRE JULIENNE', 'liste_de_comptage_SECLIN'],
    ['JACQUELINE SAS - 09 - AMIENS - DURY - SACROUD SONYA', 'liste_de_comptage_AMIENS_DURY'],
  ])('« %s » → %s(.pdf)', (pied, titre) => {
    expect(titreListe(entete(pied))).toBe(titre);
    expect(nomFichierSortie(entete(pied))).toBe(`${titre}.pdf`);
  });

  it('accents retirés, majuscules et minuscules conservées', () => {
    expect(titreListe(entete('SOC - 01 - Évreux Été Ça - U'))).toBe(
      'liste_de_comptage_Evreux_Ete_Ca',
    );
  });

  it('tout caractère non alphanumérique → « _ », sans « _ » doublé ni en bord', () => {
    expect(titreListe(entete("SOC - 01 - « L'ÎLE / ST-DENIS » (n°2) - U"))).toBe(
      'liste_de_comptage_L_ILE_ST_DENIS_n_2',
    );
    expect(titreListe(entete('SOC - 01 - ---  ... - U'))).toBe('liste_de_comptage');
  });

  it('format inattendu : le pied entier sert de site', () => {
    expect(nomFichierSortie(entete('SITE UNIQUE'))).toBe('liste_de_comptage_SITE_UNIQUE.pdf');
  });

  it('site vide → « liste_de_comptage.pdf »', () => {
    expect(nomFichierSortie(entete(''))).toBe('liste_de_comptage.pdf');
    expect(nomFichierSortie(entete('漢字'))).toBe('liste_de_comptage.pdf');
  });

  it('le nom ne contient que des caractères sûrs pour un système de fichiers', () => {
    const nom = nomFichierSortie(entete('SOC - 01 - A:B*C?D"E<F>G|H\\I - U'));
    expect(nom).toMatch(/^[A-Za-z0-9_]+\.pdf$/);
  });
});
