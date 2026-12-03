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
  valeurEcartsN3,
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
import { ENTETE, JEU_N3, PAGE, TABLEAU, VALEUR_ECARTS, yBasLigne } from '@/lib/generation/gabarit';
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
  /** « Zone B : 16 », une entrée par feuille. */
  pages: string[];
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
 * Rangées imprimées de toutes les pages : « référence | Mont. Ecart » (le casier,
 * coupé à la largeur de colonne comme en demande 1, n'est pas comparé ici).
 */
function rangeesImprimees(pages: readonly PageTexte[]): string[] {
  const rangees: string[] = [];
  for (const page of pages) {
    for (let i = 0; i < TABLEAU.lignes.nombre; i++) {
      const reference = cellule(page, i, 'reference');
      if (reference === '') break;
      const cles = ['montantEcart'];
      rangees.push([reference, ...cles.map((cle) => cellule(page, i, cle))].join(' | '));
    }
  }
  return rangees;
}

/** Libellé de zone imprimé sur la ligne de « Page n° » (« Zone B », « Sans casier »). */
function zoneImprimee(page: PageTexte): string {
  const yLigne = PAGE.hauteur - ENTETE.zone.position.y;
  const textes = page.elements
    .filter((e) => Math.abs(e.y - yLigne) < TOLERANCE_Y)
    .map((e) => e.texte.trim())
    .filter((t) => /^(Zone \S+|Sans casier)$/.test(t));
  if (textes.length !== 1) throw new Error(`zone imprimée : ${JSON.stringify(textes)}`);
  return textes[0] ?? '';
}

describe('chiffres attendus (demande3-requirements.md §3, seuil 100 € du 03/12/2026)', () => {
  it.each([
    ['exemple1', 646, 193, 453],
    ['exemple2', 240, 81, 159],
    ['exemple3', 38, 2, 36],
  ] as const)('%s : %i articles → %i retenus, %i écartés', (nom, etat, retenus, ecartes) => {
    expect(lectures[nom].lignes).toHaveLength(etat);
    const { lignes, nbEcartees } = preparerLignesN3(lectures[nom].lignes);
    expect(lignes).toHaveLength(retenus);
    expect(nbEcartees).toBe(ecartes);
    expect(listes[nom].nbArticles).toBe(retenus);
    expect(listes[nom].nbEcartes).toBe(ecartes);
  });

  it.each([
    ['exemple1', 63, 153, 23],
    ['exemple2', 11, 71, 1],
    ['exemple3', 1, 2, 1],
  ] as const)(
    '%s : %i retenus par l’écart, %i par le montant, %i par les deux',
    (nom, parEcart, parMontant, lesDeux) => {
      const retenues = lectures[nom].lignes.filter(estRetenuN3);
      expect(retenues.filter(respecteConditionEcart)).toHaveLength(parEcart);
      expect(retenues.filter(respecteConditionMontant)).toHaveLength(parMontant);
      expect(
        retenues.filter((l) => respecteConditionEcart(l) && respecteConditionMontant(l)),
      ).toHaveLength(lesDeux);
      expect(retenues).toHaveLength(parEcart + parMontant - lesDeux);
    },
  );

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
    expect(
      [
        'GC4075',
        'HN8835',
        '827018',
        'TV1963',
        'TV1964',
        '564004B',
        'ECF-25',
        'TV1933',
        'X822062',
        'AA0110',
        '005581',
      ].map(verdict),
    ).toEqual([
      ['GC4075', '-4,00', '-160,00', true], // condition 2 seule
      ['HN8835', '122,00', '400,16', true], // les deux
      ['827018', '-15,00', '-150,75', true], // les deux
      ['TV1963', '-1,00', '-150,00', true], // condition 2
      ['TV1964', '1,00', '150,00', true], // condition 2
      ['564004B', expect.any(String), '100,14', true], // juste au-dessus de 100 €
      ['ECF-25', expect.any(String), '-100,06', true], // juste au-dessus de 100 € (négatif)
      ['TV1933', expect.any(String), '119,68', true], // écarté avec l'ancien seuil de 150 €
      ['X822062', '-5,00', '', true], // borne -5,00 incluse, Mont. vide
      ['AA0110', '1,00', '99,04', false], // juste sous 100 €
      ['005581', '-1,00', '-63,86', false],
    ]);
  });

  it('exemple3 : A0007796 (15 / 124,65) et FH-S820DAB (Mont. -133,00) affichés, 330058 (-1 / -10,60) écarté', () => {
    expect(attendus.exemple3.lignes).toEqual([
      'A0007796 |  | 124,65',
      'FH-S820DAB | Z15 | -133,00',
    ]);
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
      const [reference, , montant] = ligne.split(' | ');
      return [reference, montant].join(' | ');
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

  it('exemple1 : récapitulatif 193 retenus · 453 écartés · 83 sans casier · 11 pages', async () => {
    const resultat = await traiterFichiersN3(
      [fichier('exemple1.pdf', lireFixture('exemple1.pdf'))],
      { chargeur: chargeurNode },
    );
    if (resultat.statut !== 'succes') throw new Error(resultat.statut);
    expect(resultat.recapitulatif).toMatchObject({
      nbArticles: 193,
      nbEcartes: 453,
      nbArticlesEtat: 646,
      nbSansCasier: 83,
      nbPages: 11,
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
    // Écart de 4,99 et Mont. Ecart de 99,99 € : juste sous les deux seuils.
    const hors = (n: number) =>
      article(n, {
        qteTheo: '4,00',
        qteCompt: '8,99',
        ecart: '4,99',
        pmp: '20,04',
        montantEcart: '99,99',
      });
    const octets = await etatSynthetique(pagesPour([hors(1), hors(2)], {}, '199,98'));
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

  it('intitulés : … Casier | Comptag | Mont. Ecart, sans Qté compt ni PMP (D3-07)', () => {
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
        'Comptag',
        'Mont. Ecart',
      ]);
      expect(page.elements.map((e) => e.texte.trim())).not.toContain('PMP');
      expect(page.elements.map((e) => e.texte.trim())).not.toContain('Qté compt');
    }
  });

  it('Mont. Ecart : même colonne que le PMP, aligné à droite au format DBS, vide si vide', () => {
    const colonne = JEU_N3.colonnes.at(-1);
    expect(colonne).toMatchObject({ cle: 'montantEcart', alignement: 'droite', xTexte: 564.2 });
    const page = pagesListes.exemple1[0];
    if (page === undefined) throw new Error('page');
    // 0W70000513000 (page 1), retenu par l'écart, Mont. Ecart vide dans DBS (PMP 0,00).
    const rang = Array.from({ length: TABLEAU.lignes.nombre }, (_, i) => i).find(
      (i) => cellule(page, i, 'reference') === '0W70000513000',
    );
    if (rang === undefined) throw new Error('0W70000513000 absent de la page 1');
    expect(cellule(page, rang, 'montantEcart')).toBe('');
    // Fin de texte alignée sur la même abscisse que les PMP de la demande 1.
    const montants = page.elements.filter(
      (e) => dansColonne(e, 'montantEcart') && e.y > yIntitules + TOLERANCE_Y,
    );
    expect(montants.length).toBeGreaterThan(30);
    for (const m of montants) expect(m.x + m.largeur).toBeCloseTo(564.2, 0);
    expect(montants.map((m) => m.texte.trim())).toContain('-279,40');
  });

  it('Comptag vide, « Comptage n° » sans numéro (D3-08)', () => {
    for (const page of pagesListes.exemple2) {
      const basTableau = PAGE.hauteur - yBasLigne(TABLEAU.lignes.nombre - 1);
      const lignes = page.elements.filter(
        (e) => e.y > yIntitules + TOLERANCE_Y && e.y < basTableau,
      );
      expect(lignes.filter((e) => dansColonne(e, 'comptage'))).toEqual([]);
      expect(page.elements.some((e) => e.texte.trim() === 'Comptage n°')).toBe(true);
      expect(page.elements.some((e) => e.texte.trim() === 'LISTE DE COMPTAGE')).toBe(true);
    }
  });

  it('« Valeur des écarts » des articles retenus sur la dernière feuille seulement (D3-09), une zone par feuille, 40 lignes au plus', () => {
    // Somme des Mont. Ecart des seuls articles retenus (calculée), pas la valeur DBS de l'état.
    const totaux = { exemple1: '-32 398,38', exemple2: '-3 596,10', exemple3: '-8,35' } as const;
    for (const nom of EXEMPLES) {
      const pages = pagesListes[nom];
      pages.forEach((page, index) => {
        const derniere = index === pages.length - 1;
        const textes = page.elements.map((e) => e.texte.trim());
        expect(textes.includes(VALEUR_ECARTS.libelle), `${nom} p.${index + 1}`).toBe(derniere);
        if (derniere) expect(textes).toContain(totaux[nom]);
      });
      expect(valeurEcartsN3(preparerLignesN3(lectures[nom].lignes).lignes)).toBe(
        Math.round(Number(totaux[nom].replace(/ /g, '').replace(',', '.')) * 100),
      );
    }
    // exemple1 : sans casier 83 = 40 + 40 + 3, puis B, D, E, G, V, W (1 feuille chacune), Z 60 = 40 + 20.
    expect(pagesListes.exemple1).toHaveLength(11);
    expect(pagesListes.exemple2).toHaveLength(8);
    expect(pagesListes.exemple3).toHaveLength(2);
    expect(
      pagesListes.exemple1.map((p) => `${zoneImprimee(p)} : ${rangeesImprimees([p]).length}`),
    ).toEqual(attendus.exemple1.pages);
    expect(attendus.exemple1.pages).toEqual([
      'Sans casier : 40',
      'Sans casier : 40',
      'Sans casier : 3',
      'Zone B : 16',
      'Zone D : 5',
      'Zone E : 17',
      'Zone G : 4',
      'Zone V : 7',
      'Zone W : 1',
      'Zone Z : 40',
      'Zone Z : 20',
    ]);
  });

  it.each(EXEMPLES)(
    '%s : « Zone X » / « Sans casier » imprimé sur chaque feuille, entre « Comptage n° » et « Page n° »',
    (nom) => {
      const yLigne = PAGE.hauteur - ENTETE.zone.position.y;
      expect(pagesListes[nom].map(zoneImprimee)).toEqual(
        attendus[nom].pages.map((p) => p.split(' : ')[0]),
      );
      for (const page of pagesListes[nom]) {
        const ligne = page.elements.filter((e) => Math.abs(e.y - yLigne) < TOLERANCE_Y);
        const zone = ligne.find((e) => /^(Zone |Sans casier)/.test(e.texte.trim()));
        const comptage = ligne.find((e) => e.texte.trim().startsWith('Comptage n°'));
        const numero = ligne.find((e) => e.texte.trim().startsWith('Page n°'));
        if (zone === undefined || comptage === undefined || numero === undefined) {
          throw new Error('ligne Comptage n° / Zone / Page n° incomplète');
        }
        expect(zone.x).toBeGreaterThan(comptage.x + comptage.largeur);
        expect(zone.x + zone.largeur).toBeLessThan(numero.x);
        expect(zone.x + zone.largeur / 2).toBeCloseTo(PAGE.largeur / 2, 0); // centré sur la page
      }
    },
  );

  it('40 articles retenus sur une feuille pleine : la « Valeur des écarts » passe sur une 2ᵉ feuille de la même zone', async () => {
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
    expect(liste.nbPages).toBe(2);
    const pages = await chargerDonnees(liste.octets);
    expect(pages).toHaveLength(2);
    expect(rangeesImprimees(pages)).toHaveLength(TABLEAU.lignes.nombre);
    // 40 × 160,00 = 6 400,00, calculé sur les articles retenus.
    const textes2 = pages[1]?.elements.map((e) => e.texte.trim()) ?? [];
    expect(textes2).toContain(VALEUR_ECARTS.libelle);
    expect(textes2).toContain('6 400,00');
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
