import { describe, expect, it } from 'vitest';
import { versLigneComptage } from '@/lib/domain/mapping';
import type { LigneEcart } from '@/lib/domain/types';

const ligneEcart: LigneEcart = {
  page: 1,
  fournisseur: 'SUNROADEQUIP',
  constructeur: 'ACCESTORE',
  reference: '330058',
  designation: 'LYRE HAUTE PRESSION 70 CM',
  localisation: 'A02B00',
  famille: 'EQUIPEMENT EXTERIEUR/',
  date: '14/09/2026 07:32',
  qteTheoCentiemes: 400,
  qteComptCentiemes: 300,
  qteStockCentiemes: 400,
  ecartCentiemes: -100,
  pmpCentimes: 1060,
  montantEcartCentimes: -1060,
  texteBrut: 'brut',
};

describe('versLigneComptage', () => {
  it('reprend fournisseur, constructeur, référence, désignation ; casier = localisation ; PMP', () => {
    expect(versLigneComptage(ligneEcart)).toEqual({
      fournisseur: 'SUNROADEQUIP',
      constructeur: 'ACCESTORE',
      reference: '330058',
      designation: 'LYRE HAUTE PRESSION 70 CM',
      casier: 'A02B00',
      pmpCentimes: 1060,
    });
  });

  it('conserve les textes tels quels (espaces en tête, guillemets, encodage DBS)', () => {
    const resultat = versLigneComptage({
      ...ligneEcart,
      designation: '    1 MANIVELLES+RALLONGES IVOIRE',
      reference: '"BRIQUET TORCHE """"CONEY"""""',
      fournisseur: 'BOUTON + ROSACE Ã˜26MM',
      constructeur: 'BETTFUß',
    });
    expect(resultat.designation).toBe('    1 MANIVELLES+RALLONGES IVOIRE');
    expect(resultat.reference).toBe('"BRIQUET TORCHE """"CONEY"""""');
    expect(resultat.fournisseur).toBe('BOUTON + ROSACE Ã˜26MM');
    expect(resultat.constructeur).toBe('BETTFUß');
  });

  it('localisation vide → casier vide ; PMP nul conservé', () => {
    const resultat = versLigneComptage({
      ...ligneEcart,
      localisation: '',
      pmpCentimes: 0,
      montantEcartCentimes: null,
    });
    expect(resultat.casier).toBe('');
    expect(resultat.pmpCentimes).toBe(0);
  });

  it('ne porte pas les quantités (colonnes Qté théo. et Comptag vides, RG-07)', () => {
    expect(Object.keys(versLigneComptage(ligneEcart)).sort()).toEqual([
      'casier',
      'constructeur',
      'designation',
      'fournisseur',
      'pmpCentimes',
      'reference',
    ]);
  });
});
