/**
 * Demande 2 — premier VRAI export DBS non trié fourni par la cliente :
 * tests/fixtures/liste_reelle_non_triee.pdf (site SECLIN, 2 pages, 40 + 35 articles).
 * Différences avec le modèle DBS : dernière colonne « PMP » (et non « PA »), bloc des filtres
 * vide, « Listing n° 0 », rangée « Total valorisation » (15259.64, point décimal) sous le
 * tableau de la dernière page. Fichier d'or : tests/attendus/liste_reelle.json
 * (scripts/generer-attendu-liste-reelle.ts), relu à la main contre le PDF.
 */
import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyserListe, preparerListeTriee, traiterListeComptage } from '@/lib/app/traiterListe';
import { formaterRecapitulatif, type FichierDepose } from '@/lib/app/traiterFichier';
import { nomFichierListeTriee, titreListeTriee } from '@/lib/domain/site';
import { trierLignes } from '@/lib/domain/tri';
import type { LigneListe, ResultatLectureListe } from '@/lib/domain/types';
import { repererEntete, type ProfilTableau } from '@/lib/extraction/colonnes';
import type { ElementTexte, PageTexte } from '@/lib/extraction/elementsTexte';
import { regrouperParBande, TOLERANCE_BANDE } from '@/lib/extraction/lignes';
import { lireListeComptage, PROFIL_LISTE } from '@/lib/extraction/lireListeComptage';
import { chargeurNode } from '@/lib/extraction/pdfjsNode';
import { avecIntitulePrix } from '@/lib/generation/dessinerPage';
import { JEU_MODELE_DBS, JEU_TRI } from '@/lib/generation/gabarit';
import { construireListeTriee, genererListeTriee } from '@/lib/generation/genererListeTriee';
import { controlerListe } from '@/lib/validation/controlesListe';
import { lirePolices } from './outils/fabriqueListe';
import { chargerDonnees, chargerFixture, lireAttendu, lireFixture } from './outils/fixtures';

const FIXTURE = 'liste_reelle_non_triee.pdf';
const PIED_SECLIN = 'JACQUELINE SAS - 11 - SECLIN - ALEXANDRE JULIENNE';
/** 28/11/2026 14:30, heure locale. */
const DATE_GENERATION = new Date(2026, 10, 28, 14, 30);
const polices = lirePolices();

interface AttenduListeReelle {
  resume: { nbLignes: number; nbLignesParPage: number[]; nbSansCasier: number };
  ordreTrie: string[];
  resultat: ResultatLectureListe;
}

let pages: PageTexte[];
let reelle: ResultatLectureListe;
let triees: LigneListe[];

beforeAll(async () => {
  pages = await chargerFixture(FIXTURE);
  reelle = lireListeComptage(pages);
  triees = trierLignes(reelle.lignes);
}, 30_000);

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
type Valeurs = readonly [string, string, string, string, string, string, string, string];
const valeurs = (l: LigneListe) => CHAMPS.map((c) => l[c]);
const parReference = (reference: string): LigneListe => {
  const trouvees = reelle.lignes.filter((l) => l.reference === reference);
  expect(trouvees, reference).toHaveLength(1);
  return trouvees[0] as LigneListe;
};

/** Textes d'une bande, joints par une espace. */
const texteBande = (elements: readonly ElementTexte[]) => elements.map((e) => e.texte).join(' ');

/** Profil de relecture de la SORTIE (sans « Qté théo. »). */
const PROFIL_SORTIE: ProfilTableau = {
  ...PROFIL_LISTE,
  obligatoires: PROFIL_LISTE.obligatoires.filter((nom) => nom !== 'qteTheo'),
};

function copiePage(page: PageTexte, numero: number): PageTexte {
  return { ...page, numero, elements: page.elements.map((e) => ({ ...e })) };
}

describe('lecture du vrai fichier (SECLIN, colonne PMP)', () => {
  it('75 articles (40 + 35), 75 rangées tracées, aucune anomalie, bornes par les traits', () => {
    expect(pages).toHaveLength(2);
    expect(reelle.lignes).toHaveLength(75);
    expect(reelle.lignes.filter((l) => l.page === 1)).toHaveLength(40);
    expect(reelle.lignes.filter((l) => l.page === 2)).toHaveLength(35);
    expect(reelle.diagnostic.nbRangeesTableau).toBe(75);
    expect(reelle.anomalies).toEqual([]);
    expect(controlerListe(reelle)).toEqual([]);
    expect(repererEntete(pages[0] as PageTexte, PROFIL_LISTE)?.mode).toBe('traits');
  });

  it('en-tête : Listing n° 0, filtres vides, pied SECLIN, intitulé « PMP », Total valorisation', () => {
    expect(reelle.entete).toEqual({
      dateInventaire: 'Inventaire du 14/09/2026 à 07:38',
      numeroListing: '0',
      filtres: [],
      piedGauche: PIED_SECLIN,
      piedDroit: '',
      intitulePrix: 'PMP',
      totalValorisation: { libelle: 'Total valorisation', valeur: '15259.64' },
    });
  });

  it('identique au fichier d’or relu à la main (tests/attendus/liste_reelle.json)', () => {
    const attendu = lireAttendu<AttenduListeReelle>('liste_reelle.json');
    expect(reelle).toEqual(attendu.resultat);
    expect(attendu.resume).toMatchObject({
      nbLignes: 75,
      nbLignesParPage: [40, 35],
      nbSansCasier: 1,
    });
    expect(triees.map((l) => `${l.casier} | ${l.reference}`)).toEqual(attendu.ordreTrie);
  });

  // Lignes relues à la main sur le PDF (rendu page 1 et page 2), dans l'ordre d'entrée.
  it.each<[string, Valeurs]>([
    [
      '113013',
      [
        'BOREL IND',
        'AUTRES M',
        '113013',
        'KITHOMEGAZ VERTICAL AVEC JAUGE',
        'C01B03',
        '1,00',
        '',
        '0,00',
      ],
    ],
    [
      '801806B',
      [
        'TRIGANO S',
        'TRIGANO S',
        '801806B',
        '1 POMPE IMMERGEE COMET 12V 10L/MIN.',
        'Z16',
        '2,00',
        '',
        '8,82',
      ],
    ],
    [
      '914510',
      [
        'TRIGANO S',
        'TRIGANO S',
        '914510',
        'POMPE A MEMBRANE SHURFLO 12V 7L/MI',
        'Z12',
        '2,00',
        '',
        '76,04',
      ],
    ],
    [
      'M/T29ZH08',
      [
        'TRIGANO M',
        'TRIGANO M',
        'M/T29ZH08',
        'GLACIERE A COMPRESSEUR MESTIC MCC',
        'Z03',
        '1,00',
        '',
        '180,33',
      ],
    ],
    [
      '502523',
      [
        'ANTARES D',
        'TOP ACCE',
        '502523',
        'CONVERTISSEUR 3000W PUR SINUS',
        'Z14',
        '1,00',
        '',
        '539,00',
      ],
    ],
    [
      'R040001',
      ['ALPA', 'TOP ACCE', 'R040001', 'ADDITIF SANITAIRE BIOLOGIQUE S', 'Z11', '4,00', '', '14,24'],
    ],
    [
      'EF4100',
      [
        'ANTARES D',
        'ANTARES D',
        'EF4100',
        'CLIMATISEUR PORTABLE + BATTERI',
        'Z14/X',
        '2,00',
        '',
        '1 063,30',
      ],
    ],
    [
      'EF4120',
      [
        'ANTARES D',
        'ANTARES D',
        'EF4120',
        'BATTERIE POUR CLIMATISEUR PORT',
        'Z14',
        '4,00',
        '',
        '601,07',
      ],
    ],
    [
      '449801089',
      ['SUNROAD', 'CMC', '449801089', 'STORE 6300 4.00M MYSTIC GREY', 'C01C01', '1,00', '', '0,00'],
    ],
    [
      'A0002410',
      ['CMC DISTR', 'CMC', 'A0002410', 'CHAUFFE-EAU GAZ BOILER', 'X', '1,00', '', '516,79'],
    ],
    [
      'A0004695',
      ['CMC DISTR', 'CMC', 'A0004695', 'JOINT FIBRE EAU 12X17 3/8', 'V101C02', '2,00', '', '0,16'],
    ],
    [
      'A0004901',
      ['CMC DISTR', 'CMC', 'A0004901', 'TROUSSE PREMIERS SOINS', 'Z17/A05A00', '14,00', '', '7,80'],
    ],
    [
      'A0007945',
      ['CMC DISTR', 'CMC', 'A0007945', 'ANTENNE X2/39U >A0014703', 'Z13', '1,00', '', '0,00'],
    ],
    [
      'A0020342',
      [
        'CMC DISTR',
        'CMC',
        'A0020342',
        'AVENTA COMPACT 2G 2G BLANC + DIFF C',
        'C02B00',
        '2,00',
        '',
        '1 374,80',
      ],
    ],
    [
      'FE-FORD083 ECS',
      [
        'SAWIKO DE',
        'SAWIKO',
        'FE-FORD083 ECS',
        'FAISCEAU FORD 83',
        'V201A01',
        '1,00',
        '',
        '157,00',
      ],
    ],
    [
      'APDFDSJHZ',
      [
        'CLAIRVAL',
        'CLAIRVAL',
        'APDFDSJHZ',
        '   SPACECAMP SAS ARRIÈRE POUR ME',
        'V201A02',
        '1,00',
        '',
        '318,50',
      ],
    ],
    ['0964043', ['POSSL', 'POSSL', '0964043', 'STORE', 'V101A04', '1,00', '', '0,00']],
    [
      '2063358',
      ['WESTFALIA', 'WESTFALIA', '2063358', 'SUPPORT TABLE NOIR', 'V101A02', '2,00', '', '3,05'],
    ],
    ['730173', ['SUNROAD', 'ACCESTOR', '730173', 'ADAPTATEUR FLAT 4.5M', '', '1,00', '', '186,00']],
    [
      '720759',
      ['SUNROAD', 'ACCESTOR', '720759', 'VOLET EXT PANO B/J/D 2006-', 'Z09', '1,00', '', '60,02'],
    ],
    [
      '2097118-00-0000-',
      [
        'RAPIDO',
        'CAMPEREV',
        '2097118-00-0000-',
        'RESERVOIR EAU PROPRE V710 NEUTRE',
        'V202B04',
        '2,00',
        '',
        '158,45',
      ],
    ],
    [
      '1MDA210039',
      ['RIMOR - LU', 'RIMOR', '1MDA210039', 'ECHELLE INT', 'V201A03', '1,00', '', '57,44'],
    ],
    [
      '020-00070-02',
      [
        'INTERMED',
        'INTERMED',
        '020-00070-02',
        'CAMERA SUR SUPPORT DE PLAQUE B',
        'Z14',
        '1,00',
        '',
        '105,00',
      ],
    ],
    [
      'SUMO1195',
      ['MA-VE FRA', 'MA-VE', 'SUMO1195', 'SUMOSPRING FIAT DUCATO AV', 'Z14', '1,00', '', '219,00'],
    ],
    [
      '1EA1701763Y',
      [
        'BENIMAR',
        'BENIMAR',
        '1EA1701763Y',
        'LOGO TEXTURA 23 / CABINA / IZQ',
        'V101C00',
        '1,00',
        '',
        '1,00',
      ],
    ],
    [
      'EA1701828A',
      ['BENIMAR', 'BENIMAR', 'EA1701828A', 'ADHESIF PAROI', 'V201A03', '1,00', '', '1,00'],
    ],
  ])('ligne %s lue telle qu’imprimée', (reference, attendu) => {
    expect(valeurs(parReference(reference))).toEqual(attendu);
  });

  it('cas pièges : espaces de tête, référence à espace, casier vide / X / composés, PMP 0,00, Comptag vide', () => {
    expect(parReference('APDFDSJHZ').designation).toMatch(/^ +SPACECAMP SAS ARRIÈRE POUR ME$/);
    expect(parReference('FE-FORD083 ECS').casier).toBe('V201A01');
    expect(reelle.lignes.filter((l) => l.casier === '').map((l) => l.reference)).toEqual([
      '730173',
    ]);
    expect(parReference('A0002410').casier).toBe('X');
    expect(parReference('EF4100').casier).toBe('Z14/X');
    expect(parReference('A0004901').casier).toBe('Z17/A05A00');
    expect(reelle.lignes.filter((l) => l.pa.includes(' ')).map((l) => l.pa)).toEqual([
      '1 063,30',
      '1 374,80',
    ]);
    // PMP à 0,00 comptés sur le PDF : 11 en page 1, 8 en page 2.
    expect(reelle.lignes.filter((l) => l.pa === '0,00')).toHaveLength(19);
    expect(reelle.lignes.every((l) => l.comptage === '')).toBe(true);
    // La rangée de total n'est pas un article.
    expect(reelle.lignes.some((l) => /total/i.test(l.texteBrut))).toBe(false);
  });

  it('même lecture sans les traits (mode dégradé) : 75 lignes, total et pied lus', () => {
    const sansTraits = lireListeComptage(pages.map((p) => ({ ...p, traits: [] })));
    expect(sansTraits.anomalies).toEqual([]);
    expect(controlerListe(sansTraits)).toEqual([]);
    expect(sansTraits.lignes.map(valeurs)).toEqual(reelle.lignes.map(valeurs));
    expect(sansTraits.entete).toEqual(reelle.entete);
  });
});

describe('rangée « Total valorisation » : contrôles de lecture', () => {
  it('sur une autre page que la dernière → bloquant', () => {
    const inversees = [copiePage(pages[1] as PageTexte, 1), copiePage(pages[0] as PageTexte, 2)];
    const lecture = lireListeComptage(inversees);
    expect(lecture.anomalies).toContainEqual(
      expect.objectContaining({
        bloquante: true,
        page: 1,
        raison: 'Rangée de total ailleurs que sur la dernière page',
      }),
    );
  });

  it('valeur illisible → bloquant (jamais lue comme article)', () => {
    const page2 = copiePage(pages[1] as PageTexte, 2);
    const valeur = page2.elements.find((e) => e.texte === '15259.64') as ElementTexte;
    valeur.texte = '15259.64 EUR';
    const lecture = lireListeComptage([pages[0] as PageTexte, page2]);
    expect(lecture.lignes).toHaveLength(75);
    expect(lecture.entete.totalValorisation).toBeNull();
    expect(lecture.anomalies).toContainEqual(
      expect.objectContaining({ bloquante: true, raison: 'Rangée de total illisible' }),
    );
  });

  it('absente (modèle DBS) → null, aucune rangée en sortie', async () => {
    const modele = lireListeComptage(await chargerFixture('modele.pdf'));
    expect(modele.entete.totalValorisation).toBeNull();
    expect(modele.entete.intitulePrix).toBe('PA');
  }, 30_000);
});

describe('tri du vrai fichier', () => {
  it('sans casier d’abord, puis ordre DBS des casiers (A01A01 … X, Z01 … Z17/A05A00)', () => {
    expect(triees.map((l) => l.casier)).toEqual([
      '',
      'A01A01',
      'A02A01',
      'A03C02',
      'C01B03',
      'C01B03',
      'C01C00',
      'C01C01',
      'C01C01',
      'C01C02',
      'C01C03',
      'C01C03',
      'C01D00',
      'C01E00',
      'C02A00',
      'C02B00',
      'C02B03',
      'C02C00',
      'C02C00',
      'C02C02',
      'C03A03',
      'D01A00',
      'D01A03',
      'D02B00',
      'D02B00',
      'V101A02',
      'V101A04',
      'V101B03',
      'V101C00',
      'V101C02',
      'V101C04',
      'V201A00',
      'V201A00',
      'V201A01',
      'V201A02',
      'V201A02',
      'V201A03',
      'V201A03',
      'V201A03',
      'V201A03',
      'V201B01',
      'V202B04',
      'X',
      'Z01',
      'Z01',
      'Z01',
      'Z01',
      'Z02',
      'Z02',
      'Z02',
      'Z02',
      'Z03',
      'Z04',
      'Z05',
      'Z07',
      'Z08',
      'Z09',
      'Z11',
      'Z11',
      'Z11',
      'Z12',
      'Z13',
      'Z14',
      'Z14',
      'Z14',
      'Z14',
      'Z14',
      'Z14/X',
      'Z15',
      'Z15',
      'Z16',
      'Z16',
      'Z16',
      'Z16',
      'Z17/A05A00',
    ]);
    // À casier égal, référence dans l'ordre DBS (unités de code).
    expect(triees.filter((l) => l.casier === 'Z14').map((l) => l.reference)).toEqual([
      '020-00070-02',
      '502523',
      'BL1090',
      'EF4120',
      'SUMO1195',
    ]);
    expect(triees[0]?.reference).toBe('730173');
    expect(triees.at(-1)?.reference).toBe('A0004901');
  });

  it('récapitulatif : 75 articles · 1 sans casier · 7 pages (une par zone), total et intitulé repris', () => {
    const resultat = analyserListe(reelle);
    if (resultat.statut !== 'succes') throw new Error(resultat.statut);
    expect(formaterRecapitulatif(resultat.recapitulatif)).toBe(
      '75 articles · 1 sans casier · 7 pages',
    );
    expect(resultat.recapitulatif).toMatchObject({
      dateInventaire: 'Inventaire du 14/09/2026 à 07:38',
      site: 'SECLIN',
      numeroListing: '0',
      intitulePrix: 'PMP',
      totalValorisation: { libelle: 'Total valorisation', valeur: '15259.64' },
    });
  });
});

describe('liste triée produite à partir du vrai fichier', () => {
  let sortie: PageTexte[];
  let nomFichier: string;
  let nbPages: number;

  beforeAll(async () => {
    const liste = await construireListeTriee(reelle, {
      dateGeneration: DATE_GENERATION,
      polices,
    });
    sortie = await chargerDonnees(liste.octets);
    nomFichier = liste.nomFichier;
    nbPages = liste.nbPages;
  }, 30_000);

  /** Lignes de texte de la sortie entre « Comptage n° » et les intitulés (bloc des filtres). */
  function filtresImprimes(page: PageTexte): string[] {
    const entete = repererEntete(page, PROFIL_SORTIE);
    if (entete === null) throw new Error('intitulés introuvables');
    return regrouperParBande(
      page.elements.filter((e) => e.y > 100 && e.y < entete.y - TOLERANCE_BANDE && e.x < 300),
    ).map((b) => texteBande(b.elements));
  }

  it('nom de fichier, 7 pages (une par zone), titre', () => {
    expect(nomFichier).toBe('liste_de_comptage_triee_SECLIN.pdf');
    expect(nomFichierListeTriee(reelle.entete)).toBe('liste_de_comptage_triee_SECLIN.pdf');
    expect(titreListeTriee(reelle.entete)).toBe('liste_de_comptage_triee_SECLIN');
    expect(nbPages).toBe(7);
    expect(sortie).toHaveLength(7);
  });

  it('intitulés : « PMP » conservé, pas de Qté théo. ni de « PA »', () => {
    for (const page of sortie) {
      const entete = repererEntete(page, PROFIL_SORTIE);
      const bande = page.elements.filter((e) => Math.abs(e.y - (entete?.y ?? 0)) <= 1);
      expect(bande.map((e) => e.texte)).toEqual([
        'Fournis.',
        'Constr.',
        'Référence',
        'Désignation',
        'Casier',
        'Comptag',
        'PMP',
      ]);
    }
  });

  it('en-tête : « Comptage n° 0 », filtres = seulement « Tri par casier et référence », pied SECLIN', () => {
    for (const page of sortie) {
      const textes = page.elements.map((e) => e.texte);
      expect(textes).toContain('Comptage n° 0');
      expect(textes).toContain('Inventaire du 14/09/2026 à 07:38');
      expect(textes).toContain(PIED_SECLIN);
      expect(filtresImprimes(page)).toEqual(['Tri par casier et référence']);
    }
  });

  it('une zone par feuille : Sans casier (730173 seule), A, C, D, V, X, puis Z (32 lignes et Total valorisation)', () => {
    const bandesTableau = (page: PageTexte) => {
      const entete = repererEntete(page, PROFIL_SORTIE);
      return regrouperParBande(
        page.elements.filter((e) => e.y > (entete?.y ?? 0) + TOLERANCE_BANDE && e.y < 800),
      );
    };
    // Zone imprimée sur la ligne de « Comptage n° » / « Page n° », et nombre de rangées.
    const resume = sortie.map((page, i) => {
      const comptage = page.elements.find((e) => e.texte === 'Comptage n° 0');
      const zone = page.elements.filter(
        (e) => Math.abs(e.y - (comptage?.y ?? -1)) <= 1 && /^(Zone \S+|Sans casier)$/.test(e.texte),
      );
      expect(page.elements.map((e) => e.texte)).toContain(`Page n° ${i + 1}`);
      const rangees = bandesTableau(page).length - (i === sortie.length - 1 ? 1 : 0);
      return `${zone.map((e) => e.texte).join('+')}:${rangees}`;
    });
    expect(resume).toEqual([
      'Sans casier:1',
      'Zone A:3',
      'Zone C:17',
      'Zone D:4',
      'Zone V:17',
      'Zone X:1',
      'Zone Z:32',
    ]);
    const page1 = bandesTableau(sortie[0] as PageTexte);
    const page2 = bandesTableau(sortie.at(-1) as PageTexte);
    expect(texteBande(page1[0]?.elements ?? [])).toBe(
      'SUNROAD ACCESTOR 730173 ADAPTATEUR FLAT 4.5M 186,00',
    );
    expect(page2).toHaveLength(33);
    expect(texteBande(page2.at(-2)?.elements ?? [])).toBe(
      'CMC DISTR CMC A0004901 TROUSSE PREMIERS SOINS Z17/A05A00 7,80',
    );
    const total = page2.at(-1)?.elements ?? [];
    expect(total.map((e) => e.texte)).toEqual(['Total valorisation', '15 259,64']);
    // Valeur alignée à droite sous PMP, comme les montants ; libellé en petit (corps 7).
    const montant = page2.at(-2)?.elements.at(-1) as ElementTexte;
    const valeur = total[1] as ElementTexte;
    expect(valeur.x + valeur.largeur).toBeCloseTo(montant.x + montant.largeur, 0);
    expect(total.every((e) => e.hauteur === 7)).toBe(true);
    // Rien de tel sur les autres pages.
    for (const page of sortie.slice(0, -1)) {
      expect(page.elements.some((e) => e.texte === 'Total valorisation')).toBe(false);
    }
  });

  it('valeurs des 75 lignes reprises à l’identique (relecture de la sortie, ordre trié)', () => {
    const relu = sortie.flatMap((page) => {
      const entete = repererEntete(page, PROFIL_SORTIE);
      return regrouperParBande(
        page.elements.filter(
          (e) =>
            e.y > (entete?.y ?? 0) + TOLERANCE_BANDE &&
            e.y < 800 &&
            e.texte !== 'Total valorisation',
        ),
      )
        .map((b) => texteBande(b.elements))
        .filter((t) => t !== '15 259,64');
    });
    const attendu = triees.map((l) =>
      [l.fournisseur, l.constructeur, l.reference, l.designation.trim(), l.casier, l.comptage, l.pa]
        .filter((v) => v !== '')
        .join(' ')
        // Les blancs internes (« B249    SY ») sont relus en morceaux séparés.
        .replace(/\s+/g, ' '),
    );
    expect(relu).toEqual(attendu);
  });
});

describe('rangée « Total valorisation » : pagination de la sortie', () => {
  /** Lignes du vrai fichier ramenées à une seule zone (casier Z01). */
  const zoneUnique = (n: number) => reelle.lignes.slice(0, n).map((l) => ({ ...l, casier: 'Z01' }));

  it('dernière page pleine (40 lignes) → page supplémentaire de la même zone avec la seule rangée de total', async () => {
    const quarante = zoneUnique(40);
    const octets = await genererListeTriee({
      entete: reelle.entete,
      lignes: quarante,
      dateGeneration: DATE_GENERATION,
      polices,
    });
    const relues = await chargerDonnees(octets);
    expect(relues).toHaveLength(2);
    expect(relues[0]?.elements.some((e) => e.texte === 'Total valorisation')).toBe(false);
    const textes = relues[1]?.elements.map((e) => e.texte) ?? [];
    expect(textes).toContain('Total valorisation');
    expect(textes).toContain('15 259,64');
    expect(textes).not.toContain('BOREL IND');
    expect(textes).toContain('Zone Z');
    const liste = await construireListeTriee(
      { ...reelle, lignes: quarante, diagnostic: { ...reelle.diagnostic, nbRangeesTableau: 40 } },
      { dateGeneration: DATE_GENERATION, polices },
    );
    expect(liste.nbPages).toBe(2);
  });

  it('39 lignes + total tiennent sur une page', async () => {
    const octets = await genererListeTriee({
      entete: reelle.entete,
      lignes: zoneUnique(39),
      dateGeneration: DATE_GENERATION,
      polices,
    });
    expect((await PDFDocument.load(octets)).getPageCount()).toBe(1);
  });
});

describe('intitulé de la dernière colonne', () => {
  it('avecIntitulePrix : PMP remplace PA ; vide ou identique → jeu inchangé', () => {
    expect(avecIntitulePrix(JEU_TRI, 'PMP').colonnes.at(-1)?.intitule).toBe('PMP');
    expect(avecIntitulePrix(JEU_TRI, 'PA')).toBe(JEU_TRI);
    expect(avecIntitulePrix(JEU_TRI, '')).toBe(JEU_TRI);
    expect(avecIntitulePrix(JEU_MODELE_DBS, 'PMP').colonnes.map((c) => c.intitule)).toEqual([
      'Fournis.',
      'Constr.',
      'Référence',
      'Désignation',
      'Casier',
      'Qté théo.',
      'Comptag',
      'PMP',
    ]);
    // Le jeu partagé n'est jamais modifié.
    expect(JEU_TRI.colonnes.at(-1)?.intitule).toBe('PA');
  });

  it('colonne finale introuvable → message « PA ou PMP »', () => {
    const page = copiePage(pages[0] as PageTexte, 1);
    const pmp = page.elements.find((e) => e.texte === 'PMP') as ElementTexte;
    pmp.texte = 'PRIX';
    const lecture = lireListeComptage([page]);
    expect(lecture.anomalies).toContainEqual(
      expect.objectContaining({ raison: 'Colonnes introuvables : PA ou PMP' }),
    );
  });
});

describe('orchestration (page « Trier la liste des pièces non comptées »)', () => {
  function fichier(nom: string, contenu: Uint8Array): FichierDepose {
    return { name: nom, size: contenu.length, arrayBuffer: async () => contenu.slice().buffer };
  }

  it('dépôt du vrai fichier → succès, puis liste triée liste_de_comptage_triee_SECLIN.pdf', async () => {
    const resultat = await traiterListeComptage([fichier(FIXTURE, lireFixture(FIXTURE))], {
      chargeur: chargeurNode,
    });
    if (resultat.statut !== 'succes') throw new Error(JSON.stringify(resultat));
    expect(resultat.avertissements).toEqual([]);
    expect(formaterRecapitulatif(resultat.recapitulatif)).toBe(
      '75 articles · 1 sans casier · 7 pages',
    );
    const liste = await preparerListeTriee(resultat.lecture, {
      dateGeneration: DATE_GENERATION,
      telecharger: async (chemin) => (chemin.endsWith('Bold.ttf') ? polices.bold : polices.regular),
    });
    expect(liste.nomFichier).toBe('liste_de_comptage_triee_SECLIN.pdf');
    expect(liste.nbArticles).toBe(75);
    expect(liste.nbPages).toBe(7);
  }, 30_000);
});
