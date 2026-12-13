/**
 * Demande 4 — stock négatif (Sonia, 13/12/2026) :
 * Stock initial PMP − Stock négatif + Écarts positifs PMP − Écarts négatifs PMP = Stock final PMP.
 * Fixture : « EtatStockNegatif PMP.xlsx » envoyé par Sonia (CAEN - VERSON, au 07/12/2026).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  affecter,
  ajouterFichiers,
  DEPOT_VIDE,
  estPret,
  lancerControle,
  lireFichierExport,
  verifierCoherence,
  type FichierReconnu,
} from '@/lib/app/traiterControleStock';
import { controlerStock } from '@/lib/domain/controleStock';
import {
  cleArticle,
  type ExportEcarts,
  type ExportStock,
  type ExportStockNegatif,
} from '@/lib/domain/stock';
import { lireExportDbs } from '@/lib/extraction/lireExportsStock';
import { lirePremiereFeuille } from '@/lib/extraction/xlsx';
import { genererClasseurControle } from '@/lib/generation/classeurControleStock';
import { lireFixture } from './outils/fixtures';

const NEGATIF = 'stock/stock_negatif_pmp.xlsx';
const INITIAL = 'stock/stock_initial_pmp.xlsx';
const ECARTS = 'stock/ecarts_pmp.xlsx';
const FINAL = 'stock/stock_final_pmp.xlsx';

const lire = (nom: string) => lireExportDbs(lirePremiereFeuille(lireFixture(nom)));

function fichierDepose(nom: string, octets: Uint8Array) {
  return {
    name: nom,
    size: octets.length,
    arrayBuffer: async () => octets.slice().buffer as ArrayBuffer,
  };
}

describe('lecture de l’« EDITION DU STOCK NEGATIF »', () => {
  it('reconnu par son contenu : 6 articles, −33 en quantité, −335,68 €, CAEN - VERSON', () => {
    const lu = lire(NEGATIF) as ExportStockNegatif;
    expect(lu.nature).toBe('stockNegatif');
    expect(lu.valorisation).toBe('PMP');
    expect(lu.dateStock).toBe('07/12/2026');
    expect(lu.editeLe.texte).toBe('07/12/2026 à 07:51');
    expect(lu.site).toBe('CAEN - VERSON');
    expect(lu.articles.size).toBe(6);
    const articles = [...lu.articles.values()];
    expect(articles.reduce((s, a) => s + a.qteCentiemes, 0)).toBe(-3300);
    expect(articles.reduce((s, a) => s + a.valeurCentimes, 0)).toBe(-33568);
    expect(lu.articles.get(cleArticle('RAPIDO', '2003050-00-0826'))).toMatchObject({
      qteCentiemes: -900,
      prixUnitaireCentimes: 139,
      valeurCentimes: -1251,
    });
    expect(lu.articles.get(cleArticle('AUTRES MARQUES', 'GARDIENNAGE'))).toMatchObject({
      qteCentiemes: -1800,
      valeurCentimes: 0,
    });
    expect(lu.avertissements).toEqual([]);
  });
});

describe('équation avec le stock négatif', () => {
  const initial = () => lire(INITIAL) as ExportStock;
  const ecarts = () => lire(ECARTS) as ExportEcarts;
  const final = () => lire(FINAL) as ExportStock;

  it('le stock négatif (en valeur absolue) est retranché du stock initial', () => {
    const sans = controlerStock({ initial: initial(), ecarts: ecarts(), final: final() });
    const avec = controlerStock({
      initial: initial(),
      ecarts: ecarts(),
      final: final(),
      stockNegatif: lire(NEGATIF) as ExportStockNegatif,
    });
    expect(avec.equation.stockNegatif).toEqual({ qte: 3300, valeur: 33568 });
    expect(avec.equation.theorique).toEqual({
      qte: sans.equation.theorique.qte - 3300,
      valeur: sans.equation.theorique.valeur - 33568,
    });
    // Stock initial − stock négatif + positifs − négatifs = théorique.
    const e = avec.equation;
    expect(e.initial.qte - 3300 + e.positifs.qte - e.negatifs.qte).toBe(e.theorique.qte);
    expect(e.initial.valeur - 33568 + e.positifs.valeur - e.negatifs.valeur).toBe(
      e.theorique.valeur,
    );
    expect(avec.nombres.negatif).toBe(6);
    // Article du stock négatif présent dans les écarts : négatif + écart = théorique.
    const rapido = avec.articles.find((a) => a.cle === cleArticle('RAPIDO', '2003050-00-0826'));
    expect(rapido?.negatif).toEqual({ qte: -900, valeur: -1251, prixUnitaire: 139 });
    expect(rapido?.theorique.qte).toBe(
      (rapido?.initial?.qte ?? 0) - 900 + (rapido?.ecart?.ecartCentiemes ?? 0),
    );
  });

  it('un article en stock négatif recompté à zéro devient conforme', () => {
    // FORD 2366812 : Qté théo. −1, comptée 0, écart +1 ; absent du stock initial et du final.
    const base = { initial: initial(), ecarts: ecarts(), final: final() };
    const cle = cleArticle('FORD', '2366812');
    const sans = controlerStock(base);
    expect(sans.articles.find((a) => a.cle === cle)?.cause).toBe('B');
    const ligne = base.ecarts.lignes.get(cle);
    if (ligne === undefined) throw new Error('FORD 2366812 absent des écarts');
    const negatif: ExportStockNegatif = {
      nature: 'stockNegatif',
      valorisation: 'PMP',
      dateStock: '14/09/2026',
      editeLe: { texte: '14/09/2026 à 07:44', tri: 202609140744 },
      piedGauche: '',
      site: '',
      avertissements: [],
      articles: new Map([
        [
          cle,
          {
            constructeur: 'FORD',
            reference: '2366812',
            designation: '',
            casier: '',
            qteCentiemes: -100,
            prixUnitaireCentimes: ligne.pmpCentimes,
            valeurCentimes: -ligne.montantEcartCentimes,
          },
        ],
      ]),
    };
    const avec = controlerStock({ ...base, stockNegatif: negatif });
    const ford = avec.articles.find((a) => a.cle === cle);
    expect(ford?.difference).toEqual({ qte: 0, valeur: 0 });
    expect(ford?.cause).toBeNull();
    expect(avec.anomalies).toHaveLength(sans.anomalies.length - 1);
  });
});

describe('dépôt du stock négatif', () => {
  const lus = new Map<string, FichierReconnu>();
  beforeAll(async () => {
    for (const nom of [NEGATIF, INITIAL, ECARTS, FINAL]) {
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

  it('va à son emplacement facultatif ; un 2ᵉ est refusé', () => {
    const { depot, refus } = ajouterFichiers(DEPOT_VIDE, [f(NEGATIF), f(NEGATIF)]);
    expect(affecter(depot).emplacements.negatifPmp?.nom).toBe('stock_negatif_pmp.xlsx');
    expect(refus).toHaveLength(1);
    expect(refus[0]?.message).toMatch(/Un « Stock négatif » est déjà déposé/);
  });

  it('facultatif : le contrôle se lance sans lui ; « non fourni » dans l’équation', () => {
    const { depot } = ajouterFichiers(DEPOT_VIDE, [f(INITIAL), f(ECARTS), f(FINAL)]);
    const emplacements = affecter(depot).emplacements;
    expect(estPret(emplacements, verifierCoherence(emplacements))).toBe(true);
    const controle = lancerControle(emplacements);
    expect(controle.resultat.equation.stockNegatif).toBeNull();
    expect(controle.resultat.nombres.negatif).toBeNull();
  });

  it('date différente du stock initial : avertissement seulement, calcul lancé', () => {
    const { depot } = ajouterFichiers(DEPOT_VIDE, [f(NEGATIF), f(INITIAL), f(ECARTS), f(FINAL)]);
    const emplacements = affecter(depot).emplacements;
    const problemes = verifierCoherence(emplacements);
    expect(problemes).toEqual([
      {
        niveau: 'avertissement',
        message:
          'Le stock négatif est au 07/12/2026, le stock initial PMP au 14/09/2026 : le stock négatif doit être édité au même moment que le stock initial, avant l’inventaire. Vérifier le fichier.',
      },
    ]);
    expect(estPret(emplacements, problemes)).toBe(true);
    const controle = lancerControle(emplacements, problemes);
    expect(controle.resultat.equation.stockNegatif).toEqual({ qte: 3300, valeur: 33568 });
    expect(controle.sources.map((s) => s.libelle)).toContain('Stock négatif PMP');
    expect(controle.avertissements[0]).toMatch(/^Le stock négatif est au 07\/12\/2026/);
  });

  it('Excel : ligne « − Stock négatif » dans la synthèse', () => {
    const { depot } = ajouterFichiers(DEPOT_VIDE, [f(NEGATIF), f(INITIAL), f(ECARTS), f(FINAL)]);
    const controle = lancerControle(affecter(depot).emplacements);
    const octets = genererClasseurControle(controle, {
      dateGeneration: new Date(2026, 11, 13, 10, 0),
    });
    const synthese = lirePremiereFeuille(octets);
    const ligne = synthese.lignes.find((l) => l.cellules.includes('− Stock négatif'));
    expect(ligne?.cellules.slice(0, 3)).toEqual(['− Stock négatif', 33, 335.68]);
    const textes = synthese.lignes.flatMap((l) => l.cellules);
    expect(textes).toContain('− Stock négatif');
  });
});
