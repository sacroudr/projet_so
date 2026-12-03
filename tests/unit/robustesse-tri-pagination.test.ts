/**
 * Lot L4 — propriétés du tri RG-09 (property-based léger, sans dépendance : listes aléatoires
 * à graine fixe, reproductibles) et pagination RG-14 / US-07 aux bornes.
 * Complète tri.test.ts et generation.test.ts (cas ponctuels) sans les dupliquer.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { nbPagesSortie } from '@/lib/app/traiterFichier';
import { comparerDbs, trierLignes } from '@/lib/domain/tri';
import type { EnTeteInventaire, LigneComptage } from '@/lib/domain/types';
import { TABLEAU } from '@/lib/generation/gabarit';
import {
  genererListeComptage,
  paginer,
  paginerParZone,
  type PolicesListe,
} from '@/lib/generation/genererListeComptage';
import { chargerDonnees } from './outils/fixtures';

// ---------------------------------------------------------------------------
// Générateur pseudo-aléatoire à graine fixe (mulberry32)
// ---------------------------------------------------------------------------

function mulberry32(graine: number): () => number {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Aleatoire = () => number;
const choisir = <T>(alea: Aleatoire, valeurs: readonly T[]): T => {
  const v = valeurs[Math.floor(alea() * valeurs.length)];
  if (v === undefined) throw new Error('liste vide');
  return v;
};

/** Casiers et références pièges (RG-09, §4) : beaucoup de collisions pour éprouver la stabilité. */
const CASIERS = [
  '',
  '0',
  'A02A00',
  'V1',
  'V101A00',
  'V2',
  'Z10',
  'Z9',
  'Z16',
  'Z16/V201A02',
  'Z16B',
  'Z19/',
  'VITRINE',
  'F',
  'W',
  'x',
  'É01',
];
const REFERENCES = [
  '026094',
  '1TER160032',
  'RD 082 080 0',
  'RD1071750',
  '8020 78059 00',
  '80207701700',
  '30.100 MCK X250VIA',
  'JANTES BLACK',
  'A',
  'a',
  '',
];
const GRAINES = Array.from({ length: 40 }, (_, i) => 1000 + i * 7919);

/** Ligne dont la désignation porte l'index d'origine (traçage de la stabilité). */
function listeAleatoire(graine: number, taille?: number): LigneComptage[] {
  const alea = mulberry32(graine);
  const n = taille ?? Math.floor(alea() * 300);
  return Array.from({ length: n }, (_, i) => ({
    fournisseur: choisir(alea, ['F1', 'F2']),
    constructeur: 'C',
    reference: choisir(alea, REFERENCES),
    designation: String(i),
    casier: choisir(alea, CASIERS),
    pmpCentimes: Math.floor(alea() * 100000) - 50000,
  }));
}

function melanger<T>(valeurs: readonly T[], alea: Aleatoire): T[] {
  const copie = [...valeurs];
  for (let i = copie.length - 1; i > 0; i--) {
    const j = Math.floor(alea() * (i + 1));
    [copie[i], copie[j]] = [copie[j] as T, copie[i] as T];
  }
  return copie;
}

const index = (l: LigneComptage): number => Number(l.designation);
const sansCasier = (l: LigneComptage): boolean => l.casier.trim() === '';
const cle = (l: LigneComptage): string => `${l.casier}\u0000${l.reference}`;
const signe = (n: number): number => Math.sign(n);

// ---------------------------------------------------------------------------
// comparerDbs
// ---------------------------------------------------------------------------

describe('comparerDbs — propriétés (chaînes aléatoires, graine fixe)', () => {
  const ALPHABET = ['', ' ', '/', '.', '-', '0', '1', '9', 'A', 'B', 'Z', 'a', 'z', 'É', 'ß', 'Ø'];
  const chaine = (alea: Aleatoire): string =>
    Array.from({ length: Math.floor(alea() * 6) }, () => choisir(alea, ALPHABET)).join('');

  it('coïncide avec l’ordre des unités de code UTF-16 (opérateur < de JavaScript)', () => {
    const alea = mulberry32(42);
    for (let k = 0; k < 5000; k++) {
      const a = chaine(alea);
      const b = chaine(alea);
      const oracle = a < b ? -1 : a > b ? 1 : 0;
      expect(signe(comparerDbs(a, b)), `${JSON.stringify(a)} / ${JSON.stringify(b)}`).toBe(oracle);
    }
  });

  it('antisymétrique, réflexive et transitive', () => {
    const alea = mulberry32(7);
    for (let k = 0; k < 2000; k++) {
      const [a, b, c] = [chaine(alea), chaine(alea), chaine(alea)];
      expect(comparerDbs(a, a)).toBe(0);
      expect(signe(comparerDbs(a, b)) + signe(comparerDbs(b, a))).toBe(0);
      if (comparerDbs(a, b) <= 0 && comparerDbs(b, c) <= 0) {
        expect(comparerDbs(a, c)).toBeLessThanOrEqual(0);
      }
    }
  });

  it('jamais d’ordre « naturel » ni de localeCompare : « Z10 » < « Z9 », « B » < « a », « Z » < « É »', () => {
    expect(comparerDbs('Z10', 'Z9')).toBeLessThan(0);
    expect(comparerDbs('B', 'a')).toBeLessThan(0);
    expect(comparerDbs('Z', 'É')).toBeLessThan(0);
  });
});

// ---------------------------------------------------------------------------
// trierLignes
// ---------------------------------------------------------------------------

describe.each(GRAINES)('trierLignes — propriétés, graine %i', (graine) => {
  const entree = listeAleatoire(graine);
  const triee = trierLignes(entree);

  it('permutation de l’entrée (aucune ligne perdue ni dupliquée)', () => {
    expect(triee.map(index).sort((a, b) => a - b)).toEqual(entree.map(index));
  });

  it('articles sans casier tous en tête', () => {
    const premierAvecCasier = triee.findIndex((l) => !sansCasier(l));
    const dernierSansCasier = triee.findLastIndex(sansCasier);
    if (premierAvecCasier >= 0) expect(dernierSansCasier).toBeLessThan(premierAvecCasier);
  });

  it('ordre (casier, référence) croissant au sens DBS', () => {
    for (let i = 1; i < triee.length; i++) {
      const a = triee[i - 1] as LigneComptage;
      const b = triee[i] as LigneComptage;
      if (sansCasier(a) !== sansCasier(b)) continue;
      const parCasier = comparerDbs(a.casier, b.casier);
      expect(parCasier).toBeLessThanOrEqual(0);
      if (parCasier === 0) expect(comparerDbs(a.reference, b.reference)).toBeLessThanOrEqual(0);
    }
  });

  it('stable : à casier et référence égaux, ordre d’apparition', () => {
    for (let i = 1; i < triee.length; i++) {
      const a = triee[i - 1] as LigneComptage;
      const b = triee[i] as LigneComptage;
      if (cle(a) === cle(b)) expect(index(a)).toBeLessThan(index(b));
    }
  });

  it('idempotent : trier une liste triée ne change rien', () => {
    expect(trierLignes(triee)).toEqual(triee);
  });

  it('indépendant de l’ordre d’entrée pour les clés (casier, référence)', () => {
    const autre = trierLignes(melanger(entree, mulberry32(graine + 1)));
    expect(autre.map(cle)).toEqual(triee.map(cle));
  });

  it('ne modifie pas l’entrée', () => {
    const copie = structuredClone(entree);
    trierLignes(entree);
    expect(entree).toEqual(copie);
  });
});

describe('trierLignes — volumes', () => {
  it('10 000 lignes triées en moins de 500 ms, sans-casier en tête', () => {
    const lignes = listeAleatoire(99, 10_000);
    const debut = performance.now();
    const triee = trierLignes(lignes);
    const duree = performance.now() - debut;
    expect(duree).toBeLessThan(500);
    expect(triee).toHaveLength(10_000);
    expect(sansCasier(triee[0] as LigneComptage)).toBe(true);
  });

  /*
   * Défaut L4 corrigé : un casier fait de blancs était classé « sans casier » mais comparé
   * ensuite par sa valeur brute (« » < «   »). La clé de comparaison est désormais normalisée.
   */
  it('sans-casier « » et «   » : classés entre eux par référence', () => {
    const l = (casier: string, reference: string): LigneComptage => ({
      fournisseur: 'F',
      constructeur: 'C',
      reference,
      designation: reference,
      casier,
      pmpCentimes: 0,
    });
    expect(trierLignes([l('', 'B'), l('  ', 'A')]).map((x) => x.reference)).toEqual(['A', 'B']);
  });
});

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

const PAR_PAGE = TABLEAU.lignes.nombre;
const BORNES = [0, 1, 39, 40, 41, 80, 81, 400] as const;

describe('pagination — RG-14 / US-07 aux bornes', () => {
  it('40 lignes par page dans le gabarit', () => expect(PAR_PAGE).toBe(40));

  it.each(BORNES)(
    'paginer(%i lignes) : ceil(n/40) pages (min. 1), pleines sauf la dernière',
    (n) => {
      const lignes = Array.from({ length: n }, (_, i) => i);
      const pages = paginer(lignes);
      expect(pages).toHaveLength(Math.max(1, Math.ceil(n / PAR_PAGE)));
      expect(pages.flat()).toEqual(lignes);
      pages.slice(0, -1).forEach((p) => expect(p).toHaveLength(PAR_PAGE));
      const derniere = pages.at(-1) ?? [];
      expect(derniere.length).toBe(n === 0 ? 0 : n - (pages.length - 1) * PAR_PAGE);
      if (n > 0) expect(derniere.length).toBeGreaterThan(0); // pas de page blanche superflue
    },
  );

  it('une seule zone : paginerParZone découpe comme paginer, pour n de 0 à 1 000, avec ou sans rangée total', () => {
    for (let n = 0; n <= 1000; n++) {
      const lignes = Array.from({ length: n }, () => ({ casier: 'A01' }));
      const parZone = (total: boolean) =>
        paginerParZone(lignes, { rangeeTotal: total }).map((p) => p.lignes);
      expect(parZone(false), `n = ${n}`).toEqual(paginer(lignes));
      expect(parZone(true), `n = ${n} + total`).toEqual(paginer(lignes, { rangeeTotal: true }));
      expect(nbPagesSortie(lignes), `n = ${n}`).toBe(paginer(lignes).length);
      expect(nbPagesSortie(lignes, true), `n = ${n} + total`).toBe(
        paginer(lignes, { rangeeTotal: true }).length,
      );
    }
  });

  it('plusieurs zones (listes aléatoires triées) : nbPagesSortie = Σ ⌈lignes du groupe de zone / 40⌉ (+ 1 si la dernière zone remplit sa dernière feuille et qu’il y a un total)', () => {
    const hasard = mulberry32(20261203);
    // '' = sans casier ; ' z' : casier à espace de tête et minuscule (zone Z, triée à part).
    const prefixes = ['', '', '0', 'A', 'B', 'V', 'Z', ' z'];
    const casierAleatoire = (): string => {
      const prefixe = prefixes[Math.floor(hasard() * prefixes.length)] ?? '';
      return prefixe === '' ? '' : `${prefixe}${Math.floor(hasard() * 9)}`;
    };
    for (let essai = 0; essai < 200; essai++) {
      const n = Math.floor(hasard() * 300);
      const lignes = trierLignes(
        Array.from({ length: n }, (_, i) => ({ casier: casierAleatoire(), reference: `R${i}` })),
      );
      // Groupes de lignes consécutives de même zone (« z3 » trié avant « 0… » forme son propre groupe).
      const tailles: number[] = [];
      let zonePrecedente: string | undefined;
      for (const l of lignes) {
        const zone = l.casier.trim().charAt(0).toUpperCase();
        if (zone === zonePrecedente) tailles.push((tailles.pop() ?? 0) + 1);
        else tailles.push(1);
        zonePrecedente = zone;
      }
      const attendu = Math.max(
        1,
        tailles.reduce((s, t) => s + Math.ceil(t / PAR_PAGE), 0),
      );
      const derniere = paginerParZone(lignes).at(-1)?.lignes.length ?? 0;
      expect(nbPagesSortie(lignes), `essai ${essai}`).toBe(attendu);
      expect(nbPagesSortie(lignes, true), `essai ${essai} + total`).toBe(
        attendu + (derniere === PAR_PAGE ? 1 : 0),
      );
    }
  });

  it.each([
    [39, 1],
    [40, 2],
    [41, 2],
    [80, 3],
    [646, 17],
    [240, 7],
  ])('une seule zone, avec rangée de total : %i lignes → %i page(s)', (n, pages) => {
    expect(
      nbPagesSortie(
        Array.from({ length: n }, () => ({ casier: 'Z01' })),
        true,
      ),
    ).toBe(pages);
  });

  it('paginer ne modifie pas l’entrée et accepte un autre pas', () => {
    const lignes = Object.freeze([1, 2, 3, 4, 5]);
    expect(paginer(lignes, { parPage: 2 })).toEqual([[1, 2], [3, 4], [5]]);
    expect(paginer([1, 2, 3, 4], { parPage: 2, rangeeTotal: true })).toEqual([[1, 2], [3, 4], []]);
  });
});

describe('pagination — PDF généré aux bornes 0, 39 et 400', () => {
  const racine = fileURLToPath(new URL('../../', import.meta.url));
  const polices: PolicesListe = {
    regular: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Regular.ttf'))),
    bold: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Bold.ttf'))),
  };
  const entete: EnTeteInventaire = {
    dateInventaire: 'Inventaire du 14/09/2026 à 07:32',
    edition: 'partielle',
    piedGauche: 'SOCIETE TEST - 01 - SITE - UTILISATEUR',
    piedDroit: 'Dealer Business DBS 17 17.01n',
  };
  const ligne = (i: number): LigneComptage => ({
    fournisseur: 'FOUR',
    constructeur: 'CONS',
    reference: `REF${i.toString().padStart(4, '0')}`,
    designation: `ARTICLE ${i}`,
    casier: 'A01',
    pmpCentimes: i,
  });

  it.each([
    [0, 1],
    [39, 1],
    [400, 10],
  ])(
    '%i lignes → %i page(s), « Page n° X » et références réparties 40 par page',
    async (n, nbPages) => {
      const octets = await genererListeComptage({
        entete,
        lignes: Array.from({ length: n }, (_, i) => ligne(i + 1)),
        valeurEcartsCentimes: null,
        dateGeneration: new Date(2026, 10, 26, 14, 30),
        polices,
      });
      expect((await PDFDocument.load(octets)).getPageCount()).toBe(nbPages);
      const pages = await chargerDonnees(octets);
      const parPage = pages.map((p) => p.elements.filter((e) => /^REF\d{4}$/.test(e.texte)).length);
      const attendu = paginer(Array.from({ length: n })).map((p) => p.length);
      expect(parPage).toEqual(attendu);
      pages.forEach((p, i) => {
        const texte = p.elements.map((e) => e.texte).join(' ');
        expect(texte).toMatch(new RegExp(`Page n°\\s*${i + 1}\\b`));
      });
    },
    60_000,
  );
});
