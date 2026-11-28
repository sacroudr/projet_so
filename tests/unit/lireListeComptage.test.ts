import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { trierLignes } from '@/lib/domain/tri';
import type { LigneListe, ResultatLectureListe } from '@/lib/domain/types';
import { ErreurLecture } from '@/lib/erreurs';
import { repererEntete } from '@/lib/extraction/colonnes';
import type { PageTexte } from '@/lib/extraction/elementsTexte';
import { lireEcarts } from '@/lib/extraction/lireEcarts';
import { lireListeComptage, PROFIL_LISTE } from '@/lib/extraction/lireListeComptage';
import { JEU_MODELE_DBS } from '@/lib/generation/gabarit';
import { genererListeDbs } from '@/lib/generation/genererListeTriee';
import { MESSAGES } from '@/lib/messages';
import { controlerListe } from '@/lib/validation/controlesListe';
import {
  DATE_EXPORT_DBS,
  fabriquerListeMelangee,
  fabriquerPetiteListeMelangee,
  lirePolices,
  NB_LIGNES_PETITE_LISTE,
} from './outils/fabriqueListe';
import { chargerDonnees, chargerFixture } from './outils/fixtures';

const CHAMPS = [
  'fournisseur',
  'constructeur',
  'reference',
  'designation',
  'casier',
  'qteTheo',
  'comptage',
  'pa',
] as const;

/** Valeurs d'une ligne, sans la page ni le texte brut (qui dépendent de la mise en page). */
const valeurs = (l: LigneListe) => CHAMPS.map((c) => l[c]);
const cleTri = (l: LigneListe) => `${l.casier.trim()}\u0000${l.reference}`;

let pagesModele: PageTexte[];
let modele: ResultatLectureListe;

beforeAll(async () => {
  pagesModele = await chargerFixture('modele.pdf');
  modele = lireListeComptage(pagesModele);
}, 30_000);

function attendreErreur(action: () => unknown, code: string, renvoi?: string): void {
  let erreur: unknown;
  try {
    action();
  } catch (e) {
    erreur = e;
  }
  expect(erreur).toBeInstanceOf(ErreurLecture);
  expect((erreur as ErreurLecture).code).toBe(code);
  expect((erreur as ErreurLecture).renvoi).toBe(renvoi);
}

describe('lireListeComptage — modele.pdf (liste DBS réelle, 28 pages)', () => {
  it('lit les 1 094 lignes des 28 pages, sans anomalie, traits du tableau lus', () => {
    expect(pagesModele).toHaveLength(28);
    expect(modele.lignes).toHaveLength(1094);
    expect(modele.anomalies).toEqual([]);
    expect(controlerListe(modele)).toEqual([]);
    expect(modele.diagnostic.pagesListe).toHaveLength(28);
    expect(modele.diagnostic.pagesIgnorees).toEqual([]);
    expect(repererEntete(pagesModele[0] as PageTexte, PROFIL_LISTE)?.mode).toBe('traits');
  });

  it('complétude : 1 094 rangées tracées = 1 094 lignes lues ; 40 par page, 14 sur la dernière', () => {
    expect(modele.diagnostic.nbRangeesTableau).toBe(1094);
    const parPage = new Map<number, number>();
    for (const l of modele.lignes) parPage.set(l.page, (parPage.get(l.page) ?? 0) + 1);
    expect([...parPage.values()].slice(0, 27).every((n) => n === 40)).toBe(true);
    expect(parPage.get(28)).toBe(14);
  });

  it('en-tête : « Le … » ignoré, inventaire, listing, 7 filtres, pied gauche seul', () => {
    expect(modele.entete).toEqual({
      dateInventaire: 'Inventaire du 20/11/2026 à 17:14',
      numeroListing: '1',
      filtres: [
        'Tri par casier et référence',
        'Tous les constructeurs',
        'Tous les fournisseurs',
        'Tous les casiers',
        'Toutes les familles',
        'Toutes les sous-familles',
        'Toutes les références',
      ],
      piedGauche: "JACQUELINE SAS - 13 - CAMPING CAR DE L'ODON - SACROUD SONYA",
      piedDroit: '',
    });
  });

  it('première et dernière lignes, valeurs telles qu’imprimées (coupes DBS comprises)', () => {
    expect(valeurs(modele.lignes[0] as LigneListe)).toEqual([
      'AUBERT A',
      'AUTRES M',
      '0000050901564',
      'COLLECTION VIS',
      '',
      '1,00',
      '',
      '56,76',
    ]);
    expect(valeurs(modele.lignes.at(-1) as LigneListe)).toEqual([
      'FRANCE PA',
      'AUTRES M',
      'FP2026FR',
      'FRANCE PASSION 2026',
      'Z20',
      '4,00',
      '',
      '18,40',
    ]);
  });

  it.each([
    ['référence à espaces', '133 18041', { designation: 'NETTOYANT HAFTREINIGER', casier: '' }],
    ['référence à espaces multiples', '8063 51 001 00', { designation: 'VASE EXPANSION' }],
    ['casier « 0 », Qté théo. négative', 'A0007796', { casier: '0', qteTheo: '-7,00', pa: '7,75' }],
    ['casier composé', '50017735300', { casier: 'A03B00/V201A02', pa: '11,22' }],
    ['PA avec séparateur de milliers', 'A0020348', { casier: 'B01A01', pa: '1 374,80' }],
    ['PA avec séparateur de milliers (2)', 'NR-137904-CE', { casier: 'W', pa: '1 437,50' }],
    [
      'désignation coupée par DBS',
      '9020 51013 00',
      { designation: 'RESERVOIR D EGALISATION DE PRESSIO' },
    ],
    [
      'caractère Ø',
      '814388B',
      { designation: 'VANNE DE VIDANGE DOUBLE UNIQUICK Ø', casier: 'Z16/V201A02' },
    ],
    [
      'fournisseur à tiret coupé',
      '90217709500',
      { fournisseur: 'ELIOS - DIS', constructeur: 'ELIOS' },
    ],
  ])('cas piège : %s (%s)', (_cas, reference, attendu) => {
    const ligne = modele.lignes.find((l) => l.reference === reference);
    expect(ligne).toMatchObject({ reference, comptage: '', ...attendu });
  });

  it('19 sans casier, 8 Qté théo. négatives, Comptag toujours vide', () => {
    expect(modele.lignes.filter((l) => l.casier.trim() === '')).toHaveLength(19);
    expect(modele.lignes.filter((l) => l.qteTheo.startsWith('-'))).toHaveLength(8);
    expect(modele.lignes.every((l) => l.comptage === '')).toBe(true);
  });

  it('mode dégradé (sans traits) : mêmes lignes, même en-tête, aucune anomalie', () => {
    const sansTraits = pagesModele.map((p) => ({ ...p, traits: [] }));
    expect(repererEntete(sansTraits[0] as PageTexte, PROFIL_LISTE)?.mode).toBe('donnees');
    const degrade = lireListeComptage(sansTraits);
    expect(degrade.anomalies).toEqual([]);
    expect(degrade.entete).toEqual(modele.entete);
    expect(degrade.lignes.map(valeurs)).toEqual(modele.lignes.map(valeurs));
    expect(degrade.diagnostic.nbRangeesTableau).toBe(1094);
  });

  it('le modèle est déjà dans l’ordre DBS ; 4 égalités casier + référence (deux fournisseurs)', () => {
    expect(trierLignes(modele.lignes)).toEqual(modele.lignes);
    const effectifs = new Map<string, LigneListe[]>();
    for (const l of modele.lignes)
      effectifs.set(cleTri(l), [...(effectifs.get(cleTri(l)) ?? []), l]);
    const egalites = [...effectifs.values()].filter((g) => g.length > 1);
    expect(egalites.map((g) => `${g[0]?.casier} ${g[0]?.reference} ×${g.length}`)).toEqual([
      'Z11 A0000419 ×2',
      'Z11 A0000823 ×2',
      'Z11 A0003281 ×2',
      'Z17 A0006907 ×2',
    ]);
  });
});

describe('lireListeComptage — refus et renvois (D2-10)', () => {
  it('un état « Ecarts d’inventaire » est refusé avec renvoi vers l’autre onglet', async () => {
    const pages = await chargerFixture('exemple3.pdf');
    attendreErreur(() => lireListeComptage(pages), 'etatEcartsSurTri', 'ecarts');
  });

  it('réciproque : une liste de comptage sur la page des écarts → pasEtatEcarts, renvoi tri', () => {
    let erreur: unknown;
    try {
      lireEcarts(pagesModele);
    } catch (e) {
      erreur = e;
    }
    expect(erreur).toMatchObject({
      code: 'pasEtatEcarts',
      message: MESSAGES.pasEtatEcarts,
      renvoi: 'triListe',
    });
  });

  it('un PDF texte quelconque → pasListeComptage, sans renvoi', async () => {
    const doc = await PDFDocument.create();
    const police = await doc.embedFont(StandardFonts.Helvetica);
    doc.addPage().drawText('Facture n° 12', { x: 50, y: 700, size: 12, font: police });
    const pages = await chargerDonnees(await doc.save());
    attendreErreur(() => lireListeComptage(pages), 'pasListeComptage', undefined);
  });

  it('aucun texte → pdfScanne', () => {
    const vide = pagesModele.map((p) => ({ ...p, elements: [] }));
    attendreErreur(() => lireListeComptage(vide), 'pdfScanne', undefined);
  });
});

describe('lireListeComptage — filets de sécurité (jamais de liste incomplète)', () => {
  /** Modèle dont la page 1 est transformée. */
  function avecPage1(transformer: (p: PageTexte) => PageTexte): ResultatLectureListe {
    return lireListeComptage(pagesModele.map((p) => (p.numero === 1 ? transformer(p) : p)));
  }
  const yLigne2 = 245.7;
  const surLigne2 = (y: number) => Math.abs(y - yLigne2) < 1;

  it('une rangée tracée dont le texte manque → bloquant (1 094 rangées, 1 093 lignes)', () => {
    const resultat = avecPage1((p) => ({
      ...p,
      elements: p.elements.filter((e) => !surLigne2(e.y)),
    }));
    expect(resultat.lignes).toHaveLength(1093);
    expect(controlerListe(resultat)).toContainEqual(
      expect.objectContaining({
        bloquante: true,
        portee: 'etat',
        raison: '1 rangée du tableau n’a pas pu être lue (1094 rangées, 1093 lignes lues)',
      }),
    );
  });

  it('PA illisible → ligne bloquante avec page et texte brut', () => {
    const resultat = avecPage1((p) => ({
      ...p,
      elements: p.elements.map((e) =>
        surLigne2(e.y) && e.texte === '7,25' ? { ...e, texte: '7,2X' } : e,
      ),
    }));
    expect(resultat.anomalies).toEqual([
      expect.objectContaining({
        page: 1,
        bloquante: true,
        portee: 'ligne',
        texteBrut: 'BENIMAR BENIMAR 10P10006041000 AUTOCOLLANT -1,00 7,2X',
        raison: 'Ligne illisible : PA illisible (« 7,2X »)',
      }),
    ]);
  });

  it('Casier fusionné à la Désignation par pdf.js → « à cheval », bloquant (pas « sans casier »)', async () => {
    // Imprimée en Arimo intégrée (plus large que l'Helvetica de DBS), une Désignation pleine
    // finit à moins de 4,2 pt du Casier : pdf.js fusionne les deux cellules en un seul morceau.
    const lignes = modele.lignes.filter((l) => l.reference === 'ID337650');
    const octets = await genererListeDbs({
      entete: modele.entete,
      lignes,
      filtres: modele.entete.filtres,
      dateGeneration: DATE_EXPORT_DBS,
      polices: lirePolices(),
      jeu: JEU_MODELE_DBS,
      titre: 'LISTE DE COMPTAGE',
    });
    const resultat = lireListeComptage(await chargerDonnees(octets));
    expect(resultat.lignes).toEqual([]);
    expect(resultat.anomalies).toEqual([
      expect.objectContaining({
        bloquante: true,
        raison:
          'Ligne illisible : texte à cheval sur deux colonnes (« ENTRETOISE DE MONTAGE POUR INSTALL W »)',
      }),
    ]);
  });

  it('bloc des filtres absent ou trop long → bloquant', () => {
    expect(controlerListe({ ...modele, entete: { ...modele.entete, filtres: [] } })).toContainEqual(
      expect.objectContaining({ bloquante: true, raison: 'Bloc des filtres introuvable' }),
    );
    const huit = [...modele.entete.filtres, 'Tous les emplacements'];
    expect(
      controlerListe({ ...modele, entete: { ...modele.entete, filtres: huit } }),
    ).toContainEqual(
      expect.objectContaining({
        bloquante: true,
        raison: 'Bloc des filtres de 8 lignes (7 au plus)',
      }),
    );
  });

  it('deux dates d’inventaire → bloquant ; doublon exact → simple avertissement', () => {
    const diagnostic = {
      ...modele.diagnostic,
      datesInventaire: ['Inventaire du A', 'Inventaire du B'],
    };
    expect(controlerListe({ ...modele, diagnostic })).toContainEqual(
      expect.objectContaining({
        bloquante: true,
        raison: "Plusieurs dates d'inventaire différentes dans la même liste",
      }),
    );
    const premiere = modele.lignes[0] as LigneListe;
    const lignes = [...modele.lignes, { ...premiere, page: 28 }];
    const avecDoublon = {
      ...modele,
      lignes,
      diagnostic: { ...modele.diagnostic, nbRangeesTableau: 1095 },
    };
    expect(controlerListe(avecDoublon)).toEqual([
      expect.objectContaining({
        bloquante: false,
        raison: expect.stringMatching(/^Doublon exact/),
      }),
    ]);
  });
});

describe('listes mélangées fabriquées à partir du modèle (entrée réaliste, avec Qté théo.)', () => {
  it('liste complète : 1 094 lignes relues à l’identique, puis triées dans l’ordre du modèle', async () => {
    const melangee = await fabriquerListeMelangee(modele);
    const pages = await chargerDonnees(melangee.octets);
    expect(pages).toHaveLength(28);
    const lue = lireListeComptage(pages);
    expect(lue.anomalies).toEqual([]);
    expect(controlerListe(lue)).toEqual([]);
    expect(lue.entete.filtres[0]).toBe('Tri par fournisseur et référence');
    expect(lue.lignes.map(valeurs)).toEqual(melangee.lignes.map(valeurs));
    // Bien mélangée : moins de 1 % des lignes à leur place d'origine.
    const aSaPlace = melangee.lignes.filter((l, i) => l === modele.lignes[i]).length;
    expect(aSaPlace).toBeLessThan(11);

    const triee = trierLignes(lue.lignes);
    // Mêmes clés de tri, rang par rang, que le modèle DBS.
    expect(triee.map(cleTri)).toEqual(modele.lignes.map(cleTri));
    // Aux égalités casier + référence près, exactement les lignes du modèle.
    expect([...triee.map((l) => valeurs(l).join('|'))].sort()).toEqual(
      [...modele.lignes.map((l) => valeurs(l).join('|'))].sort(),
    );
    // Égalités : ordre d'apparition dans l'entrée mélangée (tri stable, D2-05).
    for (let i = 0; i < triee.length; i++) {
      const attendue = modele.lignes[i] as LigneListe;
      const obtenue = triee[i] as LigneListe;
      if (valeurs(obtenue).join('|') === valeurs(attendue).join('|')) continue;
      const groupe = lue.lignes.filter((l) => cleTri(l) === cleTri(obtenue));
      expect(groupe.length).toBeGreaterThan(1);
      const rangDansTriee = triee.filter((l) => cleTri(l) === cleTri(obtenue)).indexOf(obtenue);
      expect(groupe.indexOf(obtenue)).toBe(rangDansTriee);
    }
  }, 30_000);

  it('petite liste de 2 pages : 60 lignes, cas pièges présents, tri = ordre du modèle', async () => {
    const petite = await fabriquerPetiteListeMelangee(modele);
    expect(petite.lignes).toHaveLength(NB_LIGNES_PETITE_LISTE);
    const pages = await chargerDonnees(petite.octets);
    expect(pages).toHaveLength(2);
    const lue = lireListeComptage(pages);
    expect(lue.anomalies).toEqual([]);
    expect(lue.lignes.map(valeurs)).toEqual(petite.lignes.map(valeurs));
    for (const piege of ['0', 'A03B00/V201A02']) {
      expect(lue.lignes.some((l) => l.casier === piege)).toBe(true);
    }
    expect(lue.lignes.some((l) => l.pa === '1 374,80')).toBe(true);
    expect(lue.lignes.some((l) => l.qteTheo.startsWith('-'))).toBe(true);
    expect(lue.lignes.filter((l) => l.casier === 'Z11' && l.reference === 'A0000419')).toHaveLength(
      2,
    );

    const ordreModele = modele.lignes.filter((l) => petite.lignes.includes(l));
    expect(trierLignes(lue.lignes).map(cleTri)).toEqual(ordreModele.map(cleTri));
  });

  it('les fixtures tests/fixtures/liste_melangee*.pdf sont celles de la fabrique (pas de dérive)', async () => {
    const racine = fileURLToPath(new URL('../../', import.meta.url));
    for (const [fichier, fabrique] of [
      ['liste_melangee_2p.pdf', fabriquerPetiteListeMelangee],
      ['liste_melangee.pdf', fabriquerListeMelangee],
    ] as const) {
      const octets = new Uint8Array(readFileSync(join(racine, 'tests', 'fixtures', fichier)));
      const lue = lireListeComptage(await chargerDonnees(octets));
      expect(lue.lignes.map(valeurs)).toEqual((await fabrique(modele)).lignes.map(valeurs));
    }
  }, 30_000);
});
