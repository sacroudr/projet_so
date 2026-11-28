/**
 * Tests des correctifs de l'audit de sécurité (lot L4, securi-bot) :
 * garde-fous contre les PDF malveillants (pages, complexité, délai, images),
 * plafond d'espaces reconstituées, en-têtes HTTP et règles ESLint anti-XSS.
 */
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { traiterFichiers } from '@/lib/app/traiterFichier';
import { ErreurLecture } from '@/lib/erreurs';
import {
  chargerPdf,
  ELEMENTS_TEXTE_MAX_PAR_PAGE,
  ELEMENTS_TEXTE_MAX_TOTAL,
  OPERATEURS_MAX_PAR_PAGE,
  PAGES_MAX,
} from '@/lib/extraction/chargerPdf';
import type { Colonne } from '@/lib/extraction/colonnes';
import { ESPACES_MAX, regrouperLignes } from '@/lib/extraction/lignes';
import type {
  ChargeurPdfjs,
  DocumentPdfjs,
  ModulePdfjs,
  PagePdfjs,
  ParametresOuverture,
} from '@/lib/extraction/pdfjs';
import { chargeurNode } from '@/lib/extraction/pdfjsNode';
import { MESSAGES, type CodeMessage } from '@/lib/messages';
import { construireCsp, construireEnTetes } from '@/next.config';
import { lireFixture } from './outils/fixtures';

const racineProjet = fileURLToPath(new URL('../../', import.meta.url));
const ENTETE_PDF = new TextEncoder().encode('%PDF-1.7 factice');
const OPS = { save: 1, restore: 2, transform: 3, constructPath: 4 };

async function attendreErreur(action: () => unknown, code: CodeMessage): Promise<void> {
  let erreur: unknown;
  try {
    await action();
  } catch (e) {
    erreur = e;
  }
  expect(erreur).toBeInstanceOf(ErreurLecture);
  expect((erreur as ErreurLecture).code).toBe(code);
  expect((erreur as ErreurLecture).message).toBe(MESSAGES[code]);
}

/** Page pdf.js factice : `nbItems` morceaux de texte, `nbOperateurs` opérateurs. */
function pageFactice(nbItems: number, nbOperateurs = 0): PagePdfjs {
  return {
    view: [0, 0, 842, 595],
    getTextContent: async () => ({
      items: Array.from({ length: nbItems }, () => ({
        str: 'x',
        transform: [7, 0, 0, 7, 10, 10],
        width: 3,
      })),
    }),
    getOperatorList: async () => ({
      fnArray: new Array<number>(nbOperateurs).fill(0),
      argsArray: new Array<unknown>(nbOperateurs).fill(null),
    }),
    cleanup: () => true,
  };
}

/** Module pdf.js factice : contrôle total du document renvoyé, espionne getDocument/destroy. */
function moduleFactice(document: Promise<DocumentPdfjs>) {
  const destroy = vi.fn(async () => undefined);
  const getDocument = vi.fn((_parametres: ParametresOuverture) => {
    // Rejet éventuel consommé ici pour ne pas le signaler comme non géré.
    document.catch(() => undefined);
    return { promise: document, destroy };
  });
  const pdfjs: ModulePdfjs = { getDocument, OPS };
  const chargeur: ChargeurPdfjs = async () => pdfjs;
  return { chargeur, getDocument, destroy };
}

function documentFactice(numPages: number, page: (numero: number) => Promise<PagePdfjs>) {
  const getPage = vi.fn(page);
  return { document: { numPages, getPage } satisfies DocumentPdfjs, getPage };
}

async function pdfDePages(nbPages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const police = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= nbPages; i++) {
    doc.addPage([842, 595]).drawText(`Page ${i}`, { x: 50, y: 500, size: 10, font: police });
  }
  return doc.save();
}

describe('garde-fou : nombre de pages', () => {
  it(`refuse un PDF de plus de ${PAGES_MAX} pages sans lire aucune page`, async () => {
    const { document, getPage } = documentFactice(PAGES_MAX + 1, async () => pageFactice(1));
    const { chargeur, destroy } = moduleFactice(Promise.resolve(document));
    await attendreErreur(() => chargerPdf(ENTETE_PDF, { chargeur }), 'tropDePages');
    expect(getPage).not.toHaveBeenCalled();
    expect(destroy).toHaveBeenCalled();
  });

  it(`vrai PDF de ${PAGES_MAX + 1} pages (pdf.js) → tropDePages`, async () => {
    await attendreErreur(
      async () => chargerPdf(await pdfDePages(PAGES_MAX + 1), { chargeur: chargeurNode }),
      'tropDePages',
    );
  }, 30_000);

  it(`vrai PDF de exactement ${PAGES_MAX} pages (pdf.js) : accepté`, async () => {
    const pages = await chargerPdf(await pdfDePages(PAGES_MAX), { chargeur: chargeurNode });
    expect(pages).toHaveLength(PAGES_MAX);
  }, 60_000);

  it('le message cite la limite', () => {
    expect(MESSAGES.tropDePages).toContain(String(PAGES_MAX));
  });

  it('exemple1 (23 pages dont 6 ignorées) reste accepté de bout en bout', async () => {
    const octets = lireFixture('exemple1.pdf');
    const fichier = {
      name: 'exemple1.pdf',
      size: octets.length,
      arrayBuffer: async () => octets.slice().buffer,
    };
    const resultat = await traiterFichiers([fichier], { chargeur: chargeurNode });
    expect(resultat.statut).toBe('succes');
  }, 30_000);
});

describe('garde-fou : complexité', () => {
  it('trop de morceaux de texte sur une page → tropComplexe', async () => {
    const { document } = documentFactice(1, async () =>
      pageFactice(ELEMENTS_TEXTE_MAX_PAR_PAGE + 1),
    );
    const { chargeur } = moduleFactice(Promise.resolve(document));
    await attendreErreur(() => chargerPdf(ENTETE_PDF, { chargeur }), 'tropComplexe');
  });

  it('trop de morceaux de texte sur l’ensemble du document → tropComplexe', async () => {
    const nbPages = Math.ceil(ELEMENTS_TEXTE_MAX_TOTAL / ELEMENTS_TEXTE_MAX_PAR_PAGE) + 1;
    const { document, getPage } = documentFactice(nbPages, async () =>
      pageFactice(ELEMENTS_TEXTE_MAX_PAR_PAGE),
    );
    const { chargeur } = moduleFactice(Promise.resolve(document));
    await attendreErreur(() => chargerPdf(ENTETE_PDF, { chargeur }), 'tropComplexe');
    expect(getPage.mock.calls.length).toBeLessThan(nbPages);
  });

  it('trop d’opérateurs de dessin sur une page → tropComplexe', async () => {
    const { document } = documentFactice(1, async () =>
      pageFactice(1, OPERATEURS_MAX_PAR_PAGE + 1),
    );
    const { chargeur } = moduleFactice(Promise.resolve(document));
    await attendreErreur(() => chargerPdf(ENTETE_PDF, { chargeur }), 'tropComplexe');
  });

  it('pdf.js est ouvert sans décodage d’images, sans XFA ni WebAssembly', async () => {
    const { document } = documentFactice(1, async () => pageFactice(1));
    const { chargeur, getDocument } = moduleFactice(Promise.resolve(document));
    await chargerPdf(ENTETE_PDF, { chargeur });
    expect(getDocument).toHaveBeenCalledWith(
      expect.objectContaining({ maxImageSize: 0, enableXfa: false, useWasm: false }),
    );
  });
});

describe('garde-fou : délai maximal', () => {
  it('page qui ne se termine jamais → delaiDepasse, worker détruit, plus de progression', async () => {
    const surPageLue = vi.fn();
    const { document } = documentFactice(3, (numero) =>
      numero === 1 ? Promise.resolve(pageFactice(1)) : new Promise<PagePdfjs>(() => undefined),
    );
    const { chargeur, destroy } = moduleFactice(Promise.resolve(document));
    await attendreErreur(
      () => chargerPdf(ENTETE_PDF, { chargeur, delaiMaxMs: 50, surPageLue }),
      'delaiDepasse',
    );
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(surPageLue).toHaveBeenCalledTimes(1);
  });

  it('ouverture du document qui ne se termine jamais → delaiDepasse', async () => {
    const { chargeur, destroy } = moduleFactice(new Promise<DocumentPdfjs>(() => undefined));
    await attendreErreur(
      () => chargerPdf(ENTETE_PDF, { chargeur, delaiMaxMs: 50 }),
      'delaiDepasse',
    );
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('traiterFichiers renvoie le message de délai dépassé (jamais d’écran sans message)', async () => {
    const { chargeur } = moduleFactice(new Promise<DocumentPdfjs>(() => undefined));
    vi.useFakeTimers();
    try {
      const fichier = {
        name: 'lent.pdf',
        size: ENTETE_PDF.length,
        arrayBuffer: async () => ENTETE_PDF.slice().buffer,
      };
      const promesse = traiterFichiers([fichier], { chargeur });
      await vi.advanceTimersByTimeAsync(60_001);
      await expect(promesse).resolves.toEqual({
        statut: 'erreur',
        code: 'delaiDepasse',
        message: MESSAGES.delaiDepasse,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('plafond d’espaces reconstituées (allocation mémoire)', () => {
  const designation: Colonne = {
    nom: 'designation',
    xDebut: 0,
    xFin: 800,
    alignement: 'gauche',
  };

  it('corps de police minuscule : au plus ESPACES_MAX espaces entre deux morceaux', () => {
    // Sans plafond : 700 pt / (0,278 × 1e-6 pt) ≈ 2,5 milliards d'espaces (RangeError ou
    // centaines de Mo) produits par deux morceaux de texte de quelques octets.
    const [ligne] = regrouperLignes(
      [
        { texte: 'A', x: 10, y: 100, largeur: 5, hauteur: 7 },
        { texte: 'B', x: 715, y: 100, largeur: 5, hauteur: 1e-6 },
      ],
      [designation],
    );
    expect(ligne?.cellules.designation).toBe(`A${' '.repeat(ESPACES_MAX)}B`);
  });

  it('espaces de tête également plafonnés', () => {
    const lignes = regrouperLignes(
      [
        { texte: 'A', x: 1, y: 100, largeur: 5, hauteur: 7 },
        { texte: 'B', x: 700, y: 200, largeur: 5, hauteur: 1e-6 },
      ],
      [designation],
    );
    expect(lignes[1]?.cellules.designation).toBe(`${' '.repeat(ESPACES_MAX)}B`);
  });

  it('décalage normal DBS (≈ 4 espaces) inchangé', () => {
    const [ligne] = regrouperLignes(
      [
        { texte: '1', x: 10, y: 100, largeur: 3.9, hauteur: 7 },
        { texte: 'MANIVELLES', x: 10 + 3.9 + 4 * 0.278 * 7, y: 100, largeur: 40, hauteur: 7 },
      ],
      [designation],
    );
    expect(ligne?.cellules.designation).toBe('1    MANIVELLES');
  });
});

describe('en-têtes HTTP de sécurité', () => {
  const directives = (csp: string) =>
    new Map(
      csp.split(';').map((d) => {
        const [nom = '', ...valeurs] = d.trim().split(/\s+/);
        return [nom, valeurs] as const;
      }),
    );

  it('CSP de production : ni unsafe-eval, ni ws:, ni blob: pour les workers', () => {
    const csp = directives(construireCsp(false));
    expect(csp.get('script-src')).not.toContain("'unsafe-eval'");
    expect(csp.get('connect-src')).toEqual(["'self'"]);
    expect(csp.get('worker-src')).toEqual(["'self'"]);
    expect(csp.get('default-src')).toEqual(["'self'"]);
    expect(csp.get('object-src')).toEqual(["'none'"]);
    expect(csp.get('frame-ancestors')).toEqual(["'none'"]);
    expect(csp.get('base-uri')).toEqual(["'self'"]);
    expect(csp.get('form-action')).toEqual(["'self'"]);
    // Aucune origine tierce autorisée, nulle part.
    expect(construireCsp(false)).not.toMatch(/https?:|\*/);
  });

  it('CSP de développement : unsafe-eval et ws: seulement là', () => {
    const csp = directives(construireCsp(true));
    expect(csp.get('script-src')).toContain("'unsafe-eval'");
    expect(csp.get('connect-src')).toContain('ws:');
  });

  it('HSTS en production uniquement ; nosniff, no-referrer, DENY partout', () => {
    const prod = new Map(construireEnTetes(false).map((e) => [e.key, e.value]));
    const dev = new Map(construireEnTetes(true).map((e) => [e.key, e.value]));
    expect(prod.get('Strict-Transport-Security')).toMatch(/max-age=\d{8,}/);
    expect(dev.has('Strict-Transport-Security')).toBe(false);
    for (const enTetes of [prod, dev]) {
      expect(enTetes.get('X-Content-Type-Options')).toBe('nosniff');
      expect(enTetes.get('Referrer-Policy')).toBe('no-referrer');
      expect(enTetes.get('X-Frame-Options')).toBe('DENY');
      expect(enTetes.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
    }
  });
});

describe('règles ESLint anti-XSS (contre-mesure de script-src unsafe-inline)', () => {
  const eslint = new ESLint({ cwd: racineProjet });
  const regles = async (code: string, fichier = 'components/Essai.tsx') => {
    const [resultat] = await eslint.lintText(code, { filePath: `${racineProjet}${fichier}` });
    return (resultat?.messages ?? []).map((m) => m.ruleId);
  };

  it.each([
    ['innerHTML', 'export function f(e: HTMLElement, t: string) { e.innerHTML = t; }\n'],
    [
      'insertAdjacentHTML',
      "export function f(e: HTMLElement, t: string) { e.insertAdjacentHTML('beforeend', t); }\n",
    ],
    ['document.write', 'export function f(t: string) { document.write(t); }\n'],
    ['new Function', "export const f = new Function('return 1');\n"],
  ])(
    '%s est refusé',
    async (_nom, code) => {
      const ids = await regles(code, 'lib/essai.ts');
      expect(
        ids.some((id) => id !== null && /no-restricted-properties|no-new-func|no-eval/.test(id)),
      ).toBe(true);
    },
    30_000,
  );

  it('dangerouslySetInnerHTML est refusé', async () => {
    const ids = await regles(
      'export function C({ t }: { t: string }) { return <div dangerouslySetInnerHTML={{ __html: t }} />; }\n',
    );
    expect(ids).toContain('react/no-danger');
  }, 30_000);
});
