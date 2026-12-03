/**
 * Lot L4 — robustesse de la lecture sur des états « Ecarts d'inventaire » SYNTHÉTIQUES
 * (pdf-lib, voir robustesse-outils.ts), lus par le vrai pdf.js (build Node) : aucune I/O
 * réseau, aucun mock de pdf.js. Complète lireEcarts.test.ts / erreurs.test.ts sans les dupliquer.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  analyserLecture,
  traiterFichiers,
  viderCachePolices,
  type FichierDepose,
  type ResultatTraitement,
} from '@/lib/app/traiterFichier';
import type { LigneEcart, ResultatLecture } from '@/lib/domain/types';
import { ErreurLecture } from '@/lib/erreurs';
import type { ElementTexte, PageTexte } from '@/lib/extraction/elementsTexte';
import { lireEcarts } from '@/lib/extraction/lireEcarts';
import { construireListeComptage, type PolicesListe } from '@/lib/generation/genererListeComptage';
import { chargeurNode } from '@/lib/extraction/pdfjsNode';
import { MESSAGES } from '@/lib/messages';
import { controler, estBloquant } from '@/lib/validation/controles';
import { chargerDonnees, chargerFixture, lireAttendu } from './outils/fixtures';
import {
  COLONNES_DEFINITIVE,
  COLONNES_PARTIELLE,
  LIGNES_MAX_PAR_PAGE,
  OCTETS_PNG,
  PIED_DROIT,
  PIED_GAUCHE,
  article,
  etatSynthetique,
  pagesPour,
  pdfProtege,
  type ArticleSynth,
  type ColonneSynth,
  type PageSynth,
} from './robustesse-outils';

const racine = fileURLToPath(new URL('../../', import.meta.url));
const polices: PolicesListe = {
  regular: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Regular.ttf'))),
  bold: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Bold.ttf'))),
};
const DATE_GENERATION = new Date(2026, 10, 26, 14, 30);
const DELAI_PDF = 30_000;

afterEach(() => viderCachePolices());

function fichier(nom: string, contenu: Uint8Array): FichierDepose {
  return { name: nom, size: contenu.length, arrayBuffer: async () => contenu.slice().buffer };
}

async function traiter(pages: readonly PageSynth[]): Promise<ResultatTraitement> {
  return traiterFichiers([fichier('etat.pdf', await etatSynthetique(pages))], {
    chargeur: chargeurNode,
  });
}

async function lire(pages: readonly PageSynth[]): Promise<ResultatLecture> {
  return lireEcarts(await chargerDonnees(await etatSynthetique(pages)));
}

function succes(r: ResultatTraitement): Extract<ResultatTraitement, { statut: 'succes' }> {
  if (r.statut !== 'succes') throw new Error(`succès attendu : ${JSON.stringify(r)}`);
  return r;
}

function anomalies(r: ResultatTraitement): Extract<ResultatTraitement, { statut: 'anomalies' }> {
  if (r.statut !== 'anomalies') throw new Error(`anomalies attendues : ${JSON.stringify(r)}`);
  return r;
}

/** Champs texte d'une ligne lue, pour comparer à l'article synthétique d'origine. */
function champs(l: LigneEcart) {
  return {
    fournisseur: l.fournisseur,
    constructeur: l.constructeur,
    reference: l.reference,
    designation: l.designation,
    localisation: l.localisation,
    famille: l.famille,
    date: l.date,
    pmpCentimes: l.pmpCentimes,
  };
}

function attendu(a: ArticleSynth) {
  return {
    fournisseur: a.fournisseur ?? '',
    constructeur: a.constructeur ?? '',
    reference: a.reference ?? '',
    designation: a.designation ?? '',
    localisation: a.localisation ?? '',
    famille: a.famille ?? '',
    date: a.date ?? '',
    pmpCentimes: Math.round(Number((a.pmp ?? '0').replace(/ /g, '').replace(',', '.')) * 100),
  };
}

// ---------------------------------------------------------------------------
// Garde-fou : le générateur synthétique est lu comme un vrai état DBS
// ---------------------------------------------------------------------------

describe('état synthétique de référence (validation de la fabrique)', () => {
  it(
    'édition définitive : 3 articles relus à l’identique, aucune anomalie, en-tête et pied repris',
    async () => {
      const articles = [1, 2, 3].map((n) => article(n));
      const lecture = await lire(pagesPour(articles, {}, '-31,80'));
      expect(lecture.lignes.map(champs)).toEqual(articles.map(attendu));
      expect([...lecture.anomalies, ...controler(lecture)]).toEqual([]);
      expect(lecture.valeurEcartsCentimes).toBe(-3180);
      expect(lecture.entete).toEqual({
        dateInventaire: 'Inventaire du 14/09/2026 à 07:38',
        edition: 'definitive',
        piedGauche: PIED_GAUCHE,
        piedDroit: PIED_DROIT,
      });
    },
    DELAI_PDF,
  );

  it(
    'édition partielle (colonnes Page et « Date / heure ») : relue à l’identique',
    async () => {
      const articles = [1, 2].map((n) => article(n, { date: '14/09/2026 07:32' }));
      const lecture = await lire(
        pagesPour(articles, { colonnes: COLONNES_PARTIELLE, edition: 'Edition partielle' }),
      );
      expect(lecture.entete.edition).toBe('partielle');
      expect(lecture.lignes.map(champs)).toEqual(articles.map(attendu));
      expect(estBloquant([...lecture.anomalies, ...controler(lecture)])).toBe(false);
    },
    DELAI_PDF,
  );
});

// ---------------------------------------------------------------------------
// RG-15 : une ligne illisible bloque la génération (jamais de liste incomplète)
// ---------------------------------------------------------------------------

describe('RG-15 — ligne volontairement illisible dans un état de 2 pages', () => {
  const lignesValides = Array.from({ length: LIGNES_MAX_PAR_PAGE + 5 }, (_, i) => article(i + 1));

  /** Remplace la 3e ligne de la page 2 (index global 39) par une variante illisible. */
  function etatAvec(alteration: ArticleSynth): PageSynth[] {
    const lignes = lignesValides.map((l, i) =>
      i === LIGNES_MAX_PAR_PAGE + 2 ? { ...l, ...alteration } : l,
    );
    return pagesPour(lignes);
  }

  it.each<[string, ArticleSynth, string]>([
    ['PMP avec la lettre O', { pmp: '1O,60' }, 'PMP illisible'],
    ['Qté stock vide', { qteStock: '' }, 'Qté stock illisible'],
    ['Mont. Ecart mal formé', { montantEcart: '-10,6,0' }, 'Mont. Ecart illisible'],
    ['Écart à trois décimales', { ecart: '-1,000' }, 'Ecart illisible'],
  ])(
    '%s → statut « anomalies », page 2, texte brut, message RG-15',
    async (_cas, alteration, raison) => {
      const r = anomalies(await traiter(etatAvec(alteration)));
      expect(r.message).toBe(MESSAGES.lignesIllisibles);
      const enCause = r.anomalies.find((a) => a.raison.includes(raison));
      expect(enCause, JSON.stringify(r.anomalies)).toBeDefined();
      expect(enCause).toMatchObject({ page: 2, bloquante: true });
      expect(enCause?.texteBrut).toContain(
        `R${(LIGNES_MAX_PAR_PAGE + 3).toString().padStart(5, '0')}`,
      );
      expect(r.anomalies.every((a) => a.bloquante)).toBe(true);
    },
    DELAI_PDF,
  );

  it(
    'texte isolé hors de toute colonne sur une ligne article → anomalie « texte hors colonnes »',
    async () => {
      const pages = pagesPour(lignesValides.slice(0, 3));
      pages[0] = { ...pages[0], textesLibres: [{ texte: 'XX', x: 5, y: 102.5 + 11.35 }] };
      const r = anomalies(await traiter(pages));
      expect(r.anomalies[0]).toMatchObject({ page: 1, bloquante: true });
      expect(r.anomalies[0]?.raison).toContain('texte hors colonnes');
      expect(r.anomalies[0]?.texteBrut).toContain('R00002');
    },
    DELAI_PDF,
  );

  it(
    'date absente sur une ligne → bloquant (contrôle date + nb lignes / nb dates)',
    async () => {
      const r = anomalies(await traiter(etatAvec({ date: '' })));
      expect(r.anomalies.some((a) => a.raison.includes('date absente ou invalide'))).toBe(true);
    },
    DELAI_PDF,
  );

  it(
    'aucun PDF ne peut être construit à partir de cette lecture (garde-fou de la génération)',
    async () => {
      const lecture = await lire(etatAvec({ pmp: '1O,60' }));
      await expect(
        construireListeComptage(lecture, { dateGeneration: DATE_GENERATION, polices }),
      ).rejects.toMatchObject({ code: 'lignesIllisibles' });
    },
    DELAI_PDF,
  );
});

// ---------------------------------------------------------------------------
// RG-16 : état sans article
// ---------------------------------------------------------------------------

describe('RG-16 — état « Ecarts d’inventaire » sans aucun article', () => {
  it(
    'tableau avec intitulés mais aucune ligne, « Valeur des écarts » 0,00 → message aucunArticle',
    async () => {
      const r = await traiter([{ lignes: [], valeurEcarts: '0,00' }]);
      expect(r).toEqual({
        statut: 'erreur',
        code: 'aucunArticle',
        message: 'Aucun article en écart : rien à recompter',
      });
    },
    DELAI_PDF,
  );

  it(
    'deux pages d’intitulés vides → aucunArticle (pas de PDF, pas d’anomalie)',
    async () => {
      const r = await traiter([{ lignes: [] }, { lignes: [], valeurEcarts: '0,00' }]);
      expect(r).toMatchObject({ statut: 'erreur', code: 'aucunArticle' });
    },
    DELAI_PDF,
  );

  it(
    'construireListeComptage refuse aussi de produire un PDF vide',
    async () => {
      const lecture = await lire([{ lignes: [], valeurEcarts: '0,00' }]);
      await expect(
        construireListeComptage(lecture, { dateGeneration: DATE_GENERATION, polices }),
      ).rejects.toBeInstanceOf(ErreurLecture);
    },
    DELAI_PDF,
  );
});

// ---------------------------------------------------------------------------
// Une seule date d'inventaire par état
// ---------------------------------------------------------------------------

describe('deux dates d’inventaire différentes dans le même PDF', () => {
  it(
    'page 2 datée d’un autre inventaire → bloquant, les deux dates citées',
    async () => {
      const r = anomalies(
        await traiter([
          { lignes: [article(1), article(2)] },
          {
            lignes: [article(3)],
            dateInventaire: 'Inventaire du 15/09/2026 à 08:00',
            valeurEcarts: '-31,80',
          },
        ]),
      );
      const enCause = r.anomalies.find((a) => a.raison.includes('Plusieurs dates'));
      expect(enCause?.bloquante).toBe(true);
      expect(enCause?.texteBrut).toContain('14/09/2026 à 07:38');
      expect(enCause?.texteBrut).toContain('15/09/2026 à 08:00');
    },
    DELAI_PDF,
  );

  it(
    'même date avec des blancs différents → une seule date (pas de faux positif)',
    async () => {
      const r = await traiter([
        { lignes: [article(1)] },
        { lignes: [article(2)], dateInventaire: 'Inventaire du 14/09/2026  à 07:38' },
      ]);
      expect(succes(r).recapitulatif.nbArticles).toBe(2);
    },
    DELAI_PDF,
  );
});

// ---------------------------------------------------------------------------
// RG-03 : pages d'un autre état
// ---------------------------------------------------------------------------

describe('RG-03 — pages « Réajustement valeur stock »', () => {
  const reajustement = (lignes: readonly ArticleSynth[] = [article(90)]): PageSynth => ({
    titre: 'Réajustement valeur stock - Edition définitive',
    edition: null,
    lignes,
  });

  it(
    'PDF composé uniquement de pages « Réajustement » (même avec un tableau d’articles) → pasEtatEcarts',
    async () => {
      const r = await traiter([reajustement(), reajustement(), reajustement()]);
      expect(r).toEqual({
        statut: 'erreur',
        code: 'pasEtatEcarts',
        message: MESSAGES.pasEtatEcarts,
      });
    },
    DELAI_PDF,
  );

  it(
    'pages « Réajustement » intercalées : leurs lignes sont ignorées et les pages listées',
    async () => {
      const lecture = await lire([
        { lignes: [article(1)] },
        reajustement([article(91), article(92)]),
        { lignes: [article(2)], valeurEcarts: '-21,20' },
        reajustement(),
      ]);
      expect(lecture.lignes.map((l) => l.reference)).toEqual(['R00001', 'R00002']);
      expect(lecture.diagnostic.pagesEcarts).toEqual([1, 3]);
      expect(lecture.diagnostic.pagesIgnorees).toEqual([2, 4]);
      expect(estBloquant([...lecture.anomalies, ...controler(lecture)])).toBe(false);
    },
    DELAI_PDF,
  );

  it(
    'lignes d’écarts situées après « Valeur des écarts » → anomalie bloquante',
    async () => {
      const lecture = await lire([
        { lignes: [article(1)], valeurEcarts: '-10,60' },
        { lignes: [article(2)] },
      ]);
      expect(lecture.lignes).toHaveLength(1);
      expect(lecture.anomalies).toEqual([
        expect.objectContaining({
          page: 2,
          bloquante: true,
          raison: 'Lignes situées après « Valeur des écarts »',
        }),
      ]);
    },
    DELAI_PDF,
  );
});

// ---------------------------------------------------------------------------
// §4 : repérage des colonnes par intitulés, jamais par position fixe
// ---------------------------------------------------------------------------

function decaler(colonnes: readonly ColonneSynth[], dx: number): ColonneSynth[] {
  return colonnes.map((c) => ({ ...c, xDebut: c.xDebut + dx, xFin: c.xFin + dx }));
}

/** Change la largeur de certaines colonnes (pt) ; les suivantes sont décalées d'autant. */
function redimensionner(
  colonnes: readonly ColonneSynth[],
  deltas: Partial<Record<string, number>>,
): ColonneSynth[] {
  let decalage = 0;
  return colonnes.map((c) => {
    const delta = deltas[c.cle] ?? 0;
    const resultat = { ...c, xDebut: c.xDebut + decalage, xFin: c.xFin + decalage + delta };
    decalage += delta;
    return resultat;
  });
}

/** Échange deux colonnes contiguës (positions et intitulés). */
function echanger(colonnes: readonly ColonneSynth[], a: string, b: string): ColonneSynth[] {
  const ia = colonnes.findIndex((c) => c.cle === a);
  const ib = colonnes.findIndex((c) => c.cle === b);
  const ca = colonnes[ia];
  const cb = colonnes[ib];
  if (ca === undefined || cb === undefined || ib !== ia + 1)
    throw new Error('colonnes non contiguës');
  const largeurB = cb.xFin - cb.xDebut;
  const copie = [...colonnes];
  copie[ia] = { ...cb, xDebut: ca.xDebut, xFin: ca.xDebut + largeurB };
  copie[ib] = { ...ca, xDebut: ca.xDebut + largeurB, xFin: cb.xFin };
  return copie;
}

describe('§4 — colonnes dans un ordre ou une largeur légèrement différents', () => {
  const articles = [
    article(1, { reference: 'RD 082 080 0', designation: 'BONDE ECOULEMENT' }),
    article(2, { reference: '30.100 MCK X250VIA', designation: 'KIT', localisation: '' }),
    article(3, { pmp: '1 374,80', montantEcart: '-1 374,80', localisation: 'Z14/A02A03/V101B04' }),
  ];

  it.each<[string, readonly ColonneSynth[]]>([
    ['tableau décalé de +12 pt vers la droite', decaler(COLONNES_DEFINITIVE, 12)],
    ['tableau décalé de −8 pt vers la gauche', decaler(COLONNES_DEFINITIVE, -8)],
    [
      'Désignation élargie de 30 pt, Famille rétrécie d’autant',
      redimensionner(COLONNES_DEFINITIVE, { designation: 30, famille: -30 }),
    ],
    [
      'Constructeur rétréci de 6 pt, Mont. Ecart élargi de 6 pt',
      redimensionner(COLONNES_DEFINITIVE, { constructeur: -6, montantEcart: 6 }),
    ],
    ['Localisation et Famille échangées', echanger(COLONNES_DEFINITIVE, 'localisation', 'famille')],
    ['Qté stock et Qté compt échangées', echanger(COLONNES_DEFINITIVE, 'qteCompt', 'qteStock')],
    ['PMP et Mont. Ecart échangés', echanger(COLONNES_DEFINITIVE, 'pmp', 'montantEcart')],
    ['édition partielle décalée de +5 pt', decaler(COLONNES_PARTIELLE, 5)],
  ])(
    '%s : chaque valeur reste dans sa colonne',
    async (_cas, colonnes) => {
      const derniere = colonnes.at(-1);
      if (derniere !== undefined && derniere.xFin > 835) throw new Error('tableau hors page');
      const partielle = colonnes.some((c) => c.cle === 'page');
      const lignes = articles.map((a) => (partielle ? { ...a, date: '14/09/2026 07:32' } : a));
      const lecture = await lire(pagesPour(lignes, { colonnes }));
      expect(lecture.lignes.map(champs)).toEqual(lignes.map(attendu));
      expect(lecture.lignes.map((l) => l.qteStockCentiemes)).toEqual([400, 400, 400]);
      expect(lecture.lignes.map((l) => l.montantEcartCentimes)).toEqual([-1060, -1060, -137480]);
      expect(estBloquant([...lecture.anomalies, ...controler(lecture)])).toBe(false);
    },
    DELAI_PDF,
  );

  it(
    'intitulés texte en majuscules, quantités sans accents ni points ; titre « Écarts d’inventaire » (apostrophe typographique)',
    async () => {
      const variantes: Partial<Record<string, string>> = {
        fournisseur: 'FOURNISSEUR',
        reference: 'REFERENCE',
        designation: 'DESIGNATION',
        localisation: 'LOCALISATION',
        qteTheo: 'Qte theo',
        qteCompt: 'Qte compt',
        qteStock: 'Qte stock',
        montantEcart: 'Mont Ecart',
      };
      const colonnes = COLONNES_DEFINITIVE.map((c) => ({
        ...c,
        libelle: variantes[c.cle] ?? c.libelle,
      }));
      const lecture = await lire(pagesPour(articles, { colonnes, titre: 'Écarts d’inventaire' }));
      expect(lecture.lignes.map(champs)).toEqual(articles.map(attendu));
    },
    DELAI_PDF,
  );

  it(
    'intitulés accolés que pdf.js fusionne (« QTE THEOQTE COMPT… ») → blocage, jamais de liste fausse',
    async () => {
      const majuscules = COLONNES_DEFINITIVE.map((c) => ({
        ...c,
        libelle: c.libelle
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/\./g, '')
          .toUpperCase(),
      }));
      const r = anomalies(await traiter(pagesPour(articles, { colonnes: majuscules })));
      expect(r.anomalies.some((a) => a.raison.startsWith('Colonnes introuvables'))).toBe(true);
    },
    DELAI_PDF,
  );

  it(
    'colonne obligatoire absente (pas de « Famille ») → anomalie bloquante « Colonnes introuvables »',
    async () => {
      const sansFamille = COLONNES_DEFINITIVE.filter((c) => c.cle !== 'famille');
      const r = anomalies(await traiter(pagesPour([article(1)], { colonnes: sansFamille })));
      expect(r.anomalies.some((a) => a.raison === 'Colonnes introuvables : Famille')).toBe(true);
    },
    DELAI_PDF,
  );
});

// ---------------------------------------------------------------------------
// Mode dégradé (pas de traits verticaux) : bornes déduites des données + filet de sécurité
// ---------------------------------------------------------------------------

type FichierOr = { resultat: ResultatLecture };

function sansTraits(pages: readonly PageTexte[]): PageTexte[] {
  return pages.map((p) => ({ ...p, traits: [] }));
}

/** Copie de la page 1 où le premier morceau de texte `texte` est remplacé par `modifier(morceau)`. */
function alterer(
  pages: readonly PageTexte[],
  texte: string,
  modifier: (e: ElementTexte) => ElementTexte,
): PageTexte[] {
  return pages.map((p, i) => {
    if (i !== 0) return p;
    const index = p.elements.findIndex((e) => e.texte === texte);
    if (index < 0) throw new Error(`morceau « ${texte} » introuvable`);
    return { ...p, elements: p.elements.map((e, j) => (j === index ? modifier(e) : e)) };
  });
}

describe('mode dégradé : PDF sans traits verticaux (bornes déduites des données)', () => {
  const exemples: Record<string, PageTexte[]> = {};
  beforeAll(async () => {
    for (const nom of ['exemple1', 'exemple2', 'exemple3']) {
      exemples[nom] = await chargerFixture(`${nom}.pdf`);
    }
  }, DELAI_PDF);

  /*
   * Défaut L4 corrigé : l'ancien mode dégradé plaçait les bornes au milieu des blancs entre
   * intitulés CENTRÉS, alors que les données DBS sont alignées au bord de leur cellule, bien
   * avant l'intitulé → colonnes décalées SANS anomalie (liste fausse générée en silence).
   * Il n'existe aucun contrôle de total en aval (décision du 26/11/2026) : la lecture sans
   * traits doit donc être FIDÈLE, à l'octet près des fichiers d'or.
   */
  it.each(['exemple1', 'exemple2', 'exemple3'])(
    '%s sans traits : lecture identique au fichier d’or, aucune anomalie',
    (nom) => {
      const lecture = lireEcarts(sansTraits(exemples[nom] ?? []));
      expect(lecture).toEqual(lireAttendu<FichierOr>(`${nom}.json`).resultat);
      expect(controler(lecture)).toEqual([]);
    },
  );

  it('exemple3 sans traits : ligne 330058 lue colonne par colonne', () => {
    const resultat = analyserLecture(lireEcarts(sansTraits(exemple3())));
    expect(resultat.statut).toBe('succes');
    if (resultat.statut !== 'succes') return;
    const l330058 = resultat.lecture.lignes.find((l) => l.texteBrut.includes('330058'));
    expect(l330058).toMatchObject({
      constructeur: 'ACCESTORE',
      reference: '330058',
      designation: 'LYRE HAUTE PRESSION 70 CM',
      localisation: 'A02B00',
    });
  });

  function exemple3(): PageTexte[] {
    return exemples.exemple3 ?? [];
  }

  it(
    'état synthétique sans traits : lecture fidèle (Casier et Référence à leur place)',
    async () => {
      const r = succes(await traiter(pagesPour([article(1), article(2)], { traits: false })));
      expect(r.lignes.map((l) => l.casier)).toEqual(['A02B00', 'A02B00']);
      expect(r.lignes.map((l) => l.reference)).toEqual(['R00001', 'R00002']);
    },
    DELAI_PDF,
  );

  /** La ligne 330058 d'exemple3, sans traits, après altération : doit bloquer (RG-15). */
  function bloqueSurLigne330058(pages: PageTexte[], raison: string): void {
    const lecture = lireEcarts(pages);
    const toutes = [...lecture.anomalies, ...controler(lecture)];
    expect(estBloquant(toutes)).toBe(true);
    const enCause = lecture.anomalies.find((a) => a.texteBrut.includes('330058'));
    expect(enCause, JSON.stringify(toutes)).toMatchObject({
      page: 1,
      bloquante: true,
      portee: 'ligne',
    });
    expect(enCause?.raison).toContain(raison);
    expect(lecture.lignes.some((l) => l.texteBrut.includes('330058'))).toBe(false);
  }

  it('filet : Référence glissée sous Constructeur (morceau à cheval) → bloquant', () => {
    const pages = alterer(sansTraits(exemple3()), '330058', (e) => ({ ...e, x: 140 }));
    bloqueSurLigne330058(pages, 'texte à cheval sur deux colonnes (« 330058 »)');
  });

  it('filet : Désignation qui déborde sur la colonne suivante → bloquant', () => {
    const pages = alterer(sansTraits(exemple3()), 'LYRE HAUTE PRESSION 70 CM', (e) => ({
      ...e,
      largeur: 145,
    }));
    bloqueSurLigne330058(pages, 'texte à cheval sur deux colonnes');
  });

  it('filet : montant lu dans une colonne texte (Localisation) → bloquant', () => {
    const pages = alterer(sansTraits(exemple3()), 'A02B00', (e) => ({ ...e, texte: '10,60' }));
    bloqueSurLigne330058(pages, 'date ou montant dans la colonne Localisation (« 10,60 »)');
  });

  it('filet : texte dans la colonne Page → bloquant', () => {
    const page1 = exemple3()[0] as PageTexte;
    const zero = page1.elements.find((e) => e.texte === '0' && e.x > 360 && e.x < 370);
    expect(zero).toBeDefined();
    const pages = sansTraits(exemple3()).map((p, i) =>
      i === 0
        ? { ...p, elements: p.elements.map((e) => (e === zero ? { ...e, texte: 'X' } : e)) }
        : p,
    );
    // `zero` vient de la page d'origine : les éléments sont partagés par la copie sans traits.
    bloqueSurLigne330058(pages, 'Page illisible (« X »)');
  });

  it('filet : texte dans une colonne numérique (Qté stock) → bloquant, intitulé DBS', () => {
    const page1 = exemple3()[0] as PageTexte;
    const ligne = page1.elements.filter((e) => Math.abs(e.y - 102.3) < 1);
    const stock = ligne.find((e) => e.texte === '4,00' && e.x > 660);
    expect(stock).toBeDefined();
    const pages = sansTraits(exemple3()).map((p, i) =>
      i === 0
        ? { ...p, elements: p.elements.map((e) => (e === stock ? { ...e, texte: 'ABC' } : e)) }
        : p,
    );
    bloqueSurLigne330058(pages, 'Qté stock illisible (« ABC »)');
  });

  it('avec traits : lecture inchangée (bornes exactes, mode « traits »)', () => {
    expect(lireEcarts(exemple3())).toEqual(lireAttendu<FichierOr>('exemple3.json').resultat);
  });
});

// ---------------------------------------------------------------------------
// RG-09 bout en bout : casiers et références pièges, lus depuis un PDF
// ---------------------------------------------------------------------------

describe('RG-09 — casiers « Z10 »/« Z9 » et références à espaces, du PDF à la liste triée', () => {
  const articles: ArticleSynth[] = [
    article(1, { localisation: 'Z9', reference: 'B1' }),
    article(2, { localisation: 'Z10', reference: 'B2' }),
    article(3, { localisation: '', reference: 'JANTES BLACK' }),
    article(4, { localisation: 'V2', reference: 'A' }),
    article(5, { localisation: 'V101A00', reference: 'A' }),
    article(6, { localisation: 'V1', reference: 'A' }),
    article(7, { localisation: '', reference: '8020 78059 00' }),
    article(8, { localisation: '', reference: '80207701700' }),
    article(9, { localisation: 'Z10', reference: 'RD 082 080 0' }),
    article(10, { localisation: 'Z10', reference: 'RD1071750' }),
    article(11, { localisation: '0', reference: 'X' }),
    article(12, { localisation: 'A02A00', reference: '30.100 MCK X250VIA' }),
    // Même casier et même référence chez deux fournisseurs : ordre d'apparition conservé.
    article(13, { localisation: 'Z9', reference: '026094', fournisseur: 'FOURNB' }),
    article(14, { localisation: 'Z9', reference: '026094', fournisseur: 'FOURNA' }),
  ];

  it(
    'références à espaces relues sans fusion avec la désignation',
    async () => {
      const lecture = await lire(pagesPour(articles));
      expect(lecture.lignes.map((l) => l.reference)).toEqual(articles.map((a) => a.reference));
      expect(lecture.lignes.map((l) => l.localisation)).toEqual(
        articles.map((a) => a.localisation),
      );
    },
    DELAI_PDF,
  );

  it(
    'ordre DBS exact : sans casier en tête, « 0 » < « A02A00 » < « V1 » < « V101A00 » < « V2 » < « Z10 » < « Z9 »',
    async () => {
      const r = succes(await traiter(pagesPour(articles)));
      expect(r.lignes.map((l) => `${l.casier}|${l.reference}|${l.fournisseur}`)).toEqual([
        '|8020 78059 00|SUNROADEQUIP',
        '|80207701700|SUNROADEQUIP',
        '|JANTES BLACK|SUNROADEQUIP',
        '0|X|SUNROADEQUIP',
        'A02A00|30.100 MCK X250VIA|SUNROADEQUIP',
        'V1|A|SUNROADEQUIP',
        'V101A00|A|SUNROADEQUIP',
        'V2|A|SUNROADEQUIP',
        'Z10|B2|SUNROADEQUIP',
        'Z10|RD 082 080 0|SUNROADEQUIP',
        'Z10|RD1071750|SUNROADEQUIP',
        'Z9|026094|FOURNB',
        'Z9|026094|FOURNA',
        'Z9|B1|SUNROADEQUIP',
      ]);
      // Une feuille par zone : Sans casier · 0 · A · V · Z.
      expect(r.recapitulatif).toMatchObject({ nbArticles: 14, nbSansCasier: 3, nbPages: 5 });
    },
    DELAI_PDF,
  );
});

// ---------------------------------------------------------------------------
// US-04 : plusieurs dizaines de pages
// ---------------------------------------------------------------------------

describe('US-04 — état synthétique de 30 pages', () => {
  it('1 100 articles sur 30 pages + « Valeur des écarts » seule en page 31 : tout est lu', async () => {
    const nb = 30 * LIGNES_MAX_PAR_PAGE - 10;
    const lignes = Array.from({ length: nb }, (_, i) => article(i + 1));
    const pages = pagesPour(lignes);
    const derniere = pages.at(-1);
    if (derniere !== undefined) delete derniere.valeurEcarts;
    pages.push({ colonnes: null, lignes: [], valeurEcarts: '0,00' });
    const r = succes(await traiter(pages));
    expect(r.recapitulatif.nbArticles).toBe(nb);
    expect(r.recapitulatif.nbPages).toBe(Math.ceil(nb / 40));
    expect(r.lecture.valeurEcartsCentimes).toBe(0);
    expect(r.lecture.diagnostic.pagesEcarts).toHaveLength(31);
  }, 60_000);
});

// ---------------------------------------------------------------------------
// US-02 : contenu non PDF sous extension .pdf
// ---------------------------------------------------------------------------

describe('US-02 — fichier .pdf contenant une image PNG', () => {
  it('refus « pasUnPdf », sans charger pdf.js', async () => {
    let charge = false;
    const r = await traiterFichiers([fichier('scan.pdf', OCTETS_PNG)], {
      chargeur: async () => {
        charge = true;
        throw new Error('ne doit pas être appelé');
      },
    });
    expect(r).toEqual({ statut: 'erreur', code: 'pasUnPdf', message: MESSAGES.pasUnPdf });
    expect(charge).toBe(false);
  });

  it('« %PDF- » en minuscules ou précédé d’un BOM → pasUnPdf (signature stricte)', async () => {
    for (const entete of ['%pdf-1.7\n', '﻿%PDF-1.7\n']) {
      const r = await traiterFichiers([fichier('x.pdf', new TextEncoder().encode(entete))], {
        chargeur: chargeurNode,
      });
      expect(r).toMatchObject({ statut: 'erreur', code: 'pasUnPdf' });
    }
  });
});

// ---------------------------------------------------------------------------
// US-02 : PDF réellement protégé par mot de passe (et non un pdf.js simulé)
// ---------------------------------------------------------------------------

describe('US-02 — PDF chiffré par mot de passe (RC4, gestionnaire Standard)', () => {
  it(
    'le PDF fabriqué est valide : pdf.js l’ouvre avec le bon mot de passe',
    async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const tache = pdfjs.getDocument({
        data: pdfProtege('secret'),
        password: 'secret',
        verbosity: 0,
      });
      try {
        expect((await tache.promise).numPages).toBe(1);
      } finally {
        await tache.destroy();
      }
    },
    DELAI_PDF,
  );

  it(
    'sans mot de passe → « Le PDF est protégé par mot de passe. »',
    async () => {
      const r = await traiterFichiers([fichier('protege.pdf', pdfProtege())], {
        chargeur: chargeurNode,
      });
      expect(r).toEqual({ statut: 'erreur', code: 'protege', message: MESSAGES.protege });
    },
    DELAI_PDF,
  );
});
