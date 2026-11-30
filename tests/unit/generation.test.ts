import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { versLigneComptage } from '@/lib/domain/mapping';
import { nomFichierSortie } from '@/lib/domain/site';
import { trierLignes } from '@/lib/domain/tri';
import type { EnTeteInventaire, LigneComptage, ResultatLecture } from '@/lib/domain/types';
import { ErreurLecture } from '@/lib/erreurs';
import type { ElementTexte, PageTexte } from '@/lib/extraction/elementsTexte';
import { lireEcarts } from '@/lib/extraction/lireEcarts';
import {
  CARACTERE_REMPLACEMENT,
  assainirTexte,
  dessinerPage,
  preparerPolice,
} from '@/lib/generation/dessinerPage';
import {
  ENTETE,
  FILTRES,
  CADRE_COMPTAGE_SIGNATURE,
  JEU_ECARTS,
  JEU_TRI,
  PAGE,
  TABLEAU,
  VALEUR_ECARTS,
  yBasLigne,
  type CleColonne,
} from '@/lib/generation/gabarit';
import {
  construireListeComptage,
  formaterDateGeneration,
  genererListeComptage,
  paginer,
  type ListeComptage,
  type PolicesListe,
} from '@/lib/generation/genererListeComptage';
import { chargerDonnees, chargerFixture } from './outils/fixtures';

const racine = fileURLToPath(new URL('../../', import.meta.url));
const polices: PolicesListe = {
  regular: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Regular.ttf'))),
  bold: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Bold.ttf'))),
};
/** 26/11/2026 14:30, heure locale : affichage indépendant du fuseau. */
const DATE_GENERATION = new Date(2026, 10, 26, 14, 30);
const TOLERANCE_Y = 1;

const ENTETE_TEST: EnTeteInventaire = {
  dateInventaire: 'Inventaire du 14/09/2026 à 07:32',
  edition: 'partielle',
  piedGauche: 'SOCIETE TEST - 01 - SITE - UTILISATEUR',
  piedDroit: 'Dealer Business DBS 17 17.01n',
};

function ligne(numero: number, surcharge: Partial<LigneComptage> = {}): LigneComptage {
  return {
    fournisseur: 'FOUR',
    constructeur: 'CONS',
    reference: `REF${numero.toString().padStart(4, '0')}`,
    designation: `ARTICLE ${numero}`,
    casier: 'A01',
    pmpCentimes: 100 * numero,
    ...surcharge,
  };
}

function generer(
  lignes: readonly LigneComptage[],
  valeurEcartsCentimes: number | null = null,
): Promise<Uint8Array> {
  return genererListeComptage({
    entete: ENTETE_TEST,
    lignes,
    valeurEcartsCentimes,
    dateGeneration: DATE_GENERATION,
    polices,
  });
}

// ---------------------------------------------------------------------------
// Relecture du PDF généré (pdf.js) : texte par page, par rangée et par colonne
// ---------------------------------------------------------------------------

const textes = (page: PageTexte): string[] => page.elements.map((e) => e.texte);

/** Ligne de base (origine haut de page, repère pdf.js) d'une rangée article. */
const yTexteLigne = (index: number): number =>
  PAGE.hauteur - (yBasLigne(index) + TABLEAU.lignes.decalageTexte);

function dansColonne(element: ElementTexte, cle: CleColonne): boolean {
  const colonne = JEU_ECARTS.colonnes.find((c) => c.cle === cle);
  if (colonne === undefined) throw new Error(cle);
  const milieu = element.x + element.largeur / 2;
  return milieu > colonne.xGauche && milieu < colonne.xDroite;
}

function cellule(page: PageTexte, index: number, cle: CleColonne): string {
  const y = yTexteLigne(index);
  return page.elements
    .filter((e) => Math.abs(e.y - y) < TOLERANCE_Y && dansColonne(e, cle))
    .map((e) => e.texte)
    .join('')
    .trim();
}

/** Nombre de rangées articles portant du texte sur la page (la référence n'est jamais vide). */
function nbRangeesRemplies(page: PageTexte): number {
  let n = 0;
  while (n < TABLEAU.lignes.nombre && cellule(page, n, 'reference') !== '') n++;
  return n;
}

/** Éléments du libellé « Valeur des écarts » sur la page. */
const libellesValeurEcarts = (page: PageTexte): ElementTexte[] =>
  page.elements.filter((e) => e.texte.trim() === VALEUR_ECARTS.libelle);

/** Montant imprimé dans la rangée « Valeur des écarts » à l'index `index`, ou ''. */
function montantValeurEcarts(page: PageTexte, index: number): string {
  const y = yTexteLigne(index);
  return page.elements
    .filter((e) => Math.abs(e.y - y) < TOLERANCE_Y && dansColonne(e, 'pmp'))
    .map((e) => e.texte)
    .join('')
    .trim();
}

// ---------------------------------------------------------------------------
// Exemples réels
// ---------------------------------------------------------------------------

const listes: Record<string, ListeComptage> = {};
const pagesListes: Record<string, PageTexte[]> = {};
const lectures: Record<string, ResultatLecture> = {};

beforeAll(async () => {
  for (const nom of ['exemple1', 'exemple2', 'exemple3']) {
    const lecture = lireEcarts(await chargerFixture(`${nom}.pdf`));
    lectures[nom] = lecture;
    const liste = await construireListeComptage(lecture, {
      dateGeneration: DATE_GENERATION,
      polices,
    });
    listes[nom] = liste;
    pagesListes[nom] = await chargerDonnees(liste.octets);
  }
}, 120_000);

function pagesDe(nom: string): PageTexte[] {
  const pages = pagesListes[nom];
  if (pages === undefined) throw new Error(`${nom} non généré`);
  return pages;
}

describe('génération — nombre de pages', () => {
  it.each([
    ['exemple3', 38, 1],
    // 240 = 6 × 40 : la Valeur des écarts part sur une 7e page, comme dans l'état DBS.
    ['exemple2', 240, 7],
    ['exemple1', 646, 17],
  ])('%s : %i articles → %i page(s)', (nom, articles, nbPages) => {
    expect(listes[nom]?.nbArticles).toBe(articles);
    expect(listes[nom]?.nbPages).toBe(nbPages);
    expect(pagesDe(nom)).toHaveLength(nbPages);
  });

  it.each([
    [1, 1],
    [40, 1],
    [41, 2],
    [80, 2],
    [81, 3],
  ])('%i lignes → %i page(s), sans page blanche', async (nbLignes, nbPages) => {
    const lignes = Array.from({ length: nbLignes }, (_, i) => ligne(i + 1));
    const pages = await chargerDonnees(await generer(lignes));
    expect(pages).toHaveLength(nbPages);
    const derniere = pages.at(-1);
    if (derniere === undefined) throw new Error('aucune page');
    expect(nbRangeesRemplies(derniere)).toBe(nbLignes - (nbPages - 1) * TABLEAU.lignes.nombre);
  });

  it('paginer : au moins une page, découpe par 40', () => {
    expect(paginer([])).toEqual([[]]);
    expect(paginer(Array.from({ length: 41 }, (_, i) => i)).map((p) => p.length)).toEqual([40, 1]);
  });

  it('paginer avec rangée total : page vide ajoutée seulement si la dernière page est pleine', () => {
    const n = (nb: number) => Array.from({ length: nb }, (_, i) => i);
    const tailles = (nb: number) => paginer(n(nb), { rangeeTotal: true }).map((p) => p.length);
    expect(tailles(39)).toEqual([39]);
    expect(tailles(40)).toEqual([40, 0]);
    expect(tailles(41)).toEqual([40, 1]);
    expect(tailles(79)).toEqual([40, 39]);
    expect(tailles(80)).toEqual([40, 40, 0]);
    expect(paginer([], { rangeeTotal: true })).toEqual([[]]);
  });
});

describe('génération — Valeur des écarts', () => {
  it.each([
    ['exemple3', '42,32', 38],
    ['exemple2', '-4 128,53', 0],
    ['exemple1', '-37 087,00', 6],
  ])(
    '%s : « Valeur des écarts %s » sous la dernière ligne de la dernière page uniquement',
    (nom, montant, lignesDernierePage) => {
      const pages = pagesDe(nom);
      const derniere = pages.at(-1);
      if (derniere === undefined) throw new Error('page');
      pages.slice(0, -1).forEach((page) => expect(libellesValeurEcarts(page)).toEqual([]));
      expect(nbRangeesRemplies(derniere)).toBe(lignesDernierePage);
      const [libelle] = libellesValeurEcarts(derniere);
      expect(libelle?.y).toBeCloseTo(yTexteLigne(lignesDernierePage), 0);
      expect(montantValeurEcarts(derniere, lignesDernierePage)).toBe(montant);
    },
  );

  it('exemple 2 : la 7e page ne porte que l’en-tête, les intitulés et la Valeur des écarts', () => {
    const derniere = pagesDe('exemple2').at(-1);
    if (derniere === undefined) throw new Error('page');
    const t = textes(derniere);
    expect(t).toContain('Page n° 7');
    expect(t).toContain('LISTE DE COMPTAGE');
    expect(t).toContain('PMP');
    expect(t).not.toContain('Qté compt');
    expect(montantValeurEcarts(derniere, 0)).toBe('-4 128,53');
  });

  it('montant en gras, aligné à droite comme les PMP ; cadre Casier → bord droit', async () => {
    const pages = await chargerDonnees(await generer([ligne(1)], -3708700));
    const page = pages[0];
    if (page === undefined) throw new Error('page');
    const montant = page.elements.find((e) => e.texte === '-37 087,00');
    if (montant === undefined) throw new Error('montant absent');
    expect(montant.x + montant.largeur).toBeCloseTo(VALEUR_ECARTS.xMontant, 0);
    // Gras : largeur relue = largeur Arimo Bold à la taille du gabarit.
    const document = await PDFDocument.create();
    document.registerFontkit(fontkit);
    const gras = await document.embedFont(polices.bold);
    expect(montant.hauteur).toBeCloseTo(VALEUR_ECARTS.taille, 0);
    expect(montant.largeur).toBeCloseTo(
      gras.widthOfTextAtSize('-37 087,00', VALEUR_ECARTS.taille),
      0,
    );
    const [libelle] = libellesValeurEcarts(page);
    expect(libelle?.largeur).toBeCloseTo(
      gras.widthOfTextAtSize(VALEUR_ECARTS.libelle, VALEUR_ECARTS.taille),
      0,
    );
    // Cadre unique de la colonne Casier au bord droit (2 traits verticaux, sans séparateur).
    const basRangee = PAGE.hauteur - yBasLigne(1);
    const cadreTotal = page.traits.filter((t) => Math.abs(t.yBas - basRangee) < TOLERANCE_Y);
    expect(cadreTotal.map((t) => Math.round(t.x)).sort((x, y) => x - y)).toEqual([
      Math.round(VALEUR_ECARTS.xGauche + TABLEAU.retraitTrait),
      Math.round(VALEUR_ECARTS.xDroite - TABLEAU.retraitTrait),
    ]);
  });

  it.each([
    [39, 1, 39],
    [40, 2, 0],
    [79, 2, 39],
    [80, 3, 0],
  ])(
    '%i lignes → %i page(s), Valeur des écarts en rangée %i de la dernière page',
    async (nbLignes, nbPages, indexTotal) => {
      const lignes = Array.from({ length: nbLignes }, (_, i) => ligne(i + 1));
      const pages = await chargerDonnees(await generer(lignes, 4232));
      expect(pages).toHaveLength(nbPages);
      const derniere = pages.at(-1);
      if (derniere === undefined) throw new Error('page');
      expect(nbRangeesRemplies(derniere)).toBe(indexTotal);
      expect(montantValeurEcarts(derniere, indexTotal)).toBe('42,32');
      pages.slice(0, -1).forEach((page) => expect(libellesValeurEcarts(page)).toEqual([]));
    },
  );

  it('valeur null : aucune rangée, aucune page supplémentaire', async () => {
    const lignes = Array.from({ length: 40 }, (_, i) => ligne(i + 1));
    const pages = await chargerDonnees(await generer(lignes, null));
    expect(pages).toHaveLength(1);
    expect(libellesValeurEcarts(pages[0] as PageTexte)).toEqual([]);
  });

  it('construireListeComptage : valeur null → pas de rangée, nbPages sans page supplémentaire', async () => {
    const lecture = lectures.exemple2;
    if (lecture === undefined) throw new Error('exemple2');
    const liste = await construireListeComptage(
      { ...lecture, valeurEcartsCentimes: null },
      { dateGeneration: DATE_GENERATION, polices },
    );
    expect(liste.nbPages).toBe(6);
    const pages = await chargerDonnees(liste.octets);
    expect(pages).toHaveLength(6);
    pages.forEach((page) => expect(libellesValeurEcarts(page)).toEqual([]));
  });

  it('refuse 40 lignes + la rangée total sur une même page', async () => {
    const document = await PDFDocument.create();
    document.registerFontkit(fontkit);
    const police = preparerPolice(await document.embedFont(polices.regular, { subset: true }));
    const page = document.addPage([PAGE.largeur, PAGE.hauteur]);
    expect(() =>
      dessinerPage(
        page,
        {
          numeroPage: 1,
          entete: ENTETE_TEST,
          dateGeneration: 'Le 26/11/2026 à 14:30',
          lignes: Array.from({ length: 40 }, (_, i) => ligne(i)),
          valeurEcartsCentimes: 100,
        },
        { normale: police, grasse: police },
      ),
    ).toThrow(RangeError);
  });
});

describe('génération — en-tête, cadres et pied de page', () => {
  it('chaque page porte l’en-tête, les filtres, le cadre Comptage et le pied (exemple 2)', () => {
    const lecture = lectures.exemple2;
    if (lecture === undefined) throw new Error('exemple2');
    pagesDe('exemple2').forEach((page, i) => {
      const t = textes(page);
      expect(t).toContain('Dealer Business DBS 1');
      expect(t).toContain('Le 26/11/2026 à 14:30');
      expect(t).toContain('LISTE DE COMPTAGE');
      expect(t).toContain(lecture.entete.dateInventaire);
      expect(t).toContain(`Page n° ${i + 1}`);
      for (const filtre of FILTRES.lignes) expect(t).toContain(filtre.texte);
      for (const libelle of CADRE_COMPTAGE_SIGNATURE.textes) expect(t).toContain(libelle.texte);
      expect(t).toContain(lecture.entete.piedGauche);
      expect(t).toContain(lecture.entete.piedDroit);
    });
  });

  it('« Comptage n° » sans numéro (RG-11)', () => {
    const page = pagesDe('exemple3')[0];
    if (page === undefined) throw new Error('page');
    const listing = page.elements.filter((e) => e.texte.startsWith('Comptage n°'));
    expect(listing.map((e) => e.texte.trim())).toEqual(['Comptage n°']);
    const yListing = listing[0]?.y ?? 0;
    // Rien d'autre sur la ligne, à gauche de « Page n° ».
    const memeLigne = page.elements.filter((e) => Math.abs(e.y - yListing) < TOLERANCE_Y);
    expect(memeLigne.map((e) => e.texte.trim()).sort()).toEqual(['Comptage n°', 'Page n° 1']);
  });

  it('date de génération : « Le jj/mm/aaaa à hh:mm », heure locale', () => {
    expect(formaterDateGeneration(new Date(2026, 0, 5, 7, 3))).toBe('Le 05/01/2026 à 07:03');
  });
});

describe('génération — tableau', () => {
  it('intitulés : Fournis. | Constr. | Référence | Désignation | Casier | Comptag | PMP, sans Qté compt', () => {
    for (const page of pagesDe('exemple1')) {
      const yIntitules = PAGE.hauteur - TABLEAU.enTete.yTexte;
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
        'PMP',
      ]);
      expect(textes(page)).not.toContain('Qté compt');
      expect(textes(page)).not.toContain('PA');
      expect(textes(page)).not.toContain('Qté théo.');
    }
  });

  it('Comptag est vide sur toutes les rangées (RG-07, comptée au stylo)', () => {
    for (const nom of ['exemple1', 'exemple2', 'exemple3']) {
      for (const page of pagesDe(nom)) {
        const yIntitules = PAGE.hauteur - TABLEAU.enTete.yTexte;
        const contenu = page.elements.filter(
          (e) =>
            Math.abs(e.y - yIntitules) >= TOLERANCE_Y &&
            e.y > yIntitules &&
            e.y < PAGE.hauteur - yBasLigne(TABLEAU.lignes.nombre - 1) &&
            e.texte.trim() !== VALEUR_ECARTS.libelle &&
            dansColonne(e, 'comptage'),
        );
        expect(contenu).toEqual([]);
      }
    }
  });

  it('grille de la liste triée (décision du 30/11/2026) : Désignation 68 mm, Casier décalé, PMP', () => {
    const enMm = (points: number) => Math.round((points * 25.4) / 72);
    expect(JEU_ECARTS.bornes).toBe(JEU_TRI.bornes);
    expect(JEU_ECARTS.bornes.map(enMm)).toEqual([10, 26, 42, 75, 143, 169, 184, 200]);
    expect(JEU_ECARTS.colonnes.map((c) => c.cle)).toEqual([
      'fournisseur',
      'constructeur',
      'reference',
      'designation',
      'casier',
      'comptage',
      'pmp',
    ]);
    const largeurMm = (cle: CleColonne) =>
      enMm(JEU_ECARTS.colonnes.find((c) => c.cle === cle)?.largeur ?? 0);
    expect(largeurMm('designation')).toBe(68);
    expect(largeurMm('casier')).toBe(26);
    expect(largeurMm('comptage')).toBe(15);
    expect(largeurMm('pmp')).toBe(16);
    // Mêmes colonnes que la liste triée, la dernière (PA) devenant le PMP de l'état d'écarts.
    JEU_ECARTS.colonnes.forEach((c, i) => {
      const tri = JEU_TRI.colonnes[i];
      expect({ ...c, cle: tri?.cle, intitule: tri?.intitule }).toEqual(tri);
    });
    expect(JEU_ECARTS.colonnes.at(-1)?.intitule).toBe('PMP');
    // « Valeur des écarts » suit Casier : de son bord gauche (143 mm) au bord droit.
    expect(enMm(VALEUR_ECARTS.xGauche)).toBe(143);
    expect(VALEUR_ECARTS.xMontant).toBe(JEU_ECARTS.colonnes.at(-1)?.xTexte);
  });

  it('Qté compt absente (exemple 3) : rien d’imprimé entre Casier et PMP, Désignation élargie', () => {
    const page = pagesDe('exemple3')[0];
    if (page === undefined) throw new Error('page');
    const lecture = lectures.exemple3;
    if (lecture === undefined) throw new Error('exemple3');
    const triees = trierLignes(lecture.lignes.map(versLigneComptage));
    triees.forEach((l) => expect(l).not.toHaveProperty('qteComptCentiemes'));
    const index = triees.findIndex((l) => l.reference === '330058');
    // 330058 : Qté compt 3,00 dans l'état d'écarts, plus imprimée ; PMP 10,60 seul montant.
    expect(cellule(page, index, 'designation')).toBe('LYRE HAUTE PRESSION 70 CM');
    expect(cellule(page, index, 'casier')).toBe('A02B00');
    expect(cellule(page, index, 'comptage')).toBe('');
    expect(cellule(page, index, 'pmp')).toBe('10,60');
    const y = yTexteLigne(index);
    const montants = page.elements
      .filter((e) => Math.abs(e.y - y) < TOLERANCE_Y && /,\d{2}$/.test(e.texte))
      .map((e) => e.texte.trim());
    expect(montants).toEqual(['10,60']);
    expect(montants).not.toContain('3,00');
  });

  it('exemple 3 : 5 articles sans casier en tête, puis A02A00…, dernier A0007713 (RG-09)', () => {
    const page = pagesDe('exemple3')[0];
    if (page === undefined) throw new Error('page');
    const casiers = Array.from({ length: 38 }, (_, i) => cellule(page, i, 'casier'));
    const references = Array.from({ length: 38 }, (_, i) => cellule(page, i, 'reference'));
    expect(casiers.slice(0, 5)).toEqual(['', '', '', '', '']);
    expect(casiers[5]).toBe('A02A00');
    expect(references.at(-1)).toBe('A0007713');
    expect(nbRangeesRemplies(page)).toBe(38);

    const lecture = lectures.exemple3;
    if (lecture === undefined) throw new Error('exemple3');
    const attendues = trierLignes(lecture.lignes.map(versLigneComptage)).map((l) => l.reference);
    expect(references).toEqual(attendues);
  });

  it('PMP aligné à droite, format français, « 0,00 » affiché', async () => {
    const pages = await chargerDonnees(
      await generer([
        ligne(1, { pmpCentimes: 137480 }),
        ligne(2, { pmpCentimes: 0 }),
        ligne(3, { pmpCentimes: 123456789 }),
        ligne(4, { pmpCentimes: 5 }),
      ]),
    );
    const page = pages[0];
    if (page === undefined) throw new Error('page');
    expect([0, 1, 2, 3].map((i) => cellule(page, i, 'pmp'))).toEqual([
      '1 374,80',
      '0,00',
      '1 234 567,89',
      '0,05',
    ]);
    const pmp = JEU_ECARTS.colonnes.find((c) => c.cle === 'pmp');
    const finsDeTexte = page.elements
      .filter((e) => dansColonne(e, 'pmp') && /^[\d ]+,\d{2}$/.test(e.texte))
      .map((e) => e.x + e.largeur);
    expect(finsDeTexte).toHaveLength(4);
    for (const fin of finsDeTexte) expect(fin).toBeCloseTo(pmp?.xTexte ?? 0, 0);
  });

  it('troncature DBS à la largeur de colonne (« EUROACCESSOI » → « EUROACCE »)', () => {
    const t = pagesDe('exemple3').flatMap(textes);
    expect(t).toContain('EUROACCE');
    expect(t).not.toContain('EUROACCESSOI');
    expect(t).toContain('CMCDISTRI');
    expect(t).not.toContain('CMCDISTRIBUTI');
  });

  it('dernière page : seules les rangées utilisées (+ Valeur des écarts) sont quadrillées', () => {
    const derniere = pagesDe('exemple1').at(-1);
    if (derniere === undefined) throw new Error('page');
    const utilisees = 646 - 16 * TABLEAU.lignes.nombre;
    expect(nbRangeesRemplies(derniere)).toBe(utilisees);
    // Les traits du tableau s'arrêtent sous la rangée « Valeur des écarts » (index = utilisees).
    const basTraits = Math.max(
      ...derniere.traits.filter((t) => t.yBas < PAGE.hauteur - 100).map((t) => t.yBas),
    );
    expect(basTraits).toBeCloseTo(PAGE.hauteur - yBasLigne(utilisees), 0);
  });

  it('refuse plus de 40 lignes sur une page', async () => {
    const document = await PDFDocument.create();
    document.registerFontkit(fontkit);
    const police = preparerPolice(await document.embedFont(polices.regular, { subset: true }));
    const page = document.addPage([PAGE.largeur, PAGE.hauteur]);
    expect(() =>
      dessinerPage(
        page,
        {
          numeroPage: 1,
          entete: ENTETE_TEST,
          dateGeneration: 'Le 26/11/2026 à 14:30',
          lignes: Array.from({ length: 41 }, (_, i) => ligne(i)),
        },
        { normale: police, grasse: police },
      ),
    ).toThrow(RangeError);
  });
});

describe('génération — caractères', () => {
  it('ß, Ø, °, ², É, Ã˜, guillemets sont rendus tels quels', async () => {
    const designation = 'ÉCROU Ø40 90° m² ß «A» "B" Ã˜';
    const pages = await chargerDonnees(await generer([ligne(1, { designation })]));
    const page = pages[0];
    if (page === undefined) throw new Error('page');
    expect(cellule(page, 0, 'designation')).toBe(designation);
  });

  it('un glyphe absent d’Arimo est remplacé par « ? » sans planter', async () => {
    const pages = await chargerDonnees(
      await generer([ligne(1, { designation: 'VIS 漢字 M6', fournisseur: '🔧OUTIL' })]),
    );
    const page = pages[0];
    if (page === undefined) throw new Error('page');
    expect(cellule(page, 0, 'designation')).toBe('VIS ?? M6');
    expect(cellule(page, 0, 'fournisseur')).toBe('?OUTIL');
  });

  it('assainirTexte : par point de code, blancs de contrôle aplatis', async () => {
    const document = await PDFDocument.create();
    document.registerFontkit(fontkit);
    const police = preparerPolice(await document.embedFont(polices.regular, { subset: true }));
    expect(assainirTexte('A\tB\nC', police)).toBe('A B C');
    expect(assainirTexte('𝔸Ø', police)).toBe(`${CARACTERE_REMPLACEMENT}Ø`);
  });
});

describe('génération — fichier', () => {
  it.each([
    ['exemple3', 'liste_de_comptage_CAMPING_CAR_DE_L_ODON.pdf'],
    ['exemple2', 'liste_de_comptage_SECLIN.pdf'],
    ['exemple1', 'liste_de_comptage_AMIENS_DURY.pdf'],
  ])('%s : nom de fichier %s', (nom, attendu) => {
    expect(listes[nom]?.nomFichier).toBe(attendu);
  });

  it('nomFichierSortie : entête de test', () => {
    expect(nomFichierSortie(ENTETE_TEST)).toBe('liste_de_comptage_SITE.pdf');
  });

  it.each([
    ['exemple3', 'liste_de_comptage_CAMPING_CAR_DE_L_ODON'],
    ['exemple2', 'liste_de_comptage_SECLIN'],
    ['exemple1', 'liste_de_comptage_AMIENS_DURY'],
  ])('%s : métadonnée Title = %s, affichée dans la barre de titre', async (nom, titre) => {
    const document = await PDFDocument.load(listes[nom]?.octets ?? new Uint8Array(), {
      updateMetadata: false,
    });
    expect(document.getTitle()).toBe(titre);
    expect(document.catalog.getOrCreateViewerPreferences().getDisplayDocTitle()).toBe(true);
  });

  it('métadonnées neutres, polices intégrées en sous-ensemble (PDF léger)', async () => {
    const octets = listes.exemple3?.octets;
    if (octets === undefined) throw new Error('exemple3');
    const document = await PDFDocument.load(octets, { updateMetadata: false });
    // Le titre ne contient que le site : jamais le nom de l'utilisateur du pied de page.
    expect(document.getTitle()).not.toMatch(/ROUSSELET/i);
    expect(document.getProducer()).toBe('Liste de comptage');
    expect(document.getAuthor()).toBeUndefined();
    expect(document.getSubject()).toBeUndefined();
    expect(document.getKeywords()).toBeUndefined();
    // Les deux TTF complets pèsent ~ 940 Ko : un sous-ensemble est indispensable.
    expect(octets.length).toBeLessThan(60 * 1024);
    expect((listes.exemple1?.octets.length ?? Infinity) / 17).toBeLessThan(20 * 1024);
  });

  it('PDF A4 portrait', async () => {
    const document = await PDFDocument.load(listes.exemple2?.octets ?? new Uint8Array());
    for (const page of document.getPages()) {
      expect(page.getWidth()).toBeCloseTo(PAGE.largeur, 1);
      expect(page.getHeight()).toBeCloseTo(PAGE.hauteur, 1);
    }
    expect(ENTETE.titre.texte).toBe('LISTE DE COMPTAGE');
  });
});

describe('construireListeComptage — garde-fous (RG-15, RG-16)', () => {
  function lectureValide(): ResultatLecture {
    const lecture = lectures.exemple3;
    if (lecture === undefined) throw new Error('exemple3');
    return lecture;
  }

  it('refuse de générer si une anomalie est bloquante', async () => {
    const lecture: ResultatLecture = {
      ...lectureValide(),
      anomalies: [
        { page: 1, texteBrut: 'xx', raison: 'illisible', bloquante: true, portee: 'ligne' },
      ],
    };
    await expect(
      construireListeComptage(lecture, { dateGeneration: DATE_GENERATION, polices }),
    ).rejects.toMatchObject({ name: 'ErreurLecture', code: 'lignesIllisibles' });
  });

  it('refuse de générer sans article', async () => {
    const valide = lectureValide();
    const lecture: ResultatLecture = {
      ...valide,
      lignes: [],
      anomalies: [],
      diagnostic: { ...valide.diagnostic, nbDatesTrouvees: 0 },
    };
    const promesse = construireListeComptage(lecture, { dateGeneration: DATE_GENERATION, polices });
    await expect(promesse).rejects.toBeInstanceOf(ErreurLecture);
    await expect(promesse).rejects.toMatchObject({ code: 'aucunArticle' });
  });
});
