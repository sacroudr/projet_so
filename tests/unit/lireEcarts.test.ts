import { beforeAll, describe, expect, it } from 'vitest';
import type { LigneEcart, ResultatLecture } from '@/lib/domain/types';
import type { PageTexte } from '@/lib/extraction/elementsTexte';
import { extraireTraits, normaliserElements } from '@/lib/extraction/elementsTexte';
import { lireEcarts } from '@/lib/extraction/lireEcarts';
import { colonneDe } from '@/lib/extraction/lignes';
import { reperer } from '@/lib/extraction/colonnes';
import { controler, estBloquant, sommeMontants } from '@/lib/validation/controles';
import { chargerFixture, lireAttendu } from './outils/fixtures';

interface FichierOr {
  resume: { nbLignes: number; sommeMontantsCentimes: number; valeurEcartsCentimes: number };
  resultat: ResultatLecture;
}

const pages: Record<string, PageTexte[]> = {};
const resultats: Record<string, ResultatLecture> = {};

beforeAll(async () => {
  for (const nom of ['exemple1', 'exemple2', 'exemple3']) {
    pages[nom] = await chargerFixture(`${nom}.pdf`);
    resultats[nom] = lireEcarts(pages[nom] ?? []);
  }
}, 60_000);

function r(nom: string): ResultatLecture {
  const resultat = resultats[nom];
  if (resultat === undefined) throw new Error(`${nom} non chargé`);
  return resultat;
}

function parReference(nom: string, reference: string): LigneEcart {
  const trouvee = r(nom).lignes.find((l) => l.reference === reference);
  if (trouvee === undefined) throw new Error(`${reference} introuvable dans ${nom}`);
  return trouvee;
}

describe.each([
  ['exemple1', 646, -3708700, -3708700, 17, [18, 19, 20, 21, 22, 23]],
  ['exemple2', 240, -412854, -412853, 7, [8, 9, 10]],
  ['exemple3', 38, 4232, 4232, 1, []],
] as const)('%s', (nom, nbLignes, somme, valeur, nbPagesEcarts, ignorees) => {
  it('est identique au fichier d’or', () => {
    expect(r(nom)).toEqual(lireAttendu<FichierOr>(`${nom}.json`).resultat);
  });

  it(`${nbLignes} articles, aucune ligne illisible, une ligne par date`, () => {
    expect(r(nom).lignes).toHaveLength(nbLignes);
    expect(r(nom).anomalies).toEqual([]);
    expect(r(nom).diagnostic.nbDatesTrouvees).toBe(nbLignes);
  });

  it('total : Σ Mont. Ecart et « Valeur des écarts »', () => {
    expect(sommeMontants(r(nom).lignes)).toBe(somme);
    expect(r(nom).valeurEcartsCentimes).toBe(valeur);
  });

  it('pages d’écarts lues, pages « Réajustement valeur stock » ignorées', () => {
    expect(r(nom).diagnostic.pagesEcarts).toHaveLength(nbPagesEcarts);
    expect(r(nom).diagnostic.pagesIgnorees).toEqual(ignorees);
    for (const n of ignorees) expect(r(nom).lignes.some((l) => l.page === n)).toBe(false);
  });

  it('contrôles : aucune anomalie bloquante', () => {
    expect(estBloquant(controler(r(nom)))).toBe(false);
  });
});

describe('exemple1 — cas pièges', () => {
  it('en-tête et pied de page DBS 16', () => {
    expect(r('exemple1').entete).toEqual({
      dateInventaire: 'Inventaire du 19/12/2025 à 07:43',
      edition: 'definitive',
      piedGauche: 'JACQUELINE SAS - 09 - AMIENS - DURY - SACROUD SONYA',
      piedDroit: 'Dealer Business DBS 16 16.01M',
    });
  });

  it('références avec espaces ou points séparées de la désignation', () => {
    expect(parReference('exemple1', '30.100 MCK X250VIA')).toMatchObject({
      designation: 'ATTACHE REMORQUE COMPLET MCK X',
      montantEcartCentimes: -63900,
    });
    expect(parReference('exemple1', '30.100').designation).toBe('ATTACHE REMORQUE MCK X230 X244');
    expect(parReference('exemple1', '35.450 X250').designation).toBe(
      'FAISCEAU FIAT X250 APRES 2007',
    );
    expect(parReference('exemple1', 'JANTES BLACK')).toMatchObject({
      designation: 'KISO 6.5*16 5*118 ET66',
      localisation: '',
      pmpCentimes: 13750,
    });
    expect(parReference('exemple1', '016428').designation).toBe('016427');
  });

  it('localisations composées ou tronquées', () => {
    expect(parReference('exemple1', 'E002').localisation).toBe('Z19/');
    expect(parReference('exemple1', 'AA0110').localisation).toBe('Z13/E01H01/W');
    expect(parReference('exemple1', 'TV1982').localisation).toBe('E01F00/V201E0');
    expect(parReference('exemple1', 'B933MHW-D25').localisation).toBe('VITRINE');
    expect(parReference('exemple1', '2049113').localisation).toBe('F');
  });

  it('quantités décimales ou négatives', () => {
    expect(parReference('exemple1', '22210907')).toMatchObject({
      qteTheoCentiemes: 298,
      ecartCentiemes: -298,
      montantEcartCentimes: -9652,
    });
    expect(parReference('exemple1', '2333B')).toMatchObject({
      qteTheoCentiemes: 150,
      ecartCentiemes: 50,
    });
    expect(parReference('exemple1', '98683-116').qteTheoCentiemes).toBe(-100);
  });

  it('textes conservés tels quels : guillemets doublés, encodage DBS, espaces de tête', () => {
    expect(parReference('exemple1', 'A0004020').designation).toBe('"BRIQUET TORCHE """"CONEY"""""');
    expect(parReference('exemple1', '816764').designation).toBe('BOUTON + ROSACE Ã˜26MM-16MM');
    expect(parReference('exemple1', '98683-116').designation).toBe(
      '    1 MANIVELLES+RALLONGES IVOIRE',
    );
    expect(parReference('exemple1', '98683-112').designation).toBe('MANIVELLES+RALLONGES BLANCHES');
  });

  it('montants avec séparateur de milliers ; Mont. vide quand PMP = 0', () => {
    expect(parReference('exemple1', 'BL1150')).toMatchObject({
      pmpCentimes: 119901,
      montantEcartCentimes: 119901,
    });
    expect(parReference('exemple1', 'XVN237494D')).toMatchObject({
      pmpCentimes: 0,
      montantEcartCentimes: null,
    });
  });

  it('première et dernière ligne', () => {
    expect(r('exemple1').lignes[0]).toMatchObject({
      page: 1,
      reference: '005581',
      localisation: 'Z09',
      date: '19/12/2025',
    });
    expect(r('exemple1').lignes.at(-1)).toMatchObject({
      page: 17,
      reference: 'YN8821',
      montantEcartCentimes: -1924,
    });
  });
});

describe('exemple2 — cas pièges', () => {
  it('pied de page DBS 17 et « Valeur des écarts » seule en page 7', () => {
    expect(r('exemple2').entete.piedGauche).toBe(
      'JACQUELINE SAS - 11 - SECLIN - ALEXANDRE JULIENNE',
    );
    expect(r('exemple2').entete.piedDroit).toBe('Dealer Business DBS 17 17.01n');
    expect(r('exemple2').lignes.some((l) => l.page === 7)).toBe(false);
    expect(r('exemple2').valeurEcartsCentimes).toBe(-412853);
  });

  it('cas particuliers', () => {
    expect(parReference('exemple2', 'FE-FORD083 ECS').designation).toBe('FAISCEAU FORD 83');
    expect(parReference('exemple2', 'AT1000').localisation).toBe('Z14/A02A03/V101B04');
    expect(parReference('exemple2', '3185430').designation).toBe('BETTFUß');
    expect(parReference('exemple2', 'A0002814')).toMatchObject({
      pmpCentimes: 161420,
      montantEcartCentimes: 161420,
    });
    expect(parReference('exemple2', '812134B').designation).toBe('1 CARTOUCHE CERAMIQUE Ø35 P');
  });

  it('25 lignes à Mont. Ecart vide, toutes à PMP 0', () => {
    const vides = r('exemple2').lignes.filter((l) => l.montantEcartCentimes === null);
    expect(vides).toHaveLength(25);
    expect(vides.every((l) => l.pmpCentimes === 0)).toBe(true);
  });

  it('écart d’arrondi DBS de 0,01 sur le total ignoré : aucune anomalie', () => {
    expect(controler(r('exemple2'))).toEqual([]);
  });
});

describe('exemple3 — édition partielle', () => {
  it('en-tête', () => {
    expect(r('exemple3').entete).toEqual({
      dateInventaire: 'Inventaire du 14/09/2026 à 07:32',
      edition: 'partielle',
      piedGauche: "JACQUELINE SAS - 13 - CAMPING CAR DE L'ODON - Mathieu ROUSSELET",
      piedDroit: 'Dealer Business DBS 17 17.01n',
    });
  });

  it('colonnes « Page » et « Date / heure » repérées par intitulé', () => {
    const noms = reperer(pages.exemple3?.[0] as PageTexte).map((c) => c.nom);
    expect(noms).toContain('page');
    expect(noms).toContain('date');
    expect(noms).toHaveLength(14);
  });

  it('ligne 330058 (requirements §6)', () => {
    expect(parReference('exemple3', '330058')).toMatchObject({
      fournisseur: 'SUNROADEQUIP',
      constructeur: 'ACCESTORE',
      designation: 'LYRE HAUTE PRESSION 70 CM',
      localisation: 'A02B00',
      date: '14/09/2026 07:32',
      pmpCentimes: 1060,
    });
  });

  it('« RD 082 080 0 » et 5 lignes sans localisation', () => {
    expect(parReference('exemple3', 'RD 082 080 0').designation).toBe('BONDE ECOULEMENT');
    expect(
      r('exemple3')
        .lignes.filter((l) => l.localisation === '')
        .map((l) => l.reference)
        .sort(),
    ).toEqual(['55560000', '801403', '911520', '915223', 'A0007796']);
  });
});

describe('briques élémentaires', () => {
  it('normaliserElements : origine haut-gauche, blancs écartés', () => {
    const items = [
      { str: 'ABC', transform: [7, 0, 0, 7, 10, 500], width: 12 },
      { str: '  ', transform: [7, 0, 0, 7, 22, 500], width: 3 },
      { type: 'beginMarkedContent' },
    ];
    expect(normaliserElements(items, 595)).toEqual([
      { texte: 'ABC', x: 10, y: 95, largeur: 12, hauteur: 7 },
    ]);
  });

  it('extraireTraits : suit la matrice courante et ne garde que les verticales', () => {
    const ops = { save: 1, restore: 2, transform: 3, constructPath: 4 };
    // Rectangle 10 × 20 dessiné à (100, 0) après translation (0, 100) : x = 100 et 110.
    const chemin = new Float32Array([0, 100, 0, 1, 110, 0, 1, 110, 20, 1, 100, 20, 4]);
    const traits = extraireTraits(
      [1, 3, 4, 2],
      [null, [1, 0, 0, 1, 0, 100], [22, [chemin], null], null],
      ops,
      200,
    );
    expect(traits.map((t) => t.x).sort((a, b) => a - b)).toEqual([100, 110]);
    expect(traits[0]).toMatchObject({ yHaut: 80, yBas: 100 });
  });

  it('colonneDe : texte par bord gauche, nombre par bord droit', () => {
    const colonnes = [
      { nom: 'reference', xDebut: 150, xFin: 224, alignement: 'gauche' },
      { nom: 'designation', xDebut: 224, xFin: 346, alignement: 'gauche' },
      { nom: 'ecart', xDebut: 687, xFin: 725, alignement: 'droite' },
      { nom: 'pmp', xDebut: 725, xFin: 765, alignement: 'droite' },
    ] as const;
    const element = (x: number, largeur: number) => ({ texte: 't', x, y: 0, largeur, hauteur: 7 });
    expect(colonneDe(element(153, 100), colonnes)?.nom).toBe('reference'); // déborde à droite
    expect(colonneDe(element(715, 46), colonnes)?.nom).toBe('pmp'); // déborde à gauche
  });
});

describe('lignes illisibles ou incomplètes (pages exemple3 altérées)', () => {
  function pagesAlterees(alterer: (texte: string) => string | null): PageTexte[] {
    return (pages.exemple3 ?? []).map((page) => ({
      ...page,
      elements: page.elements.flatMap((e) => {
        const texte = alterer(e.texte);
        return texte === null ? [] : [{ ...e, texte }];
      }),
    }));
  }

  it('un nombre illisible bloque, avec page et texte brut', () => {
    const resultat = lireEcarts(pagesAlterees((t) => (t === '-18,90' ? '-18,9O' : t)));
    expect(resultat.lignes).toHaveLength(37);
    expect(resultat.anomalies).toHaveLength(1);
    expect(resultat.anomalies[0]).toMatchObject({ page: 1, bloquante: true });
    expect(resultat.anomalies[0]?.texteBrut).toContain('RD 082 080 0');
    expect(resultat.anomalies[0]?.raison).toContain('Mont. Ecart illisible');
    // La ligne rejetée garde sa date : le contrôle nb lignes / nb dates bloque aussi.
    expect(estBloquant(controler(resultat))).toBe(true);
  });

  it('une référence absente est signalée par les contrôles', () => {
    const resultat = lireEcarts(pagesAlterees((t) => (t === 'RD1071750' ? null : t)));
    expect(resultat.lignes).toHaveLength(38);
    const anomalies = controler(resultat);
    expect(anomalies.some((a) => a.bloquante && a.raison.includes('référence absente'))).toBe(true);
  });
});
