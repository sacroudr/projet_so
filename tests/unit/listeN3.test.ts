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
import {
  estRetenuN3,
  preparerLignesN3,
  respecteConditionEcart,
  respecteConditionMontant,
} from '@/lib/domain/filtreN3';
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
    ['exemple1', 646, 161, 485],
    ['exemple2', 240, 66, 174],
    ['exemple3', 38, 1, 37],
  ] as const)('%s : %i articles → %i retenus, %i écartés', (nom, etat, retenus, ecartes) => {
    expect(lectures[nom].lignes).toHaveLength(etat);
    const { lignes, nbEcartees } = preparerLignesN3(lectures[nom].lignes);
    expect(lignes).toHaveLength(retenus);
    expect(nbEcartees).toBe(ecartes);
    expect(listes[nom].nbArticles).toBe(retenus);
    expect(listes[nom].nbEcartes).toBe(ecartes);
  });

  it('exemple1 : 63 retenus par l’écart, 108 par le montant, 10 par les deux', () => {
    const retenues = lectures.exemple1.lignes.filter(estRetenuN3);
    expect(retenues.filter(respecteConditionEcart)).toHaveLength(63);
    expect(retenues.filter(respecteConditionMontant)).toHaveLength(108);
    expect(
      retenues.filter((l) => respecteConditionEcart(l) && respecteConditionMontant(l)),
    ).toHaveLength(10);
  });

  it('exemple1 : cas nommés (montant seul, les deux, bornes exactes, Mont. vide)', () => {
    const verdict = (reference: string): [string, string, string, boolean] => {
      const ligne = lectures.exemple1.lignes.find((l) => l.reference === reference);
      if (ligne === undefined) throw new Error(reference);
      return [
        reference,
        formaterCentimes(ligne.ecartCentiemes),
        ligne.montantEcartCentimes === null ? '' : formaterCentimes(ligne.montantEcartCentimes),
        estRetenuN3(ligne),
      ];
    };
    expect(['GC4075', 'HN8835', '827018', 'TV1963', 'TV1964', 'X822062'].map(verdict)).toEqual([
      ['GC4075', '-4,00', '-160,00', true], // condition 2 seule
      ['HN8835', '122,00', '400,16', true], // les deux
      ['827018', '-15,00', '-150,75', true], // les deux
      ['TV1963', '-1,00', '-150,00', true], // borne -150,00 incluse
      ['TV1964', '1,00', '150,00', true], // borne 150,00 incluse
      ['X822062', '-5,00', '', true], // borne -5,00 incluse, Mont. vide
    ]);
  });

  it('exemple3 : seul A0007796 (15 / 124,65) est affiché, 330058 (-1 / -10,60) écarté', () => {
    expect(attendus.exemple3.lignes).toEqual(['A0007796 |  | 14,00 | 124,65']);
    expect(attendus.exemple3.ecartes).toContainEqual({
      reference: '330058',
      ecart: '-1,00',
      montantEcart: '-10,60',
    });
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

  it('exemple1 : récapitulatif 161 retenus · 485 écartés · 69 sans casier · 5 pages', async () => {
    const resultat = await traiterFichiersN3(
      [fichier('exemple1.pdf', lireFixture('exemple1.pdf'))],
      { chargeur: chargeurNode },
    );
    if (resultat.statut !== 'succes') throw new Error(resultat.statut);
    expect(resultat.recapitulatif).toMatchObject({
      nbArticles: 161,
      nbEcartes: 485,
      nbArticlesEtat: 646,
      nbSansCasier: 69,
      nbPages: 5,
      site: 'AMIENS - DURY',
      dateInventaire: 'Inventaire du 19/12/2025 à 07:43',
    });
    const references = resultat.lignes.map((l) => l.reference);
    expect(references).toContain('HN8835');
    expect(references).not.toContain('330058');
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
    // Écart de 4,99 et Mont. Ecart de 149,99 € : juste sous les deux seuils.
    const hors = (n: number) =>
      article(n, {
        qteTheo: '4,00',
        qteCompt: '8,99',
        ecart: '4,99',
        pmp: '30,06',
        montantEcart: '149,99',
      });
    const octets = await etatSynthetique(pagesPour([hors(1), hors(2)], {}, '299,98'));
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
    const page = pagesListes.exemple1[0];
    if (page === undefined) throw new Error('page');
    // 2e rangée : 0W70000513000, retenu par l'écart, Mont. Ecart vide dans DBS (PMP 0,00).
    expect(cellule(page, 1, 'reference')).toBe('0W70000513000');
    expect(cellule(page, 1, 'montantEcart')).toBe('');
    // Fin de texte alignée sur la même abscisse que les PMP de la demande 1.
    const montants = page.elements.filter(
      (e) => dansColonne(e, 'montantEcart') && e.y > yIntitules + TOLERANCE_Y,
    );
    expect(montants.length).toBeGreaterThan(30);
    for (const m of montants) expect(m.x + m.largeur).toBeCloseTo(564.2, 0);
    expect(montants.map((m) => m.texte.trim())).toContain('-279,40');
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
    // exemple1 : 161 = 4 × 40 + 1 → 5 pages, la dernière avec une seule rangée.
    expect(pagesListes.exemple1).toHaveLength(5);
    expect(pagesListes.exemple2).toHaveLength(2);
    expect(pagesListes.exemple3).toHaveLength(1);
    expect(rangeesImprimees(pagesListes.exemple1.slice(0, 1))).toHaveLength(40);
    expect(rangeesImprimees(pagesListes.exemple1.slice(-1))).toHaveLength(1);
  });

  it('40 articles retenus = 1 page exactement (pas de 2ᵉ page pour une rangée total)', async () => {
    const gros = (n: number) =>
      article(n, {
        qteTheo: '4,00',
        qteCompt: '14,00',
        ecart: '10,00',
        pmp: '16,00',
        montantEcart: '160,00',
      });
    const articles = Array.from({ length: TABLEAU.lignes.nombre }, (_, i) => gros(i + 1));
    const octets = await etatSynthetique(pagesPour(articles, {}, '6 400,00'));
    const liste = await construireListeComptageN3(lireEcarts(await chargerDonnees(octets)), {
      dateGeneration: DATE_GENERATION,
      polices,
    });
    expect(liste.nbArticles).toBe(TABLEAU.lignes.nombre);
    expect(liste.nbPages).toBe(1);
    const pages = await chargerDonnees(liste.octets);
    expect(pages).toHaveLength(1);
    expect(rangeesImprimees(pages)).toHaveLength(TABLEAU.lignes.nombre);
  }, 30_000);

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
