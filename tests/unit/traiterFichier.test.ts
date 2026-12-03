import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  analyserLecture,
  chargerPolices,
  choisirFichier,
  formaterRecapitulatif,
  genererListe,
  nbPagesSortie,
  traiterFichiers,
  URLS_POLICES,
  viderCachePolices,
  type FichierDepose,
  type ResultatTraitement,
  type Telecharger,
} from '@/lib/app/traiterFichier';
import type { ResultatLecture } from '@/lib/domain/types';
import { TAILLE_MAX_OCTETS } from '@/lib/extraction/chargerPdf';
import { chargeurNode } from '@/lib/extraction/pdfjsNode';
import { MESSAGES } from '@/lib/messages';
import { lireAttendu, lireFixture } from './outils/fixtures';

const racine = fileURLToPath(new URL('../../', import.meta.url));

/** Double de `File` : nom, taille et contenu. */
function fichier(nom: string, contenu: Uint8Array, taille = contenu.length): FichierDepose {
  return {
    name: nom,
    size: taille,
    arrayBuffer: async () => contenu.slice().buffer,
  };
}

const telechargerDisque: Telecharger = async (url) =>
  new Uint8Array(readFileSync(join(racine, 'public', url)));

function succes(resultat: ResultatTraitement): Extract<ResultatTraitement, { statut: 'succes' }> {
  if (resultat.statut !== 'succes')
    throw new Error(`échec inattendu : ${JSON.stringify(resultat)}`);
  return resultat;
}

afterEach(() => viderCachePolices());

describe('choisirFichier', () => {
  it('accepte un fichier unique', () => {
    expect(choisirFichier(['a'])).toEqual({ fichier: 'a' });
  });
  it('refuse plusieurs fichiers', () => {
    expect(choisirFichier(['a', 'b'])).toEqual({ erreur: 'unSeulFichier' });
  });
  it('refuse une sélection vide', () => {
    expect(choisirFichier([])).toEqual({ erreur: 'pasUnPdf' });
  });
});

describe('traiterFichiers', () => {
  it('exemple3 : 38 articles, 5 sans casier, 4 pages (une par zone), tri RG-09', async () => {
    const progression: [number, number][] = [];
    const resultat = succes(
      await traiterFichiers([fichier('exemple3.pdf', lireFixture('exemple3.pdf'))], {
        chargeur: chargeurNode,
        surProgression: (lue, total) => progression.push([lue, total]),
      }),
    );
    expect(resultat.recapitulatif).toEqual({
      nbArticles: 38,
      nbSansCasier: 5,
      nbPages: 4, // Sans casier · Zone A · Zone V · Zone Z
      dateInventaire: 'Inventaire du 14/09/2026 à 07:32',
      site: "CAMPING CAR DE L'ODON",
      valeurEcartsCentimes: 4232,
    });
    expect(formaterRecapitulatif(resultat.recapitulatif)).toBe(
      '38 articles · 5 sans casier · 4 pages',
    );
    expect(resultat.lignes.slice(0, 5).map((l) => l.reference)).toEqual([
      '55560000',
      '801403',
      '911520',
      '915223',
      'A0007796',
    ]);
    expect(resultat.lignes[5]?.casier).toBe('A02A00');
    expect(resultat.lignes.at(-1)).toMatchObject({ reference: 'A0007713', casier: 'Z17' });
    expect(resultat.lignes.find((l) => l.reference === '330058')?.pmpCentimes).toBe(1060);
    // Qté compt n'est plus portée par la liste de l'onglet 1 (décision du 30/11/2026).
    resultat.lignes.forEach((l) => expect(l).not.toHaveProperty('qteComptCentiemes'));
    expect(progression).toEqual([[1, 1]]);
  }, 30_000);

  it('refuse un fichier qui n’est pas un PDF', async () => {
    const texte = new TextEncoder().encode('Bonjour, ceci est un fichier texte.');
    expect(await traiterFichiers([fichier('notes.pdf', texte)])).toEqual({
      statut: 'erreur',
      code: 'pasUnPdf',
      message: MESSAGES.pasUnPdf,
    });
  });

  it('refuse un fichier trop gros sans lire son contenu', async () => {
    const lecture = vi.fn(async () => new ArrayBuffer(0));
    const gros: FichierDepose = {
      name: 'gros.pdf',
      size: TAILLE_MAX_OCTETS + 1,
      arrayBuffer: lecture,
    };
    expect(await traiterFichiers([gros])).toMatchObject({
      statut: 'erreur',
      code: 'tropVolumineux',
    });
    expect(lecture).not.toHaveBeenCalled();
  });

  it('accepte un fichier de exactement 10 Mo (limite incluse)', async () => {
    const contenu = new TextEncoder().encode('pas un pdf');
    const resultat = await traiterFichiers([fichier('x.pdf', contenu, TAILLE_MAX_OCTETS)]);
    expect(resultat).toMatchObject({ code: 'pasUnPdf' });
  });

  it('refuse plusieurs fichiers', async () => {
    const pdf = lireFixture('exemple3.pdf');
    expect(await traiterFichiers([fichier('a.pdf', pdf), fichier('b.pdf', pdf)])).toEqual({
      statut: 'erreur',
      code: 'unSeulFichier',
      message: MESSAGES.unSeulFichier,
    });
  });

  it('refuse un fichier vide', async () => {
    expect(await traiterFichiers([fichier('vide.pdf', new Uint8Array())])).toMatchObject({
      code: 'videOuCorrompu',
    });
  });

  it('refuse une liste de comptage DBS (modele.pdf)', async () => {
    const resultat = await traiterFichiers([fichier('modele.pdf', lireFixture('modele.pdf'))], {
      chargeur: chargeurNode,
    });
    expect(resultat).toMatchObject({ statut: 'erreur', code: 'pasEtatEcarts' });
  }, 30_000);

  it('PDF tronqué : message « vide ou corrompu »', async () => {
    const tronque = lireFixture('exemple3.pdf').slice(0, 2000);
    const resultat = await traiterFichiers([fichier('t.pdf', tronque)], { chargeur: chargeurNode });
    expect(resultat).toMatchObject({ statut: 'erreur', code: 'videOuCorrompu' });
  }, 30_000);
});

describe('analyserLecture', () => {
  const lecture = lireAttendu<{ resultat: ResultatLecture }>('exemple3.json').resultat;

  it('anomalie bloquante : liste des lignes en cause, pas de succès', () => {
    const anomalie = {
      page: 1,
      texteBrut: 'XX ??',
      raison: 'Ligne illisible',
      bloquante: true,
      portee: 'ligne' as const,
    };
    const resultat = analyserLecture({ ...lecture, anomalies: [anomalie] });
    expect(resultat).toEqual({
      statut: 'anomalies',
      message: MESSAGES.lignesIllisibles,
      anomalies: [anomalie],
    });
  });

  it('aucun article : message RG-16', () => {
    const vide = {
      ...lecture,
      lignes: [],
      diagnostic: { ...lecture.diagnostic, nbDatesTrouvees: 0 },
    };
    expect(analyserLecture(vide)).toMatchObject({ statut: 'erreur', code: 'aucunArticle' });
  });

  it('avertissements non bloquants conservés', () => {
    const doublon = lecture.lignes[0];
    if (doublon === undefined) throw new Error('exemple3 vide');
    const resultat = succes(
      analyserLecture({
        ...lecture,
        lignes: [...lecture.lignes, doublon],
        diagnostic: { ...lecture.diagnostic, nbDatesTrouvees: lecture.lignes.length + 1 },
      }),
    );
    expect(resultat.avertissements).toHaveLength(1);
    expect(resultat.avertissements[0]?.bloquante).toBe(false);
  });
});

describe('nbPagesSortie', () => {
  /** n lignes d'une même zone (casier « B01 »). */
  const zoneB = (n: number) => Array.from({ length: n }, () => ({ casier: 'B01' }));

  it.each([
    [0, 1],
    [38, 1],
    [40, 1],
    [41, 2],
    [646, 17],
  ])('une seule zone : %i lignes → %i pages', (lignes, pages) => {
    expect(nbPagesSortie(zoneB(lignes))).toBe(pages);
  });

  it.each([
    [38, 1],
    [39, 1],
    [40, 2],
    [240, 7],
    [646, 17],
  ])('une seule zone : %i lignes + Valeur des écarts → %i pages', (lignes, pages) => {
    expect(nbPagesSortie(zoneB(lignes), true)).toBe(pages);
  });

  it('une feuille par zone : 3 sans casier + 41 en B + 2 en Z → 1 + 2 + 1 = 4 pages', () => {
    const lignes = [
      ...Array.from({ length: 3 }, () => ({ casier: '' })),
      ...zoneB(41),
      { casier: 'Z01' },
      { casier: 'Z14/X' },
    ];
    expect(nbPagesSortie(lignes)).toBe(4);
    expect(nbPagesSortie(lignes, true)).toBe(4);
  });
});

describe('analyserLecture — récapitulatif', () => {
  const lecture = (): ResultatLecture =>
    lireAttendu<{ resultat: ResultatLecture }>('exemple2.json').resultat;

  it('exemple2 : 240 articles, site « SECLIN », Valeur des écarts lue, 12 pages (une zone par feuille)', () => {
    const resultat = succes(analyserLecture(lecture()));
    expect(resultat.recapitulatif).toMatchObject({
      nbArticles: 240,
      nbPages: 12,
      site: 'SECLIN',
      valeurEcartsCentimes: -412853,
    });
  });

  it('Valeur des écarts absente : null, pas de page supplémentaire', () => {
    // La dernière zone (Z) finit sur une feuille de 35 lignes : 12 pages avec ou sans valeur.
    const resultat = succes(analyserLecture({ ...lecture(), valeurEcartsCentimes: null }));
    expect(resultat.recapitulatif).toMatchObject({ nbPages: 12, valeurEcartsCentimes: null });
  });
});

describe('polices et génération', () => {
  it('polices téléchargées une seule fois (cache mémoire)', async () => {
    const telecharger = vi.fn(telechargerDisque);
    await chargerPolices(telecharger);
    await chargerPolices(telecharger);
    expect(telecharger.mock.calls.map(([url]) => url)).toEqual([
      URLS_POLICES.regular,
      URLS_POLICES.bold,
    ]);
  });

  it('un échec de téléchargement n’est pas mis en cache', async () => {
    await expect(
      chargerPolices(async () => Promise.reject(new Error('hors ligne'))),
    ).rejects.toThrow();
    await expect(chargerPolices(telechargerDisque)).resolves.toHaveProperty('regular');
  });

  it('génère le PDF de exemple3 avec le nom attendu', async () => {
    const lecture = lireAttendu<{ resultat: ResultatLecture }>('exemple3.json').resultat;
    const liste = await genererListe(lecture, {
      dateGeneration: new Date(2026, 10, 26, 14, 30),
      telecharger: telechargerDisque,
    });
    expect(liste.nomFichier).toBe('liste_de_comptage_CAMPING_CAR_DE_L_ODON.pdf');
    expect(liste.nbPages).toBe(4);
    expect(new TextDecoder().decode(liste.octets.subarray(0, 5))).toBe('%PDF-');
  });
});
