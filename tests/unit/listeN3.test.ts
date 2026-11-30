/**
 * Demande 3 — « Liste des écarts N°2 → Liste de comptage N°3 » : chiffres des exemples
 * (fichier d'or tests/attendus/n3.json, vérifié contre demande3-requirements.md §3),
 * traitement de la page, PDF généré (colonne Mont. Ecart, pas de PMP, pas de « Valeur des
 * écarts », nom de fichier et titre) et cas « aucun article retenu ».
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyserLectureN3, traiterFichiersN3 } from '@/lib/app/traiterEcartsN3';
import type { FichierDepose } from '@/lib/app/traiterFichier';
import { estRetenuN3, preparerLignesN3 } from '@/lib/domain/filtreN3';
import { nomFichierListeN3, titreListeN3 } from '@/lib/domain/site';
import type { ResultatLecture } from '@/lib/domain/types';
import { ErreurLecture } from '@/lib/erreurs';
import type { ElementTexte, PageTexte } from '@/lib/extraction/elementsTexte';
import { lireEcarts } from '@/lib/extraction/lireEcarts';
import { formaterCentimes } from '@/lib/extraction/nombres';
import { chargeurNode } from '@/lib/extraction/pdfjsNode';
import { JEU_N3, PAGE, TABLEAU, VALEUR_ECARTS, yBasLigne } from '@/lib/generation/gabarit';
import {
  construireListeComptageN3,
  type ListeComptageN3,
} from '@/lib/generation/genererListeComptageN3';
import type { PolicesListe } from '@/lib/generation/documentDbs';
import { MESSAGES } from '@/lib/messages';
import { article, etatSynthetique, pagesPour } from './robustesse-outils';
import { chargerDonnees, chargerFixture, lireAttendu, lireFixture } from './outils/fixtures';

const racine = fileURLToPath(new URL('../../', import.meta.url));
const polices: PolicesListe = {
  regular: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Regular.ttf'))),
  bold: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Bold.ttf'))),
};
const DATE_GENERATION = new Date(2026, 10, 30, 14, 30);
const TOLERANCE_Y = 1;
const EXEMPLES = ['exemple1', 'exemple2', 'exemple3'] as const;
type Exemple = (typeof EXEMPLES)[number];

interface AttenduN3 {
  nomFichier: string;
  nbArticlesEtat: number;
  nbRetenus: number;
  nbEcartes: number;
  nbSansCasier: number;
  nbPages: number;
  ecartes: { reference: string; ecart: string; montantEcart: string }[];
  lignes: string[];
}
const attendus = lireAttendu<Record<Exemple, AttenduN3>>('n3.json');

const lectures = {} as Record<Exemple, ResultatLecture>;
const listes = {} as Record<Exemple, ListeComptageN3>;
const pagesListes = {} as Record<Exemple, PageTexte[]>;

beforeAll(async () => {
  for (const nom of EXEMPLES) {
    lectures[nom] = lireEcarts(await chargerFixture(`${nom}.pdf`));
    listes[nom] = await construireListeComptageN3(lectures[nom], {
      dateGeneration: DATE_GENERATION,
      polices,
    });
    pagesListes[nom] = await chargerDonnees(listes[nom].octets);
  }
}, 120_000);

// Relecture du PDF : texte d'une cellule (rangée `index`, colonne `cle` de JEU_N3).
const yTexteLigne = (index: number): number =>
  PAGE.hauteur - (yBasLigne(index) + TABLEAU.lignes.decalageTexte);

function dansColonne(element: ElementTexte, cle: string): boolean {
  const colonne = JEU_N3.colonnes.find((c) => c.cle === cle);
  if (colonne === undefined) throw new Error(cle);
  const milieu = element.x + element.largeur / 2;
  return milieu > colonne.xGauche && milieu < colonne.xDroite;
}

function cellule(page: PageTexte, index: number, cle: string): string {
  const y = yTexteLigne(index);
  return page.elements
    .filter((e) => Math.abs(e.y - y) < TOLERANCE_Y && dansColonne(e, cle))
    .map((e) => e.texte)
    .join('')
    .trim();
}

/**
 * Rangées imprimées de toutes les pages : « référence | Qté compt | Mont. Ecart » (le casier,
 * coupé à la largeur de colonne comme en demande 1, n'est pas comparé ici).
 */
function rangeesImprimees(pages: readonly PageTexte[]): string[] {
  const rangees: string[] = [];
  for (const page of pages) {
    for (let i = 0; i < TABLEAU.lignes.nombre; i++) {
      const reference = cellule(page, i, 'reference');
      if (reference === '') break;
      const cles = ['qteCompt', 'montantEcart'];
      rangees.push([reference, ...cles.map((cle) => cellule(page, i, cle))].join(' | '));
    }
  }
  return rangees;
}

describe('chiffres attendus (demande3-requirements.md §3)', () => {
  it.each([
    ['exemple1', 646, 639, 7],
    ['exemple2', 240, 240, 0],
    ['exemple3', 38, 38, 0],
  ] as const)('%s : %i articles → %i retenus, %i écartés', (nom, etat, retenus, ecartes) => {
    expect(lectures[nom].lignes).toHaveLength(etat);
    const { lignes, nbEcartees } = preparerLignesN3(lectures[nom].lignes);
    expect(lignes).toHaveLength(retenus);
    expect(nbEcartees).toBe(ecartes);
    expect(listes[nom].nbArticles).toBe(retenus);
    expect(listes[nom].nbEcartes).toBe(ecartes);
  });

  it('exemple1 : les 7 articles écartés, nommés et valorisés', () => {
    const ecartes = lectures.exemple1.lignes
      .filter((l) => !estRetenuN3(l))
      .map((l) => [
        l.reference,
        formaterCentimes(l.ecartCentiemes),
        l.montantEcartCentimes === null ? '' : formaterCentimes(l.montantEcartCentimes),
      ]);
    expect(ecartes).toEqual([
      ['009121', '-8,00', '-213,36'],
      ['696886', '-8,00', '-223,04'],
      ['819041', '-8,00', '-216,16'],
      ['827018', '-15,00', '-150,75'],
      ['9918373', '-6,00', '-429,06'],
      ['AT2059C', '-6,00', '-210,60'],
      ['HN8835', '122,00', '400,16'],
    ]);
  });

  it('exemple3 : 330058 (-1 / -10,60) et A0007796 (15 / 124,65) sont affichés', () => {
    const lignes = attendus.exemple3.lignes;
    expect(lignes).toContain('330058 | A02B00 | 3,00 | -10,60');
    expect(lignes).toContain('A0007796 |  | 14,00 | 124,65');
    const a0007796 = lectures.exemple3.lignes.find((l) => l.reference === 'A0007796');
    expect(a0007796?.ecartCentiemes).toBe(1_500);
  });

  it.each(EXEMPLES)('%s : identique au fichier d’or (tests/attendus/n3.json)', (nom) => {
    const attendu = attendus[nom];
    const { lignes, nbEcartees } = preparerLignesN3(lectures[nom].lignes);
    expect(lignes).toHaveLength(attendu.nbRetenus);
    expect(nbEcartees).toBe(attendu.nbEcartes);
    expect(attendu.ecartes).toHaveLength(attendu.nbEcartes);
    expect(listes[nom].nbPages).toBe(attendu.nbPages);
    expect(listes[nom].nomFichier).toBe(attendu.nomFichier);
    // Le PDF imprime exactement ces lignes, dans cet ordre, avec ces valeurs.
    const sansCasier = attendu.lignes.map((ligne) => {
      const [reference, , qte, montant] = ligne.split(' | ');
      return [reference, qte, montant].join(' | ');
    });
    expect(rangeesImprimees(pagesListes[nom])).toEqual(sansCasier);
  });
});

describe('traitement de la page 3 (lecture identique à la page 1)', () => {
  const fichier = (nom: string, octets: Uint8Array): FichierDepose => ({
    name: nom,
    size: octets.length,
    arrayBuffer: () => Promise.resolve(octets.slice().buffer),
  });

  it('exemple1 : récapitulatif 639 retenus · 7 écartés · 200 sans casier · 16 pages', async () => {
    const resultat = await traiterFichiersN3(
      [fichier('exemple1.pdf', lireFixture('exemple1.pdf'))],
      { chargeur: chargeurNode },
    );
    if (resultat.statut !== 'succes') throw new Error(resultat.statut);
    expect(resultat.recapitulatif).toMatchObject({
      nbArticles: 639,
      nbEcartes: 7,
      nbArticlesEtat: 646,
      nbSansCasier: 200,
      nbPages: 16,
      site: 'AMIENS - DURY',
      dateInventaire: 'Inventaire du 19/12/2025 à 07:43',
    });
    expect(resultat.lignes.map((l) => l.reference)).not.toContain('HN8835');
  }, 30_000);

  it('une liste de comptage déposée ici → même refus que la page 1, renvoi vers le tri', async () => {
    const resultat = await traiterFichiersN3([fichier('modele.pdf', lireFixture('modele.pdf'))], {
      chargeur: chargeurNode,
    });
    expect(resultat).toEqual({
      statut: 'erreur',
      code: 'pasEtatEcarts',
      message: MESSAGES.pasEtatEcarts,
      renvoi: 'listeComptage',
    });
  }, 30_000);

  it('mêmes contrôles : une ligne incohérente bloque la liste N°3', async () => {
    const octets = await etatSynthetique(
      pagesPour([article(1), article(2, { ecart: '-3,00' })], {}, '-21,20'),
    );
    const resultat = await traiterFichiersN3([fichier('incoherent.pdf', octets)], {
      chargeur: chargeurNode,
    });
    expect(resultat.statut).toBe('anomalies');
  }, 30_000);

  it('aucun article retenu → message dédié, pas de liste (D3-11)', async () => {
    // Écart de 10 et Mont. Ecart de 160 € : les deux conditions échouent.
    const hors = (n: number) =>
      article(n, {
        qteTheo: '4,00',
        qteCompt: '14,00',
        ecart: '10,00',
        pmp: '16,00',
        montantEcart: '160,00',
      });
    const octets = await etatSynthetique(pagesPour([hors(1), hors(2)], {}, '320,00'));
    const resultat = await traiterFichiersN3([fichier('aucun.pdf', octets)], {
      chargeur: chargeurNode,
    });
    expect(resultat).toEqual({
      statut: 'erreur',
      code: 'aucunArticleRetenuN3',
      message: MESSAGES.aucunArticleRetenuN3,
    });
    expect(MESSAGES.aucunArticleRetenuN3).toBe(
      'Aucun article ne respecte les conditions : rien à recompter.',
    );

    const lecture = lireEcarts(await chargerDonnees(octets));
    expect(analyserLectureN3(lecture).statut).toBe('erreur');
    await expect(
      construireListeComptageN3(lecture, { dateGeneration: DATE_GENERATION, polices }),
    ).rejects.toMatchObject({ code: 'aucunArticleRetenuN3' });
    await expect(
      construireListeComptageN3(lecture, { dateGeneration: DATE_GENERATION, polices }),
    ).rejects.toBeInstanceOf(ErreurLecture);
  }, 30_000);
});

describe('PDF de la liste N°3', () => {
  const yIntitules = PAGE.hauteur - TABLEAU.enTete.yTexte;

  it('intitulés : … Qté compt | Comptag | Mont. Ecart, sans PMP (D3-07)', () => {
    for (const page of pagesListes.exemple1) {
      const intitules = page.elements
        .filter((e) => Math.abs(e.y - yIntitules) < TOLERANCE_Y)
        .sort((a, b) => a.x - b.x)
        .map((e) => e.texte.trim());
      expect(intitules).toEqual([
        'Fournis.',
        'Constr.',
        'Référence',
        'Désignation',
        'Casier',
        'Qté compt',
        'Comptag',
        'Mont. Ecart',
      ]);
      expect(page.elements.map((e) => e.texte.trim())).not.toContain('PMP');
    }
  });

  it('Mont. Ecart : même colonne que le PMP, aligné à droite au format DBS, vide si vide', () => {
    const colonne = JEU_N3.colonnes.at(-1);
    expect(colonne).toMatchObject({ cle: 'montantEcart', alignement: 'droite', xTexte: 564.2 });
    const page = pagesListes.exemple3[0];
    if (page === undefined) throw new Error('page');
    // 1re rangée : 55560000, Mont. Ecart vide dans DBS (PMP 0,00) → cellule vide.
    expect(cellule(page, 0, 'reference')).toBe('55560000');
    expect(cellule(page, 0, 'montantEcart')).toBe('');
    // Fin de texte alignée sur la même abscisse que les PMP de la demande 1.
    const montants = page.elements.filter(
      (e) => dansColonne(e, 'montantEcart') && e.y > yIntitules + TOLERANCE_Y,
    );
    expect(montants.length).toBeGreaterThan(30);
    for (const m of montants) expect(m.x + m.largeur).toBeCloseTo(564.2, 0);
    expect(montants.map((m) => m.texte.trim())).toContain('-133,00');
  });

  it('Comptag vide, Qté compt remplie, « Comptage n° » sans numéro (D3-08)', () => {
    for (const page of pagesListes.exemple2) {
      const basTableau = PAGE.hauteur - yBasLigne(TABLEAU.lignes.nombre - 1);
      const lignes = page.elements.filter(
        (e) => e.y > yIntitules + TOLERANCE_Y && e.y < basTableau,
      );
      expect(lignes.filter((e) => dansColonne(e, 'comptage'))).toEqual([]);
      for (let i = 0; i < TABLEAU.lignes.nombre; i++) {
        if (cellule(page, i, 'reference') === '') break;
        expect(cellule(page, i, 'qteCompt')).toMatch(/^-?\d[\d ]*,\d\d$/);
      }
      expect(page.elements.some((e) => e.texte.trim() === 'Comptage n°')).toBe(true);
      expect(page.elements.some((e) => e.texte.trim() === 'LISTE DE COMPTAGE')).toBe(true);
    }
  });

  it('jamais de rangée « Valeur des écarts » (D3-09), 40 lignes par page', () => {
    for (const nom of EXEMPLES) {
      for (const page of pagesListes[nom]) {
        expect(page.elements.some((e) => e.texte.includes(VALEUR_ECARTS.libelle))).toBe(false);
      }
    }
    // exemple2 : 240 = 6 × 40 → 6 pages exactement (pas de 7e page pour une rangée total).
    expect(pagesListes.exemple2).toHaveLength(6);
    expect(pagesListes.exemple1).toHaveLength(16);
    expect(rangeesImprimees(pagesListes.exemple1.slice(0, 1))).toHaveLength(40);
    expect(rangeesImprimees(pagesListes.exemple1.slice(-1))).toHaveLength(39);
  });

  it.each([
    ['exemple1', 'liste_de_comptage_N3_AMIENS_DURY'],
    ['exemple2', 'liste_de_comptage_N3_SECLIN'],
    ['exemple3', 'liste_de_comptage_N3_CAMPING_CAR_DE_L_ODON'],
  ] as const)('%s : fichier %s.pdf, métadonnée Title identique (D3-10)', async (nom, titre) => {
    expect(listes[nom].nomFichier).toBe(`${titre}.pdf`);
    expect(titreListeN3(lectures[nom].entete)).toBe(titre);
    expect(nomFichierListeN3(lectures[nom].entete)).toBe(`${titre}.pdf`);
    const document = await PDFDocument.load(listes[nom].octets, { updateMetadata: false });
    expect(document.getTitle()).toBe(titre);
    expect(document.catalog.getOrCreateViewerPreferences().getDisplayDocTitle()).toBe(true);
  });

  it('site vide : liste_de_comptage_N3', () => {
    expect(titreListeN3({ piedGauche: '' })).toBe('liste_de_comptage_N3');
  });
});
