import { describe, expect, it } from 'vitest';
import type { LigneEcart, ResultatLecture } from '@/lib/domain/types';
import { ErreurLecture } from '@/lib/erreurs';
import {
  controler,
  estBloquant,
  sommeMontants,
  verifierArticlesPresents,
} from '@/lib/validation/controles';

function ligne(modifs: Partial<LigneEcart> = {}): LigneEcart {
  return {
    page: 1,
    fournisseur: 'SOCANOR',
    constructeur: 'ADRIA',
    reference: 'RD 082 080 0',
    designation: 'BONDE ECOULEMENT',
    localisation: 'V201A02',
    famille: 'PIECES DETACHEES',
    date: '14/09/2026 07:32',
    qteTheoCentiemes: 300,
    qteComptCentiemes: 200,
    qteStockCentiemes: 300,
    ecartCentiemes: -100,
    pmpCentimes: 1890,
    montantEcartCentimes: -1890,
    texteBrut: 'SOCANOR ADRIA RD 082 080 0 …',
    ...modifs,
  };
}

function resultat(lignes: LigneEcart[], modifs: Partial<ResultatLecture> = {}): ResultatLecture {
  return {
    entete: {
      dateInventaire: 'Inventaire du 14/09/2026 à 07:32',
      edition: 'partielle',
      piedGauche: 'SOCIETE',
      piedDroit: 'Dealer Business DBS 17 17.01n',
    },
    lignes,
    anomalies: [],
    valeurEcartsCentimes: sommeMontants(lignes),
    diagnostic: {
      pagesEcarts: [1],
      pagesIgnorees: [],
      datesInventaire: ['Inventaire du 14/09/2026 à 07:32'],
      nbDatesTrouvees: lignes.length,
    },
    ...modifs,
  };
}

describe('controler', () => {
  it('aucune anomalie sur un état cohérent', () => {
    const lignes = [
      ligne(),
      ligne({ reference: '330058', montantEcartCentimes: null, pmpCentimes: 0 }),
    ];
    expect(controler(resultat(lignes))).toEqual([]);
  });

  it('ignore le total DBS : un écart avec « Valeur des écarts » ne produit aucune anomalie', () => {
    expect(controler(resultat([ligne()], { valeurEcartsCentimes: -1890 + 5000 }))).toEqual([]);
    expect(controler(resultat([ligne()], { valeurEcartsCentimes: null }))).toEqual([]);
  });

  it('bloque si nb lignes ≠ nb dates trouvées', () => {
    const r = resultat([ligne()]);
    r.diagnostic.nbDatesTrouvees = 2;
    const anomalies = controler(r);
    expect(estBloquant(anomalies)).toBe(true);
    expect(anomalies[0]?.raison).toBe('1 ligne du tableau n’a pas pu être lue');
    // Constat global, distinct des lignes en cause (écran des anomalies).
    expect(anomalies[0]).toMatchObject({ portee: 'etat', page: 0, texteBrut: '' });
  });

  it.each([
    [4, '3 lignes du tableau n’ont pas pu être lues'],
    [0, '1 ligne lue n’a pas de date valide dans la colonne Date'],
  ])('comptage lignes/dates (%i dates pour 1 ligne) : phrase française « %s »', (dates, phrase) => {
    const r = resultat([ligne()]);
    r.diagnostic.nbDatesTrouvees = dates;
    expect(controler(r).find((a) => a.portee === 'etat')?.raison).toBe(phrase);
  });

  it.each([
    ['référence absente', { reference: '' }],
    ['date absente ou invalide', { date: '' }],
    ['date absente ou invalide', { date: '14/09/26' }],
    ['Ecart ≠ Qté compt − Qté théo.', { ecartCentiemes: -200 }],
  ] as const)('bloque une ligne : %s', (raison, modifs) => {
    const lignes = [ligne(modifs)];
    const r = resultat(lignes);
    const anomalies = controler(r);
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0]).toMatchObject({ bloquante: true, page: 1 });
    expect(anomalies[0]?.raison).toContain(raison);
  });

  it('accepte un fournisseur vide (articles sans fournisseur dans DBS)', () => {
    expect(controler(resultat([ligne({ fournisseur: '' })]))).toEqual([]);
  });

  it('accepte la date seule (définitive) et date + heure (partielle)', () => {
    expect(controler(resultat([ligne({ date: '19/12/2025' })]))).toEqual([]);
  });

  it('accepte des quantités décimales ou négatives cohérentes', () => {
    const l = ligne({
      qteTheoCentiemes: 298,
      qteComptCentiemes: 0,
      ecartCentiemes: -298,
      montantEcartCentimes: -9652,
    });
    expect(controler(resultat([l]))).toEqual([]);
  });

  it('avertit (sans bloquer) sur un doublon exact fournisseur + référence + casier', () => {
    const anomalies = controler(resultat([ligne(), ligne({ page: 2 })]));
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0]).toMatchObject({ bloquante: false, page: 2 });
    expect(anomalies[0]?.raison).toContain('Doublon exact');
  });

  it('même référence chez deux fournisseurs : pas un doublon', () => {
    expect(controler(resultat([ligne(), ligne({ fournisseur: 'AUTRE' })]))).toEqual([]);
  });

  it('bloque sans page d’écarts et sur plusieurs dates d’inventaire', () => {
    const r = resultat([ligne()]);
    r.diagnostic.pagesEcarts = [];
    expect(estBloquant(controler(r))).toBe(true);
    const r2 = resultat([ligne()]);
    r2.diagnostic.datesInventaire = [
      'Inventaire du 14/09/2026 à 07:32',
      'Inventaire du 15/09/2026 à 07:32',
    ];
    expect(controler(r2)[0]?.raison).toContain("Plusieurs dates d'inventaire");
  });

  it('ne contrôle pas Mont. Ecart = Ecart × PMP (abandonné : PMP DBS plus précis)', () => {
    // 4 × 10,00 = 40,02 chez DBS.
    const l = ligne({
      qteTheoCentiemes: 600,
      qteComptCentiemes: 1000,
      ecartCentiemes: 400,
      pmpCentimes: 1000,
      montantEcartCentimes: 4002,
    });
    expect(controler(resultat([l]))).toEqual([]);
  });
});

describe('verifierArticlesPresents', () => {
  it('aucun article → ErreurLecture « aucunArticle » (RG-16)', () => {
    expect(() => verifierArticlesPresents(resultat([]), [])).toThrow(ErreurLecture);
    try {
      verifierArticlesPresents(resultat([]), []);
    } catch (e) {
      expect((e as ErreurLecture).code).toBe('aucunArticle');
    }
  });

  it('lignes rejetées : on laisse les anomalies s’afficher', () => {
    const bloquante = {
      page: 1,
      texteBrut: 'x',
      raison: 'illisible',
      bloquante: true,
      portee: 'ligne' as const,
    };
    expect(() => verifierArticlesPresents(resultat([]), [bloquante])).not.toThrow();
  });

  it('au moins un article : rien à signaler', () => {
    expect(() => verifierArticlesPresents(resultat([ligne()]), [])).not.toThrow();
  });
});
