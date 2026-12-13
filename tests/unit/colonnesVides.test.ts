/**
 * Demandes 1, 2 et 3 — un Fournisseur ou un Constructeur vide ne bloque jamais le document
 * (Sonia, 07/12 et 13/12/2026) : DBS exporte des articles sans fournisseur ou sans constructeur.
 * L'article est repris tel quel, colonne vide.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { analyserLecture } from '@/lib/app/traiterFichier';
import { analyserLectureN3 } from '@/lib/app/traiterEcartsN3';
import { analyserListe } from '@/lib/app/traiterListe';
import type { LigneListe, ResultatLectureListe } from '@/lib/domain/types';
import { lireEcarts } from '@/lib/extraction/lireEcarts';
import { lireListeComptage } from '@/lib/extraction/lireListeComptage';
import { chargerDonnees, chargerFixture } from './outils/fixtures';
import { imprimerListeEntree } from './outils/fabriqueListe';
import { article, etatSynthetique, pagesPour } from './robustesse-outils';

describe('demandes 1 et 3 : état « Ecarts d’inventaire »', () => {
  // Gros écarts (−6, −120 €) : tous retenus aussi pour la liste N°3.
  const gros = {
    qteTheo: '10,00',
    qteCompt: '4,00',
    qteStock: '10,00',
    ecart: '-6,00',
    pmp: '20,00',
    montantEcart: '-120,00',
  };
  const lignes = [
    article(1, gros),
    article(2, { ...gros, fournisseur: '' }),
    article(3, { ...gros, constructeur: '' }),
    article(4, { ...gros, fournisseur: '', constructeur: '' }),
    article(5, gros),
  ];

  it('fournisseur et/ou constructeur vides : lus, aucune anomalie, listes N°2 et N°3 générées', async () => {
    const lecture = lireEcarts(
      await chargerDonnees(await etatSynthetique(pagesPour(lignes, {}, '-600,00'))),
    );
    expect(lecture.lignes.map((l) => [l.fournisseur, l.constructeur, l.reference])).toEqual([
      ['SUNROADEQUIP', 'ACCESTORE', 'R00001'],
      ['', 'ACCESTORE', 'R00002'],
      ['SUNROADEQUIP', '', 'R00003'],
      ['', '', 'R00004'],
      ['SUNROADEQUIP', 'ACCESTORE', 'R00005'],
    ]);
    // Les autres colonnes restent à leur place.
    expect(lecture.lignes[3]?.designation).toBe('ARTICLE NUMERO 4');
    expect(lecture.lignes[3]?.localisation).toBe('A02B00');
    expect(lecture.lignes[3]?.montantEcartCentimes).toBe(-12000);
    expect(lecture.anomalies.filter((a) => a.bloquante)).toEqual([]);
    expect(analyserLecture(lecture).statut).toBe('succes');
    expect(analyserLectureN3(lecture).statut).toBe('succes');
  });
});

describe('demande 2 : « Liste de comptage » à trier', () => {
  let modele: ResultatLectureListe;
  beforeAll(async () => {
    modele = lireListeComptage(await chargerFixture('modele.pdf'));
  }, 30_000);

  it('fournisseur et/ou constructeur vides : lus, liste triée générée', async () => {
    const base = modele.lignes.slice(0, 6);
    const vides: LigneListe[] = base.map((l, i) => ({
      ...l,
      fournisseur: i === 1 || i === 3 ? '' : l.fournisseur,
      constructeur: i === 2 || i === 3 ? '' : l.constructeur,
    }));
    const lecture = lireListeComptage(
      await chargerDonnees(await imprimerListeEntree(modele, vides)),
    );
    expect(lecture.lignes.map((l) => [l.fournisseur, l.constructeur, l.reference])).toEqual(
      vides.map((l) => [l.fournisseur, l.constructeur, l.reference]),
    );
    expect(lecture.anomalies.filter((a) => a.bloquante)).toEqual([]);
    expect(analyserListe(lecture).statut).toBe('succes');
  });
});
