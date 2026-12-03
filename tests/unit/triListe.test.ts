import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyserListe, preparerListeTriee, traiterListeComptage } from '@/lib/app/traiterListe';
import {
  formaterRecapitulatif,
  traiterFichiers,
  type FichierDepose,
} from '@/lib/app/traiterFichier';
import { nomFichierListeTriee, titreListeTriee } from '@/lib/domain/site';
import type { LigneListe, ResultatLectureListe } from '@/lib/domain/types';
import { ErreurLecture } from '@/lib/erreurs';
import { repererEntete, type NomColonne, type ProfilTableau } from '@/lib/extraction/colonnes';
import type { PageTexte } from '@/lib/extraction/elementsTexte';
import { regrouperLignes, regrouperParBande, TOLERANCE_BANDE } from '@/lib/extraction/lignes';
import { lireListeComptage, PROFIL_LISTE } from '@/lib/extraction/lireListeComptage';
import type { ChargeurPdfjs, ModulePdfjs } from '@/lib/extraction/pdfjs';
import { chargeurNode } from '@/lib/extraction/pdfjsNode';
import { dessinerPageListe, preparerPolice } from '@/lib/generation/dessinerPage';
import { BORNES_COLONNES, COLONNES, JEU_MODELE_DBS, JEU_TRI, PAGE } from '@/lib/generation/gabarit';
import {
  construireListeTriee,
  filtresListeTriee,
  genererListeTriee,
} from '@/lib/generation/genererListeTriee';
import { MESSAGES } from '@/lib/messages';
import { fabriquerPetiteListeMelangee, lirePolices } from './outils/fabriqueListe';
import { chargerDonnees, chargerFixture, lireFixture } from './outils/fixtures';

const racine = fileURLToPath(new URL('../../', import.meta.url));
const polices = lirePolices();
/** 28/11/2026 14:30, heure locale. */
const DATE_GENERATION = new Date(2026, 10, 28, 14, 30);
const MM = 72 / 25.4;
const PIED_MODELE = "JACQUELINE SAS - 13 - CAMPING CAR DE L'ODON - SACROUD SONYA";

let modele: ResultatLectureListe;
let petite: ResultatLectureListe;

beforeAll(async () => {
  modele = lireListeComptage(await chargerFixture('modele.pdf'));
  petite = lireListeComptage(await chargerFixture('liste_melangee_2p.pdf'));
}, 30_000);

function fichier(nom: string, contenu: Uint8Array): FichierDepose {
  return { name: nom, size: contenu.length, arrayBuffer: async () => contenu.slice().buffer };
}

/** Profil de relecture de la SORTIE : celui de la liste DBS, sans « Qté théo. » (D2-04). */
const PROFIL_SORTIE: ProfilTableau = {
  ...PROFIL_LISTE,
  obligatoires: PROFIL_LISTE.obligatoires.filter((nom) => nom !== 'qteTheo'),
};
const CHAMPS_SORTIE = [
  'fournisseur',
  'constructeur',
  'reference',
  'designation',
  'casier',
  'comptage',
  'pa',
] as const;
const valeursSortie = (l: LigneListe) => CHAMPS_SORTIE.map((c) => l[c]);

/** Relit les cellules du tableau d'une page de la liste triée (par ses propres intitulés). */
function relireTableau(page: PageTexte) {
  const entete = repererEntete(page, PROFIL_SORTIE);
  if (entete === null) throw new Error(`page ${page.numero} : intitulés introuvables`);
  const corps = page.elements.filter(
    // Le pied (809 pt) est sous la dernière rangée (784 pt) : 95 % de la page (800 pt) les sépare.
    (e) => e.y > entete.y + TOLERANCE_BANDE && e.y < page.hauteur * 0.95,
  );
  return {
    intitules: entete.colonnes.map((c) => c.nom),
    colonnes: entete.colonnes,
    lignes: regrouperLignes(corps, entete.colonnes).map((brute) =>
      CHAMPS_SORTIE.map((nom: NomColonne) => brute.cellules[nom] ?? ''),
    ),
  };
}

const texteDePage = (page: PageTexte) =>
  regrouperParBande(page.elements).map((b) => b.elements.map((e) => e.texte).join(' '));

describe('gabarit de la liste triée (D2-04)', () => {
  const bornesMm = (bornes: readonly number[]) => bornes.map((x) => Math.round(x / MM));

  it('7 colonnes : Fournis. · Constr. · Référence · Désignation · Casier · Comptag · PA', () => {
    expect(JEU_TRI.colonnes.map((c) => c.intitule)).toEqual([
      'Fournis.',
      'Constr.',
      'Référence',
      'Désignation',
      'Casier',
      'Comptag',
      'PA',
    ]);
    expect(JEU_TRI.bornes).toHaveLength(8);
    expect(bornesMm(JEU_TRI.bornes)).toEqual([10, 26, 42, 75, 143, 169, 184, 200]);
    JEU_TRI.colonnes.forEach((c, i) => {
      expect(c.xGauche).toBe(JEU_TRI.bornes[i]);
      expect(c.xDroite).toBe(JEU_TRI.bornes[i + 1]);
    });
  });

  it('Désignation prend les 15 mm de Qté théo. ; les autres colonnes gardent leur largeur', () => {
    const d1 = new Map(COLONNES.map((c) => [c.cle, c]));
    const tri = new Map(JEU_TRI.colonnes.map((c) => [c.cle, c]));
    const largeurMm = (c: { largeur: number } | undefined) => Math.round((c?.largeur ?? 0) / MM);
    expect(largeurMm(tri.get('designation'))).toBe(largeurMm(d1.get('designation')) + 15);
    expect(largeurMm(tri.get('casier'))).toBe(largeurMm(d1.get('casier')));
    for (const cle of ['fournisseur', 'constructeur', 'reference', 'comptage'] as const) {
      expect(tri.get(cle)).toEqual(d1.get(cle));
    }
    // PA = bornes et fin de texte du PMP de la grille DBS (dernière colonne du modèle).
    expect(tri.get('pa')).toMatchObject({
      xGauche: d1.get('pmp')?.xGauche,
      xDroite: d1.get('pmp')?.xDroite,
      xTexte: d1.get('pmp')?.xTexte,
      alignement: 'droite',
    });
    // Texte Casier : même retrait que dans le modèle ; largeur utile de Désignation + 15 mm.
    expect((tri.get('casier')?.xTexte ?? 0) - (tri.get('casier')?.xGauche ?? 0)).toBeCloseTo(
      (d1.get('casier')?.xTexte ?? 0) - (d1.get('casier')?.xGauche ?? 0),
      1,
    );
    expect(tri.get('designation')?.largeurUtile).toBeCloseTo(
      (d1.get('designation')?.largeurUtile ?? 0) + 15 * MM,
      1,
    );
  });

  it('JEU_MODELE_DBS reproduit le modèle : 8 colonnes, Qté théo. et PA, grille DBS à 8 colonnes', () => {
    expect(JEU_MODELE_DBS.bornes).toBe(BORNES_COLONNES);
    expect(JEU_MODELE_DBS.colonnes.map((c) => c.intitule)).toEqual([
      'Fournis.',
      'Constr.',
      'Référence',
      'Désignation',
      'Casier',
      'Qté théo.',
      'Comptag',
      'PA',
    ]);
  });

  it('plus de 7 lignes de filtres : refus (le cadre n’en contient que 7)', async () => {
    const document = await PDFDocument.create();
    const police = preparerPolice(await document.embedFont('Helvetica'));
    const page = document.addPage([PAGE.largeur, PAGE.hauteur]);
    expect(() =>
      dessinerPageListe(
        page,
        {
          numeroPage: 1,
          entete: modele.entete,
          dateGeneration: 'Le 28/11/2026 à 14:30',
          filtres: [...modele.entete.filtres, 'en trop'],
          lignes: [],
        },
        { normale: police, grasse: police },
      ),
    ).toThrow(RangeError);
  });
});

describe('nom de fichier et filtres (D2-06, D2-09)', () => {
  it.each([
    [PIED_MODELE, 'liste_de_comptage_triee_CAMPING_CAR_DE_L_ODON'],
    ['JACQUELINE SAS - 09 - AMIENS - DURY - X', 'liste_de_comptage_triee_AMIENS_DURY'],
    ['', 'liste_de_comptage_triee'],
  ])('« %s » → %s', (piedGauche, titre) => {
    expect(titreListeTriee({ piedGauche })).toBe(titre);
    expect(nomFichierListeTriee({ piedGauche })).toBe(`${titre}.pdf`);
  });

  it('filtres repris de l’entrée, sauf la 1re ligne', () => {
    expect(filtresListeTriee(['Tri par référence', 'Tous les casiers'])).toEqual([
      'Tri par casier et référence',
      'Tous les casiers',
    ]);
    expect(filtresListeTriee([])).toEqual(['Tri par casier et référence']);
  });
});

describe('génération de la liste triée', () => {
  it('petite liste mélangée → 6 pages (une par zone : 5 + 1 + 23 + 2 + 6 + 23 lignes), triées, valeurs identiques, sans Qté théo.', async () => {
    const liste = await construireListeTriee(petite, {
      dateGeneration: DATE_GENERATION,
      polices,
    });
    expect(liste.nomFichier).toBe('liste_de_comptage_triee_CAMPING_CAR_DE_L_ODON.pdf');
    expect(liste).toMatchObject({ nbArticles: 60, nbPages: 6 });

    const document = await PDFDocument.load(liste.octets, { updateMetadata: false });
    expect(document.getTitle()).toBe('liste_de_comptage_triee_CAMPING_CAR_DE_L_ODON');
    expect(document.getAuthor()).toBeUndefined();

    const pages = await chargerDonnees(liste.octets);
    expect(pages).toHaveLength(6);
    const tableaux = pages.map(relireTableau);
    for (const tableau of tableaux) {
      expect(tableau.intitules).toEqual([
        'fournisseur',
        'constructeur',
        'reference',
        'designation',
        'casier',
        'comptage',
        'pa',
      ]);
    }
    // Sans casier · 0 · A · B · V · Z.
    expect(tableaux.map((t) => t.lignes.length)).toEqual([5, 1, 23, 2, 6, 23]);
    // Bornes relues dans le PDF (traits) : Désignation 75 → 143 mm, Casier 143 → 169 mm.
    const designation = tableaux[0]?.colonnes.find((c) => c.nom === 'designation');
    expect(Math.round((designation?.xFin ?? 0) / MM)).toBe(143);

    // Ordre du modèle (casier + référence), et à égalité l'ordre d'apparition dans l'entrée
    // mélangée (D2-05) : pour Z11 / A0000419, la ligne EURO ACC précède ici la ligne CMC DISTR.
    const imprimees = tableaux.flatMap((t) => t.lignes);
    const ordreModele = modele.lignes.filter((l) =>
      petite.lignes.some((p) => p.texteBrut === l.texteBrut),
    );
    expect(imprimees.map((l) => `${l[4]}|${l[2]}`)).toEqual(
      ordreModele.map((l) => `${l.casier}|${l.reference}`),
    );
    const egalite = petite.lignes.filter((l) => l.casier === 'Z11' && l.reference === 'A0000419');
    expect(imprimees.filter((l) => l[2] === 'A0000419')).toEqual(egalite.map(valeursSortie));
    expect(imprimees.map((l) => l.join('|')).sort()).toEqual(
      ordreModele.map((l) => valeursSortie(l).join('|')).sort(),
    );

    const zones = ['Sans casier', 'Zone 0', 'Zone A', 'Zone B', 'Zone V', 'Zone Z'];
    pages.forEach((page, i) => {
      const textes = texteDePage(page);
      expect(textes.join('\n')).not.toContain('Qté théo.');
      expect(textes).toContain('Tri par casier et référence Comptage');
      expect(textes).toContain(PIED_MODELE);
      // Zone de la feuille entre « Comptage n° 1 » et « Page n° », numérotation continue.
      expect(textes).toContain(`Comptage n° 1 ${zones[i]} Page n° ${i + 1}`);
      expect(textes[0]).toBe('Dealer Business DBS 1 Le 28/11/2026 à 14:30');
      expect(textes).toContain('Inventaire du 20/11/2026 à 17:14');
    });
  });

  it('liste complète mélangée (28 pages) → 34 pages (une zone par feuille), 1 094 lignes dans l’ordre du modèle', async () => {
    const melangee = lireListeComptage(await chargerFixture('liste_melangee.pdf'));
    const liste = await construireListeTriee(melangee, {
      dateGeneration: DATE_GENERATION,
      polices,
    });
    expect(liste).toMatchObject({ nbArticles: 1094, nbPages: 34 });
    const pages = await chargerDonnees(liste.octets);
    const lignes = pages.flatMap((p) => relireTableau(p).lignes);
    expect(lignes).toHaveLength(1094);
    // Casier + référence rang par rang identiques au modèle DBS (égalités : voir lireListeComptage.test).
    expect(lignes.map((l) => `${l[4]}|${l[2]}`)).toEqual(
      modele.lignes.map((l) => `${l.casier}|${l.reference}`),
    );
    expect(lignes.map((l) => l.join('|')).sort()).toEqual(
      modele.lignes.map((l) => valeursSortie(l).join('|')).sort(),
    );
  }, 30_000);

  it('entrée vide → listeVide ; anomalie bloquante → lignesIllisiblesTri (jamais de liste incomplète)', async () => {
    const options = { dateGeneration: DATE_GENERATION, polices };
    const vide = {
      ...petite,
      lignes: [],
      diagnostic: { ...petite.diagnostic, nbRangeesTableau: 0 },
    };
    await expect(construireListeTriee(vide, options)).rejects.toMatchObject({ code: 'listeVide' });
    const incomplete = { ...petite, lignes: petite.lignes.slice(1) };
    await expect(construireListeTriee(incomplete, options)).rejects.toBeInstanceOf(ErreurLecture);
    await expect(construireListeTriee(incomplete, options)).rejects.toMatchObject({
      code: 'lignesIllisiblesTri',
    });
  });

  it('pied droit repris s’il existe ; « Comptage n° » vide si l’entrée n’a pas de numéro', async () => {
    const entete = {
      ...petite.entete,
      piedDroit: 'Dealer Business DBS 17 17.01n',
      numeroListing: '',
    };
    const octets = await genererListeTriee({
      entete,
      lignes: petite.lignes.slice(0, 3),
      dateGeneration: DATE_GENERATION,
      polices,
    });
    const [page] = await chargerDonnees(octets);
    const textes = texteDePage(page as PageTexte);
    expect(textes).toContain(`${PIED_MODELE} Dealer Business DBS 17 17.01n`);
    expect(textes.some((t) => /^Comptage n° (Zone \S+|Sans casier) Page n° 1$/.test(t))).toBe(true);
  });
});

describe('orchestration de la page « Trier la liste des pièces non comptées »', () => {
  it('petite liste : récapitulatif « 60 articles · N sans casier · 6 pages », lignes triées', async () => {
    const resultat = await traiterListeComptage(
      [fichier('liste_melangee_2p.pdf', lireFixture('liste_melangee_2p.pdf'))],
      { chargeur: chargeurNode },
    );
    if (resultat.statut !== 'succes') throw new Error(JSON.stringify(resultat));
    const sansCasier = petite.lignes.filter((l) => l.casier.trim() === '').length;
    expect(sansCasier).toBe(5);
    expect(resultat.recapitulatif).toEqual({
      nbArticles: 60,
      nbSansCasier: sansCasier,
      nbPages: 6,
      dateInventaire: 'Inventaire du 20/11/2026 à 17:14',
      site: "CAMPING CAR DE L'ODON",
      numeroListing: '1',
      intitulePrix: 'PA',
      totalValorisation: null,
    });
    expect(formaterRecapitulatif(resultat.recapitulatif)).toBe(
      `60 articles · ${sansCasier} sans casier · 6 pages`,
    );
    expect(resultat.lignes.slice(0, sansCasier).every((l) => l.casier.trim() === '')).toBe(true);
    expect(resultat.avertissements).toEqual([]);
  });

  it('modèle DBS (déjà trié) : 1 094 articles · 19 sans casier · 34 pages (une zone par feuille)', () => {
    const resultat = analyserListe(modele);
    if (resultat.statut !== 'succes') throw new Error(resultat.statut);
    expect(formaterRecapitulatif(resultat.recapitulatif)).toBe(
      '1094 articles · 19 sans casier · 34 pages',
    );
  });

  it('dépôt croisé : un état d’écarts ici → message + renvoi vers la page 1', async () => {
    const resultat = await traiterListeComptage(
      [fichier('exemple3.pdf', lireFixture('exemple3.pdf'))],
      { chargeur: chargeurNode },
    );
    expect(resultat).toEqual({
      statut: 'erreur',
      code: 'etatEcartsSurTri',
      message: MESSAGES.etatEcartsSurTri,
      renvoi: 'etatEcarts',
    });
  });

  it('dépôt croisé réciproque : une liste de comptage sur la page 1 → pasEtatEcarts + renvoi', async () => {
    const resultat = await traiterFichiers([fichier('modele.pdf', lireFixture('modele.pdf'))], {
      chargeur: chargeurNode,
    });
    expect(resultat).toEqual({
      statut: 'erreur',
      code: 'pasEtatEcarts',
      message: MESSAGES.pasEtatEcarts,
      renvoi: 'listeComptage',
    });
  }, 30_000);

  it('refus génériques reformulés pour une liste (plus de 200 pages)', async () => {
    const pdfjsFactice = {
      getDocument: () => ({
        promise: Promise.resolve({ numPages: 201, getPage: () => Promise.reject(new Error('x')) }),
        destroy: () => Promise.resolve(),
      }),
      OPS: { save: 1, restore: 2, transform: 3, constructPath: 4 },
    } as unknown as ModulePdfjs;
    const chargeur: ChargeurPdfjs = async () => pdfjsFactice;
    const resultat = await traiterListeComptage(
      [fichier('gros.pdf', new TextEncoder().encode('%PDF-1.7 factice'))],
      { chargeur },
    );
    expect(resultat).toEqual({
      statut: 'erreur',
      code: 'tropDePagesListe',
      message: MESSAGES.tropDePagesListe,
    });
  });

  it('non-PDF et plusieurs fichiers : mêmes refus que la page 1', async () => {
    const texte = new TextEncoder().encode('bonjour');
    expect(await traiterListeComptage([fichier('a.txt', texte)])).toMatchObject({
      code: 'pasUnPdf',
    });
    const pdf = lireFixture('liste_melangee_2p.pdf');
    expect(
      await traiterListeComptage([fichier('a.pdf', pdf), fichier('b.pdf', pdf)]),
    ).toMatchObject({ code: 'unSeulFichier' });
  });

  it('preparerListeTriee : génération au clic, polices lues sur le site', async () => {
    const liste = await preparerListeTriee(petite, {
      dateGeneration: DATE_GENERATION,
      telecharger: async (url) => new Uint8Array(readFileSync(join(racine, 'public', url))),
    });
    expect(liste.nomFichier).toBe('liste_de_comptage_triee_CAMPING_CAR_DE_L_ODON.pdf');
    expect(liste.nbPages).toBe(6);
  });
});

describe('la fabrique d’entrée est elle-même une liste DBS lisible', () => {
  it('petite liste fabriquée = fixture sur disque (octets reproductibles)', async () => {
    const fabriquee = await fabriquerPetiteListeMelangee(modele);
    expect(
      Buffer.from(fabriquee.octets).equals(Buffer.from(lireFixture('liste_melangee_2p.pdf'))),
    ).toBe(true);
  });
});
