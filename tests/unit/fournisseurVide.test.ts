/**
 * Export réel de Sonia (07/12/2026) : « ECART 2EME COMPTAGE.pdf ». Deux articles AUTRES MARQ
 * n'ont pas de fournisseur dans DBS (pages 1 et 5) : ils doivent être repris, colonne
 * Fournis. vide, et non bloquer la liste (étapes 1 et 3).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { analyserLecture } from '@/lib/app/traiterFichier';
import { analyserLectureN3 } from '@/lib/app/traiterEcartsN3';
import type { ResultatLecture } from '@/lib/domain/types';
import { lireEcarts } from '@/lib/extraction/lireEcarts';
import { controler } from '@/lib/validation/controles';
import { chargerFixture } from './outils/fixtures';

let lecture: ResultatLecture;

beforeAll(async () => {
  lecture = lireEcarts(await chargerFixture('ecarts_fournisseur_vide.pdf'));
}, 30_000);

describe('état « Ecarts d’inventaire » avec des fournisseurs vides', () => {
  it('lit les deux articles sans fournisseur, colonnes bien placées', () => {
    const sansFournisseur = lecture.lignes.filter((l) => l.fournisseur.trim() === '');
    expect(sansFournisseur.map((l) => [l.page, l.constructeur, l.reference, l.localisation])).toEqual([
      [1, 'AUTRES MARQ', '1I0W70000184000', ''],
      [5, 'AUTRES MARQ', 'VN241924P', 'B02A03'],
    ]);
    const [premier] = sansFournisseur;
    expect(premier?.designation).toBe('CHARNIERES / CERNIERA ART.283');
    expect(premier?.ecartCentiemes).toBe(-300);
    expect(premier?.montantEcartCentimes).toBe(-1290);
  });

  it('aucune anomalie bloquante : la liste N°2 est générée', () => {
    expect(controler(lecture).filter((a) => a.bloquante)).toEqual([]);
    expect(analyserLecture(lecture).statut).toBe('succes');
  });

  it('la liste N°3 est générée aussi', () => {
    expect(analyserLectureN3(lecture).statut).toBe('succes');
  });
});
