/**
 * Demande 4 — contrôle du stock après inventaire : lecteur xlsx maison, reconnaissance des
 * exports DBS, calculs (§3) et classement (§4) sur les exemples réels de Caen-Verson (§5),
 * affectation des fichiers, cohérence, classeur Excel généré puis relu.
 */
import { strToU8, unzipSync, zipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  affecter,
  ajouterFichiers,
  DEPOT_VIDE,
  estPret,
  inverser,
  lancerControle,
  lireFichierExport,
  retirerFichier,
  TAILLE_MAX_FICHIER_OCTETS,
  verifierCoherence,
  type ControleStockTermine,
  type FichierReconnu,
} from '@/lib/app/traiterControleStock';
import { CAUSES, controlerStock, type ResultatControleStock } from '@/lib/domain/controleStock';
import { formaterMontantSigne, formaterQuantite } from '@/lib/domain/formatControle';
import { nomFichierControleStock } from '@/lib/domain/site';
import { cleArticle, type ExportEcarts, type ExportStock } from '@/lib/domain/stock';
import { ErreurLecture } from '@/lib/erreurs';
import { lireExportDbs, versCentiemesNombre } from '@/lib/extraction/lireExportsStock';
import {
  indiceColonne,
  lireFeuilles,
  lirePremiereFeuille,
  TAILLE_MAX_XLSX_OCTETS,
  type Cellule,
  type FeuilleXlsx,
} from '@/lib/extraction/xlsx';
import { decoderEntites, parcourirXml, XmlInvalideError } from '@/lib/extraction/xml';
import { genererClasseurControle, NOMS_FEUILLES } from '@/lib/generation/classeurControleStock';
import { ecrireClasseur } from '@/lib/generation/ecrireXlsx';
import { MESSAGES, type CodeMessage } from '@/lib/messages';
import { lireFixture } from './outils/fixtures';

const FICHIERS = {
  initialPmp: 'stock/stock_initial_pmp.xlsx',
  ecarts: 'stock/ecarts_pmp.xlsx',
  finalPmp: 'stock/stock_final_pmp.xlsx',
  initialPa: 'stock/stock_initial_pa.xlsx',
  finalPa: 'stock/stock_final_pa.xlsx',
} as const;

function lireExport(nom: string) {
  return lireExportDbs(lirePremiereFeuille(lireFixture(nom)));
}

function attendreErreur(action: () => unknown, code: CodeMessage): void {
  let erreur: unknown;
  try {
    action();
  } catch (e) {
    erreur = e;
  }
  expect(erreur).toBeInstanceOf(ErreurLecture);
  expect((erreur as ErreurLecture).code).toBe(code);
  expect((erreur as ErreurLecture).message).toBe(MESSAGES[code]);
}

/** Double d'un File du navigateur. */
function fichierDepose(nom: string, octets: Uint8Array) {
  return {
    name: nom,
    size: octets.length,
    arrayBuffer: async () => octets.slice().buffer as ArrayBuffer,
  };
}

/** Classeur minimal écrit à la main (pour les cas que l'écrivain n'émet pas). */
function classeurBrut(feuilleXml: string, parties: Record<string, string> = {}): Uint8Array {
  return zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'xl/workbook.xml': strToU8(
      '<workbook xmlns:r="r"><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    ),
    'xl/worksheets/sheet1.xml': strToU8(feuilleXml),
    ...Object.fromEntries(Object.entries(parties).map(([nom, xml]) => [nom, strToU8(xml)])),
  });
}

const cellules = (feuille: FeuilleXlsx, numero: number): Cellule[] =>
  feuille.lignes.find((l) => l.numero === numero)?.cellules ?? [];

describe('lecteur XML minimal', () => {
  it('décode les entités prédéfinies et numériques, laisse les inconnues', () => {
    expect(
      decoderEntites('a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos; &#233;&#x20AC; &nbsp;'),
    ).toBe('a & b <c> "d" \'e\' é€ &nbsp;');
  });

  it('refuse un DOCTYPE (aucune entité déclarée possible)', () => {
    expect(() => parcourirXml('<!DOCTYPE x [<!ENTITY a "aaaa">]><x>&a;</x>', {})).toThrow(
      XmlInvalideError,
    );
  });

  it('attributs contenant « > », CDATA, commentaires, préfixes d’espace de noms', () => {
    const vus: string[] = [];
    parcourirXml('<?xml version="1.0"?><!-- c --><x:a f="[>=100]0"><![CDATA[<brut>]]></x:a>', {
      ouverture: (b) => vus.push(`${b.nom}:${b.attributs.f}`),
      texte: (t) => vus.push(t),
    });
    expect(vus).toEqual(['a:[>=100]0', '<brut>']);
  });

  it('balise non fermée → XML invalide', () => {
    expect(() => parcourirXml('<a b="1"', {})).toThrow(XmlInvalideError);
  });
});

describe('lecteur xlsx', () => {
  it('indices de colonne', () => {
    expect(['A1', 'Z9', 'AA3', 'XFD1'].map(indiceColonne)).toEqual([0, 25, 26, 16383]);
  });

  it('chaînes partagées, chaînes en ligne, nombres, cellules vides et trous', () => {
    const octets = classeurBrut(
      '<worksheet><sheetData>' +
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t xml:space="preserve"> en ligne </t></is></c><c r="D1"><v>-16453.22641</v></c></row>' +
        '<row r="2"/>' +
        '<row r="4"><c r="B4" t="s"><v>1</v></c><c r="C4" s="1"><v>1220</v></c><c r="D4" t="str"><v>formule</v></c><c r="E4"/></row>' +
        '</sheetData></worksheet>',
      {
        'xl/sharedStrings.xml':
          '<sst><si><t>Référence &amp; co</t></si><si><r><t>riche</t></r><r><t> texte_x000D_</t></r><rPh><t>ignoré</t></rPh></si></sst>',
        'xl/styles.xml':
          '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="000000"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>',
      },
    );
    const feuille = lirePremiereFeuille(octets);
    expect(feuille.nom).toBe('A');
    expect(feuille.lignes.map((l) => l.numero)).toEqual([1, 4]);
    expect(cellules(feuille, 1)).toEqual(['Référence & co', null, ' en ligne ', -16453.22641]);
    // Code saisi comme nombre mais affiché « 000000 » : zéros de tête restitués.
    expect(cellules(feuille, 4)).toEqual([null, 'riche texte\r', '001220', 'formule']);
  });

  it('signature : PDF, ancien .xls (OLE), texte → refus clairs ; vide → corrompu', () => {
    attendreErreur(() => lirePremiereFeuille(strToU8('%PDF-1.7')), 'xlsxPdf');
    attendreErreur(
      () => lirePremiereFeuille(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1])),
      'xlsxAncienFormat',
    );
    attendreErreur(() => lirePremiereFeuille(strToU8('Référence;Quantité')), 'xlsxPasUnClasseur');
    attendreErreur(() => lirePremiereFeuille(new Uint8Array()), 'xlsxCorrompu');
  });

  it('plus de 20 Mo → refus avant décompression', () => {
    const gros = new Uint8Array(TAILLE_MAX_XLSX_OCTETS + 1);
    gros.set([0x50, 0x4b, 0x03, 0x04]);
    attendreErreur(() => lirePremiereFeuille(gros), 'xlsxTropVolumineux');
    expect(TAILLE_MAX_FICHIER_OCTETS).toBe(TAILLE_MAX_XLSX_OCTETS);
  });

  it('zip tronqué, zip sans classeur, XML de feuille mal formé → corrompu', () => {
    const valide = classeurBrut('<worksheet><sheetData/></worksheet>');
    attendreErreur(() => lirePremiereFeuille(valide.subarray(0, 60)), 'xlsxCorrompu');
    attendreErreur(() => lirePremiereFeuille(zipSync({ 'a.txt': strToU8('x') })), 'xlsxCorrompu');
    attendreErreur(
      () => lirePremiereFeuille(classeurBrut('<worksheet><sheetData><row r="1"><c r="A1"')),
      'xlsxCorrompu',
    );
  });

  it('bombe de décompression : partie annoncée trop grosse → refus', () => {
    // 200 Mo de zéros se compressent en ≈ 200 Ko : la taille annoncée dépasse le plafond.
    const enorme = new Uint8Array(200 * 1024 * 1024);
    const octets = zipSync({
      'xl/workbook.xml': enorme,
      'xl/_rels/workbook.xml.rels': strToU8('<Relationships/>'),
    });
    attendreErreur(() => lirePremiereFeuille(octets), 'xlsxTropDeLignes');
  });

  it('plus de 200 000 lignes → refus', () => {
    attendreErreur(
      () =>
        lirePremiereFeuille(
          classeurBrut(
            '<worksheet><sheetData><row r="200001"><c r="A200001"><v>1</v></c></row></sheetData></worksheet>',
          ),
        ),
      'xlsxTropDeLignes',
    );
  });
});

describe('arrondi au centième sur l’écriture décimale', () => {
  it.each([
    [14.4, 1440],
    [-14.4, -1440],
    [22.0796, 2208],
    [-33.245, -3324], // égalité → pair
    [-56.195, -5620], // égalité → pair
    [70.115, 7012], // égalité → pair (sur l'écriture décimale, pas le flottant 7011,4999…)
    [0.0713, 7],
    [-16453.22641, -1645323],
    [0, 0],
    [1e-9, 0],
  ])('%d → %d', (nombre, centiemes) => {
    expect(versCentiemesNombre(nombre)).toBe(centiemes);
  });
});

describe('reconnaissance des exports DBS par leur contenu', () => {
  it('5 fichiers : nature, valorisation, dates, site', () => {
    const lus = Object.values(FICHIERS).map(lireExport);
    expect(
      lus.map((e) =>
        e.nature !== 'ecarts'
          ? [e.nature, e.valorisation, e.dateStock, e.editeLe.texte, e.site]
          : [e.nature, e.dateInventaire, e.inventaireDu.texte, e.editeLe?.texte, e.site],
      ),
    ).toEqual([
      ['stock', 'PMP', '14/09/2026', '14/09/2026 à 07:44', 'CAEN - VERSON'],
      ['ecarts', '14/09/2026', '14/09/2026 à 07:51', '14/09/2026 à 18:40', 'CAEN - VERSON'],
      ['stock', 'PMP', '14/09/2026', '15/09/2026 à 12:03', 'CAEN - VERSON'],
      ['stock', 'PA', '14/09/2026', '14/09/2026 à 07:46', 'CAEN - VERSON'],
      ['stock', 'PA', '14/09/2026', '15/09/2026 à 13:22', 'CAEN - VERSON'],
    ]);
  });

  it('références relues comme texte, zéros de tête conservés (« 001220 »)', () => {
    const initial = lireExport(FICHIERS.initialPmp) as ExportStock;
    const ecarts = lireExport(FICHIERS.ecarts) as ExportEcarts;
    expect(initial.articles.get(cleArticle('ACCESTORE', '001220'))).toEqual({
      constructeur: 'ACCESTORE',
      reference: '001220',
      designation: 'WEEK END EN VAN FRANCE',
      casier: 'Z20',
      qteCentiemes: 100,
      prixUnitaireCentimes: 1440,
      valeurCentimes: 1440,
    });
    expect(ecarts.lignes.get(cleArticle('ACCESTORE', '001220'))).toMatchObject({
      fournisseur: 'SUNROADEQUIPMENT',
      ecartCentiemes: -100,
      pmpCentimes: 1440,
      montantEcartCentimes: -1440,
    });
    expect(ecarts.valeurEcartsDbs).toBe(-16453.22641);
  });

  it('nombre d’articles : 4 068 (initial), 3 988 (final), 1 121 (écarts)', () => {
    expect((lireExport(FICHIERS.initialPmp) as ExportStock).articles.size).toBe(4068);
    expect((lireExport(FICHIERS.finalPmp) as ExportStock).articles.size).toBe(3988);
    expect((lireExport(FICHIERS.ecarts) as ExportEcarts).lignes.size).toBe(1121);
  });

  it('classeur sans rapport → exportNonReconnu ; référence numérique lue en texte', () => {
    const autre = ecrireClasseur(
      [{ nom: 'Budget', largeurs: [], lignes: [[{ valeur: 'Budget 2026' }], [{ valeur: 12 }]] }],
      { titre: 'x', date: new Date(0) },
    );
    attendreErreur(() => lireExportDbs(lirePremiereFeuille(autre)), 'exportNonReconnu');

    const stock = (reference: string | number, qte: number) =>
      ecrireClasseur(
        [
          {
            nom: 'A',
            largeurs: [],
            lignes: [
              ['Dealer Business DBS 17', null, 'Le 14/09/2026 à 07:44'].map((valeur) => ({
                valeur,
              })),
              [{ valeur: null }, { valeur: 'EDITION DU STOCK au 14/09/2026' }],
              [{ valeur: null }, { valeur: 'DETAIL valorisé par le PMP sans dépréciation' }],
              [
                'Référence',
                null,
                'Désignation',
                null,
                'Fam. stat.',
                'Casier',
                'Quantité',
                'Prix unit.',
                'Prix total',
              ].map((valeur) => ({ valeur })),
              [{ valeur: 'Constructeur :' }, { valeur: 'ETRUSCO' }],
              [reference, null, 'PIECE', null, 'PD', 'A01', qte, 2.5, qte * 2.5].map((valeur) => ({
                valeur,
              })),
              ['Totaux', null, null, 1, null, null, qte, null, qte * 2.5].map((valeur) => ({
                valeur,
              })),
              [{ valeur: 'JACQUELINE SAS - 01 - CAEN - VERSON - UTILISATEUR' }],
            ],
          },
        ],
        { titre: 'x', date: new Date(0) },
      );
    const lu = lireExportDbs(lirePremiereFeuille(stock(2257825, 4))) as ExportStock;
    expect([...lu.articles.keys()]).toEqual([cleArticle('ETRUSCO', '2257825')]);
    expect(lu.site).toBe('CAEN - VERSON');
    // Totaux qui ne correspondent pas aux articles lus : lecture refusée.
    const faux = stock('X1', 4);
    const feuille = lirePremiereFeuille(faux);
    const totaux = feuille.lignes.find((l) => l.cellules[0] === 'Totaux');
    if (totaux !== undefined) totaux.cellules[6] = 5;
    attendreErreur(() => lireExportDbs(feuille), 'exportTotauxIncoherents');
    // Quantité illisible sur une ligne d'article : refus.
    const illisible = lirePremiereFeuille(faux);
    const article = illisible.lignes.find((l) => l.cellules[0] === 'X1');
    if (article !== undefined) article.cellules[6] = 'quatre';
    attendreErreur(() => lireExportDbs(illisible), 'exportIllisible');
  });
});

describe('calculs et classement sur les exemples (§5)', () => {
  let resultat: ResultatControleStock;
  beforeAll(() => {
    resultat = controlerStock({
      initial: lireExport(FICHIERS.initialPmp) as ExportStock,
      ecarts: lireExport(FICHIERS.ecarts) as ExportEcarts,
      final: lireExport(FICHIERS.finalPmp) as ExportStock,
      initialPa: lireExport(FICHIERS.initialPa) as ExportStock,
      finalPa: lireExport(FICHIERS.finalPa) as ExportStock,
    });
  });

  it('équation globale exactement comme le §5, verdict « Non conforme »', () => {
    expect(resultat.equation).toEqual({
      initial: { qte: 2170770, valeur: 61147176 },
      stockNegatif: null,
      positifs: { qte: 225800, valeur: 3056872 },
      negatifs: { qte: 278320, valeur: 4702196 },
      theorique: { qte: 2118250, valeur: 59501852 },
      final: { qte: 2121550, valeur: 60269215 },
      difference: { qte: 3300, valeur: 767363 },
    });
    expect(resultat.conforme).toBe(false);
    expect(formaterQuantite(resultat.equation.initial.qte)).toBe('21 707,7');
    expect(formaterMontantSigne(resultat.equation.difference.valeur)).toBe('+7 673,63 €');
    expect(resultat.valeurEcartsCalculee).toBe(-1645324);
    expect(resultat.nombres).toEqual({
      initial: 4068,
      negatif: null,
      final: 3988,
      ecarts: 1121,
      controles: 4307,
    });
  });

  it('76 anomalies : A 23 / B 24 / C 5 / D 15 / E 2 / F 7, avec écarts de quantité et montants', () => {
    expect(resultat.anomalies).toHaveLength(76);
    expect(resultat.parCause).toEqual({
      A: { nb: 23, qte: 0, valeur: 338845 },
      B: { nb: 24, qte: 2600, valeur: 99975 },
      C: { nb: 5, qte: 500, valeur: 239946 },
      D: { nb: 15, qte: 0, valeur: 72213 },
      E: { nb: 2, qte: 200, valeur: 2900 },
      F: { nb: 7, qte: 0, valeur: 13485 },
    });
  });

  it('anomalies triées par |écart de valeur| décroissant', () => {
    const valeurs = resultat.anomalies.map((a) => Math.abs(a.difference.valeur));
    expect(valeurs).toEqual([...valeurs].sort((a, b) => b - a));
    expect(resultat.anomalies[0]?.reference).toBe('1I0I40000074AE8');
  });

  const article = (constructeur: string, reference: string) => {
    const trouve = resultat.articles.find((a) => a.cle === cleArticle(constructeur, reference));
    if (trouve === undefined) throw new Error(`${constructeur} ${reference} introuvable`);
    return trouve;
  };

  it('BURSTNER 1982126 → A (PMP 0, écart valorisé au PA 853,12 €)', () => {
    const a = article('BURSTNER', '1982126');
    expect(a.cause).toBe('A');
    expect(a.difference).toEqual({ qte: 0, valeur: 85312 });
    expect([a.initial?.prixUnitaire, a.ecart?.pmpCentimes, a.paInitial, a.prixEgalPa]).toEqual([
      0,
      85312,
      85312,
      true,
    ]);
  });

  it('AUTRES MARQUES 1I0I40000074AE8 → C (+1 ; +1 132,31 €)', () => {
    const a = article('AUTRES MARQUES', '1I0I40000074AE8');
    expect(a.cause).toBe('C');
    expect(a.difference).toEqual({ qte: 100, valeur: 113231 });
    expect(a.initial).toBeNull();
    expect(a.ecart).toBeNull();
  });

  it('RAPIDO 2019888-02-0189 → D (PMP 485,07 → 247,37 €)', () => {
    const a = article('RAPIDO', '2019888-02-0189');
    expect(a.cause).toBe('D');
    expect([a.initial?.prixUnitaire, a.final?.prixUnitaire]).toEqual([48507, 24737]);
    expect(a.difference).toEqual({ qte: 0, valeur: -23770 });
  });

  it('TRIGANO SERVICE VN243202Q → B (absent du stock initial, Qté théo. 0, +4)', () => {
    const a = article('TRIGANO SERVICE', 'VN243202Q');
    expect(a.cause).toBe('B');
    expect(a.difference.qte).toBe(400);
  });

  it('article conforme : pas de cause ; libellés des causes du §4', () => {
    expect(article('ACCESTORE', '001220').cause).toBeNull();
    expect(Object.keys(CAUSES)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
  });

  it('sans les stocks au PA : pas d’indicateur PA, mêmes anomalies', () => {
    const sansPa = controlerStock({
      initial: lireExport(FICHIERS.initialPmp) as ExportStock,
      ecarts: lireExport(FICHIERS.ecarts) as ExportEcarts,
      final: lireExport(FICHIERS.finalPmp) as ExportStock,
    });
    expect(sansPa.avecPa).toBe(false);
    expect(sansPa.anomalies).toHaveLength(76);
    expect(sansPa.anomalies.every((a) => a.prixEgalPa === null && a.paInitial === null)).toBe(true);
  });
});

describe('dépôt : reconnaissance, affectation aux emplacements, cohérence', () => {
  const lus = new Map<string, FichierReconnu>();
  beforeAll(async () => {
    for (const nom of Object.values(FICHIERS)) {
      const lecture = await lireFichierExport(
        fichierDepose(nom.replace('stock/', ''), lireFixture(nom)),
      );
      if (lecture.statut !== 'reconnu') throw new Error(lecture.refus.message);
      lus.set(nom, lecture.fichier);
    }
  });
  const f = (nom: string): FichierReconnu => {
    const fichier = lus.get(nom);
    if (fichier === undefined) throw new Error(nom);
    return fichier;
  };
  const noms = (depot = DEPOT_VIDE) =>
    Object.fromEntries(
      Object.entries(affecter(depot).emplacements).map(([k, v]) => [k, v?.nom ?? null]),
    );

  it('en une fois, dans n’importe quel ordre : chaque fichier à sa place', () => {
    const { depot, refus } = ajouterFichiers(
      DEPOT_VIDE,
      [
        FICHIERS.finalPa,
        FICHIERS.finalPmp,
        FICHIERS.ecarts,
        FICHIERS.initialPa,
        FICHIERS.initialPmp,
      ].map(f),
    );
    expect(refus).toEqual([]);
    expect(noms(depot)).toEqual({
      initialPmp: 'stock_initial_pmp.xlsx',
      ecartsPmp: 'ecarts_pmp.xlsx',
      finalPmp: 'stock_final_pmp.xlsx',
      negatifPmp: null,
      initialPa: 'stock_initial_pa.xlsx',
      finalPa: 'stock_final_pa.xlsx',
    });
    const emplacements = affecter(depot).emplacements;
    expect(verifierCoherence(emplacements)).toEqual([]);
    expect(estPret(emplacements, [])).toBe(true);
  });

  it('un par un : un stock seul est placé d’après l’heure de l’inventaire', () => {
    let depot = ajouterFichiers(DEPOT_VIDE, [f(FICHIERS.finalPmp)]).depot;
    // Sans liste d'écarts : reconnu final par son nom (« final »).
    expect(noms(depot)).toMatchObject({ initialPmp: null, finalPmp: 'stock_final_pmp.xlsx' });
    depot = ajouterFichiers(depot, [f(FICHIERS.ecarts)]).depot;
    // Édité après l'inventaire du 14/09 à 07:51 → stock final.
    expect(noms(depot)).toMatchObject({ initialPmp: null, finalPmp: 'stock_final_pmp.xlsx' });
    expect(estPret(affecter(depot).emplacements, [])).toBe(false);
    depot = ajouterFichiers(depot, [f(FICHIERS.initialPmp)]).depot;
    expect(noms(depot)).toMatchObject({
      initialPmp: 'stock_initial_pmp.xlsx',
      finalPmp: 'stock_final_pmp.xlsx',
    });
    expect(estPret(affecter(depot).emplacements, [])).toBe(true);
  });

  const renomme = (nom: string, nouveau: string): FichierReconnu => ({ ...f(nom), nom: nouveau });

  it('un stock seul sans liste d’écarts : nom du fichier, sinon jour d’édition', () => {
    const place = (fichier: FichierReconnu) => noms(ajouterFichiers(DEPOT_VIDE, [fichier]).depot);
    // Noms réels des exports de Sonia.
    expect(
      place(renomme(FICHIERS.finalPmp, 'DBS_STOCK final PMP APRES INVENTAIRE.xlsx')),
    ).toMatchObject({ initialPmp: null, finalPmp: 'DBS_STOCK final PMP APRES INVENTAIRE.xlsx' });
    expect(
      place(renomme(FICHIERS.initialPmp, 'DBS_STOCK initial PMP AVANT INVENTAIRE.xlsx')),
    ).toMatchObject({ initialPmp: 'DBS_STOCK initial PMP AVANT INVENTAIRE.xlsx', finalPmp: null });
    expect(place(renomme(FICHIERS.finalPa, 'Stock après inventaire.xlsx'))).toMatchObject({
      finalPa: 'Stock après inventaire.xlsx',
    });
    // Nom neutre : édité le 15/09 pour un stock au 14/09 → final ; édité le 14/09 → initial.
    expect(place(renomme(FICHIERS.finalPmp, 'export.xlsx'))).toMatchObject({
      finalPmp: 'export.xlsx',
    });
    expect(place(renomme(FICHIERS.initialPmp, 'export.xlsx'))).toMatchObject({
      initialPmp: 'export.xlsx',
    });
  });

  it('une inversion manuelle ne se reporte pas sur le stock déposé ensuite', () => {
    const final = renomme(FICHIERS.finalPmp, 'export1.xlsx');
    const initial = renomme(FICHIERS.initialPmp, 'export2.xlsx');
    let depot = ajouterFichiers(DEPOT_VIDE, [final]).depot;
    depot = inverser(depot, 'PMP');
    expect(noms(depot)).toMatchObject({ initialPmp: 'export1.xlsx', finalPmp: null });
    depot = ajouterFichiers(depot, [initial]).depot;
    expect(noms(depot)).toMatchObject({ initialPmp: 'export2.xlsx', finalPmp: 'export1.xlsx' });
    depot = inverser(depot, 'PMP');
    depot = retirerFichier(depot, initial.id);
    expect(depot.inversions.PMP).toBe(false);
    expect(noms(depot)).toMatchObject({ initialPmp: null, finalPmp: 'export1.xlsx' });
  });

  it('inverser initial et final, puis retirer un fichier', () => {
    let depot = ajouterFichiers(DEPOT_VIDE, [f(FICHIERS.initialPmp), f(FICHIERS.finalPmp)]).depot;
    depot = inverser(depot, 'PMP');
    expect(noms(depot)).toMatchObject({
      initialPmp: 'stock_final_pmp.xlsx',
      finalPmp: 'stock_initial_pmp.xlsx',
    });
    expect(verifierCoherence(affecter(depot).emplacements)).toEqual([
      expect.objectContaining({
        niveau: 'avertissement',
        message: expect.stringContaining('plus récent'),
      }),
    ]);
    depot = retirerFichier(depot, f(FICHIERS.initialPmp).id);
    expect(depot.fichiers).toHaveLength(1);
  });

  it('doublons : 2ᵉ liste d’écarts, même stock deux fois, 3ᵉ stock d’une valorisation', () => {
    const premier = ajouterFichiers(DEPOT_VIDE, [f(FICHIERS.ecarts), f(FICHIERS.initialPmp)]).depot;
    const { depot, refus } = ajouterFichiers(premier, [f(FICHIERS.ecarts), f(FICHIERS.initialPmp)]);
    expect(depot.fichiers).toHaveLength(2);
    expect(refus.map((r) => r.message)).toEqual([
      'Une liste « Écarts d’inventaire » est déjà déposée (ecarts_pmp.xlsx) : retirer l’un des deux fichiers.',
      'Ce stock valorisé au PMP est déjà déposé (stock_initial_pmp.xlsx, édité le 14/09/2026 à 07:44).',
    ]);
    const plein = ajouterFichiers(DEPOT_VIDE, [f(FICHIERS.initialPmp), f(FICHIERS.finalPmp)]).depot;
    const troisieme = {
      ...f(FICHIERS.finalPmp),
      id: 'x',
      export: {
        ...f(FICHIERS.finalPmp).export,
        editeLe: { texte: '16/09/2026 à 08:00', tri: 202609160800 },
      },
    } as FichierReconnu;
    expect(ajouterFichiers(plein, [troisieme]).refus[0]?.message).toMatch(/sont déjà déposés/);
  });

  it('sites ou dates d’inventaire différents → bloquant ; date des écarts différente → avertissement', () => {
    const autreSite = {
      ...f(FICHIERS.finalPmp),
      export: {
        ...(f(FICHIERS.finalPmp).export as ExportStock),
        site: 'AMIENS - DURY',
        dateStock: '21/09/2026',
      },
    } as FichierReconnu;
    const { depot } = ajouterFichiers(DEPOT_VIDE, [
      f(FICHIERS.initialPmp),
      f(FICHIERS.ecarts),
      autreSite,
    ]);
    const problemes = verifierCoherence(affecter(depot).emplacements);
    expect(problemes.filter((p) => p.niveau === 'bloquant').map((p) => p.message)).toEqual([
      'Les fichiers ne concernent pas le même site : CAEN - VERSON (Stock initial PMP), CAEN - VERSON (Écarts PMP), AMIENS - DURY (Stock final PMP). Déposer les exports d’un seul site.',
      'Les stocks ne portent pas la même date d’inventaire (« EDITION DU STOCK au ») : 14/09/2026 (Stock initial PMP), 21/09/2026 (Stock final PMP). Déposer les stocks d’un même inventaire.',
    ]);
    expect(estPret(affecter(depot).emplacements, problemes)).toBe(false);

    const autresEcarts = {
      ...f(FICHIERS.ecarts),
      export: { ...(f(FICHIERS.ecarts).export as ExportEcarts), dateInventaire: '13/09/2026' },
    } as FichierReconnu;
    const avert = ajouterFichiers(DEPOT_VIDE, [
      f(FICHIERS.initialPmp),
      autresEcarts,
      f(FICHIERS.finalPmp),
    ]).depot;
    const p = verifierCoherence(affecter(avert).emplacements);
    expect(p.map((x) => x.niveau)).toEqual(['avertissement']);
    expect(estPret(affecter(avert).emplacements, p)).toBe(true);
  });

  it('fichier non reconnu, PDF, vide : refus avec le nom du fichier', async () => {
    const pdf = await lireFichierExport(fichierDepose('etat.pdf', strToU8('%PDF-1.7')));
    expect(pdf).toEqual({
      statut: 'refuse',
      refus: { nom: 'etat.pdf', message: MESSAGES.xlsxPdf },
    });
    const vide = await lireFichierExport(fichierDepose('vide.xlsx', new Uint8Array()));
    expect(vide.statut === 'refuse' && vide.refus.message).toBe(MESSAGES.xlsxCorrompu);
  });

  it('nom du classeur : controle_stock_<SITE>_<AAAA-MM-JJ>.xlsx', () => {
    expect(nomFichierControleStock('JACQUELINE SAS - 01 - CAEN - VERSON - X', '14/09/2026')).toBe(
      'controle_stock_CAEN_VERSON_2026-09-14.xlsx',
    );
    expect(nomFichierControleStock('', '14/09/2026')).toBe('controle_stock_2026-09-14.xlsx');
    expect(nomFichierControleStock('S - 02 - SAINT-ÉTIENNE - Y', '?')).toBe(
      'controle_stock_SAINT_ETIENNE.xlsx',
    );
  });
});

describe('classeur Excel généré, relu', () => {
  let controle: ControleStockTermine;
  let octets: Uint8Array;
  beforeAll(async () => {
    const fichiers: FichierReconnu[] = [];
    for (const nom of Object.values(FICHIERS)) {
      const lecture = await lireFichierExport(fichierDepose(nom, lireFixture(nom)));
      if (lecture.statut === 'reconnu') fichiers.push(lecture.fichier);
    }
    controle = lancerControle(affecter(ajouterFichiers(DEPOT_VIDE, fichiers).depot).emplacements);
    octets = genererClasseurControle(controle, { dateGeneration: new Date(2026, 11, 6, 14, 30) });
  });

  it('nom et feuilles « Synthèse », « Anomalies », « Tous les articles »', () => {
    expect(controle.nomFichier).toBe('controle_stock_CAEN_VERSON_2026-09-14.xlsx');
    expect(lireFeuilles(octets).map((f) => f.nom)).toEqual([
      NOMS_FEUILLES.synthese,
      NOMS_FEUILLES.anomalies,
      NOMS_FEUILLES.articles,
    ]);
  });

  it('synthèse : équation et verdict relus = §5', () => {
    const [synthese] = lireFeuilles(octets);
    const ligne = (libelle: string) =>
      synthese?.lignes.find((l) => l.cellules[0] === libelle)?.cellules.slice(0, 3);
    expect(ligne('Verdict')?.[1]).toBe('Non conforme');
    expect(ligne('Stock initial')).toEqual(['Stock initial', 21707.7, 611471.76]);
    expect(ligne('+ Écarts positifs')).toEqual(['+ Écarts positifs', 2258, 30568.72]);
    expect(ligne('− Écarts négatifs')).toEqual(['− Écarts négatifs', 2783.2, 47021.96]);
    expect(ligne('= Stock final théorique')).toEqual([
      '= Stock final théorique',
      21182.5,
      595018.52,
    ]);
    expect(ligne('Stock final DBS')).toEqual(['Stock final DBS', 21215.5, 602692.15]);
    expect(ligne('Différence (stock final DBS − théorique)')?.slice(1)).toEqual([33, 7673.63]);
    expect(ligne('Total des anomalies')?.slice(1)).toEqual([76, 33]);
  });

  it('anomalies : 76 lignes, références en texte, total des écarts de valeur = somme par cause', () => {
    const [, anomalies, articles] = lireFeuilles(octets);
    if (anomalies === undefined || articles === undefined) throw new Error('feuilles manquantes');
    const [entete, ...lignes] = anomalies.lignes;
    expect(lignes).toHaveLength(76);
    const col = (intitule: string) => entete?.cellules.indexOf(intitule) ?? -1;
    const somme = lignes.reduce((t, l) => t + Number(l.cellules[col('Différence valeur')] ?? 0), 0);
    expect(Math.round(somme * 100)).toBe(338845 + 99975 + 239946 + 72213 + 2900 + 13485);
    expect(lignes.filter((l) => l.cellules[col('Cause')] === 'A')).toHaveLength(23);
    expect(lignes[0]?.cellules[col('Référence')]).toBe('1I0I40000074AE8');
    expect(articles.lignes).toHaveLength(4307 + 1);
    const ref001220 = articles.lignes.find((l) => l.cellules.includes('001220'));
    expect(ref001220?.cellules[0]).toBe('Conforme');
  });

  it('OOXML : filtre automatique, première ligne figée, formats « # ##0,00 », métadonnées neutres', () => {
    const parties = unzipSync(octets);
    const texte = (nom: string) => new TextDecoder().decode(parties[nom]);
    expect(Object.keys(parties).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'docProps/core.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/sharedStrings.xml',
      'xl/styles.xml',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
      'xl/worksheets/sheet3.xml',
    ]);
    const anomalies = texte('xl/worksheets/sheet2.xml');
    expect(anomalies).toMatch(/<autoFilter ref="A1:[A-Z]+77"\/>/);
    expect(anomalies).toContain(
      '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>',
    );
    expect(texte('xl/styles.xml')).toContain('formatCode="#,##0.00"');
    expect(texte('xl/workbook.xml')).toContain('_xlnm._FilterDatabase');
    expect(texte('docProps/core.xml')).not.toMatch(/creator|lastModifiedBy/);
    // Génération reproductible à date fixe.
    expect(
      genererClasseurControle(controle, { dateGeneration: new Date(2026, 11, 6, 14, 30) }),
    ).toEqual(octets);
  });
});

describe('rédaction des messages de l’étape 4 (infinitif, sans « vous »)', () => {
  it('messages dynamiques', () => {
    const deuxiemePersonne = /\p{L}{2,}ez\b|\b(?:vous|votre|vos)\b/iu;
    const textes = [
      ...Object.values(CAUSES).flatMap((c) => [c.libelle, c.regle]),
      'Une liste « Écarts d’inventaire » est déjà déposée (x) : retirer l’un des deux fichiers.',
    ];
    for (const t of textes) expect(t).not.toMatch(deuxiemePersonne);
  });
});
