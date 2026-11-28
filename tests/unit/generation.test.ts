import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { versLigneComptage } from '@/lib/domain/mapping';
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
  COLONNES,
  ENTETE,
  FILTRES,
  CADRE_COMPTAGE_SIGNATURE,
  PAGE,
  TABLEAU,
  yBasLigne,
  type CleColonne,
} from '@/lib/generation/gabarit';
import {
  construireListeComptage,
  formaterDateGeneration,
  genererListeComptage,
  nomFichierSortie,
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

function generer(lignes: readonly LigneComptage[]): Promise<Uint8Array> {
  return genererListeComptage({
    entete: ENTETE_TEST,
    lignes,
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
  const colonne = COLONNES.find((c) => c.cle === cle);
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

/** Nombre de rangées articles portant du texte sur la page. */
function nbRangeesRemplies(page: PageTexte): number {
  let n = 0;
  while (n < TABLEAU.lignes.nombre && cellule(page, n, 'pmp') !== '') n++;
  return n;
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
    ['exemple2', 240, 6],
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

  it('« Listing n° » sans numéro (RG-11)', () => {
    const page = pagesDe('exemple3')[0];
    if (page === undefined) throw new Error('page');
    const listing = page.elements.filter((e) => e.texte.startsWith('Listing'));
    expect(listing.map((e) => e.texte.trim())).toEqual(['Listing n°']);
    const yListing = listing[0]?.y ?? 0;
    // Rien d'autre sur la ligne, à gauche de « Page n° ».
    const memeLigne = page.elements.filter((e) => Math.abs(e.y - yListing) < TOLERANCE_Y);
    expect(memeLigne.map((e) => e.texte.trim()).sort()).toEqual(['Listing n°', 'Page n° 1']);
  });

  it('date de génération : « Le jj/mm/aaaa à hh:mm », heure locale', () => {
    expect(formaterDateGeneration(new Date(2026, 0, 5, 7, 3))).toBe('Le 05/01/2026 à 07:03');
  });
});

describe('génération — tableau', () => {
  it('intitulés : Fournis. | Constr. | Référence | Désignation | Casier | Qté théo. | Comptag | PMP', () => {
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
        'Qté théo.',
        'Comptag',
        'PMP',
      ]);
      expect(textes(page)).not.toContain('PA');
    }
  });

  it('Qté théo. et Comptag sont vides sur toutes les rangées (RG-07)', () => {
    for (const nom of ['exemple1', 'exemple2', 'exemple3']) {
      for (const page of pagesDe(nom)) {
        const yIntitules = PAGE.hauteur - TABLEAU.enTete.yTexte;
        const contenu = page.elements.filter(
          (e) =>
            Math.abs(e.y - yIntitules) >= TOLERANCE_Y &&
            e.y > yIntitules &&
            e.y < PAGE.hauteur - yBasLigne(TABLEAU.lignes.nombre - 1) &&
            (dansColonne(e, 'qteTheo') || dansColonne(e, 'comptage')),
        );
        expect(contenu).toEqual([]);
      }
    }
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
    const pmp = COLONNES.find((c) => c.cle === 'pmp');
    const finsDeTexte = page.elements
      .filter((e) => /^[\d ]+,\d{2}$/.test(e.texte))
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

  it('dernière page : seules les rangées utilisées sont quadrillées', () => {
    const derniere = pagesDe('exemple1').at(-1);
    if (derniere === undefined) throw new Error('page');
    const utilisees = 646 - 16 * TABLEAU.lignes.nombre;
    expect(nbRangeesRemplies(derniere)).toBe(utilisees);
    const basTraits = Math.max(...derniere.traits.map((t) => t.yBas));
    expect(basTraits).toBeCloseTo(PAGE.hauteur - yBasLigne(utilisees - 1), 0);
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
  it('nomFichierSortie : « Liste de comptage - Inventaire du AAAA-MM-JJ HHMM.pdf »', () => {
    expect(nomFichierSortie(ENTETE_TEST)).toBe(
      'Liste de comptage - Inventaire du 2026-09-14 0732.pdf',
    );
    expect(listes.exemple1?.nomFichier).toBe(
      'Liste de comptage - Inventaire du 2025-12-19 0743.pdf',
    );
    expect(nomFichierSortie({ ...ENTETE_TEST, dateInventaire: 'illisible' })).toBe(
      'Liste de comptage.pdf',
    );
  });

  it('métadonnées neutres, polices intégrées en sous-ensemble (PDF léger)', async () => {
    const octets = listes.exemple3?.octets;
    if (octets === undefined) throw new Error('exemple3');
    const document = await PDFDocument.load(octets, { updateMetadata: false });
    expect(document.getTitle()).toBe('Liste de comptage');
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
