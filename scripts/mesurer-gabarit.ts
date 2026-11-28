/**
 * Mesure les coordonnées du modèle tests/fixtures/modele.pdf (architecture.md §6).
 *
 * Usage : npx tsx scripts/mesurer-gabarit.ts [chemin.pdf] [pages…]
 *   - par défaut : tests/fixtures/modele.pdf, pages 1, 2, 3 et la dernière ;
 *   - écrit la sortie brute dans scripts/mesures-modele.json ;
 *   - affiche sur la sortie standard un résumé (page 1) et la cohérence inter-pages.
 *
 * Toutes les coordonnées sont en points PDF, origine en bas à gauche
 * (repère de pdf-lib), après application de la matrice courante (CTM).
 *
 * Le chargement pdf.js est volontairement dupliqué ici (build legacy Node)
 * plutôt que partagé avec lib/extraction : ce script est un outil de mesure
 * hors application.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/types/src/display/api';

/** Codes des sous-opérations d'un chemin (DrawOPS de pdf.js ≥ 5, non exporté). */
const DRAW_OPS = { moveTo: 0, lineTo: 1, curveTo: 2, quadraticCurveTo: 3, closePath: 4 } as const;
/** Nombre de coordonnées consommées par chaque sous-opération. */
const ARITE_DRAW_OPS: Record<number, number> = { 0: 2, 1: 2, 2: 6, 3: 4, 4: 0 };
/** Arrondi des mesures (centième de point : bien en deçà de la précision visuelle). */
const PRECISION = 100;
const FICHIER_SORTIE = join(process.cwd(), 'scripts', 'mesures-modele.json');

type Matrice = [number, number, number, number, number, number];
type Point = { x: number; y: number };

interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface Trace {
  /** Opération de peinture : stroke, fill, fillStroke, endPath… */
  peinture: string;
  epaisseurTrait: number;
  /** Boîte englobante après CTM. */
  boite: { x: number; y: number; largeur: number; hauteur: number };
  /** Vrai si le chemin est un rectangle axial fermé (opérateur `re`). */
  estRectangle: boolean;
  segments: Segment[];
}

interface Texte {
  texte: string;
  x: number;
  y: number;
  largeur: number;
  taille: number;
  police: string;
  gras: boolean;
}

interface MesuresPage {
  numero: number;
  largeur: number;
  hauteur: number;
  traces: Trace[];
  textes: Texte[];
}

const arrondir = (v: number): number => Math.round(v * PRECISION) / PRECISION;

function multiplier(m: Matrice, n: Matrice): Matrice {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

function appliquer(m: Matrice, x: number, y: number): Point {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

/** Nom lisible d'une opération de peinture (clé inverse de OPS). */
function nomOperation(code: number): string {
  const entree = Object.entries(OPS).find(([, valeur]) => valeur === code);
  return entree ? entree[0] : `op${code}`;
}

/** Découpe les données DrawOPS d'un constructPath en sous-chemins de points. */
function decouperChemin(
  donnees: ArrayLike<number>,
  ctm: Matrice,
): { segments: Segment[]; points: Point[]; ferme: boolean } {
  const segments: Segment[] = [];
  const points: Point[] = [];
  let courant: Point | null = null;
  let debut: Point | null = null;
  let ferme = false;
  let i = 0;
  while (i < donnees.length) {
    const op = donnees[i++] ?? -1;
    const arite = ARITE_DRAW_OPS[op];
    if (arite === undefined) throw new Error(`Sous-opération de chemin inconnue : ${op}`);
    const coords = Array.from({ length: arite }, (_, k) => donnees[i + k] ?? 0);
    i += arite;
    if (op === DRAW_OPS.closePath) {
      if (courant && debut)
        segments.push({ x1: courant.x, y1: courant.y, x2: debut.x, y2: debut.y });
      courant = debut;
      ferme = true;
      continue;
    }
    // Pour les courbes, seul le point final compte (le modèle n'en contient pas).
    const cible = appliquer(ctm, coords[arite - 2] ?? 0, coords[arite - 1] ?? 0);
    points.push(cible);
    if (op === DRAW_OPS.moveTo) {
      debut = cible;
    } else if (courant) {
      segments.push({ x1: courant.x, y1: courant.y, x2: cible.x, y2: cible.y });
    }
    courant = cible;
  }
  return { segments, points, ferme };
}

function estRectangleAxial(segments: Segment[], ferme: boolean): boolean {
  return (
    ferme &&
    segments.length === 4 &&
    segments.every((s) => Math.abs(s.x1 - s.x2) < 1e-6 || Math.abs(s.y1 - s.y2) < 1e-6)
  );
}

/** Parcourt la liste d'opérateurs en suivant la CTM et l'épaisseur de trait. */
async function mesurerTraces(page: PDFPageProxy): Promise<Trace[]> {
  const liste = await page.getOperatorList();
  const traces: Trace[] = [];
  const pile: { ctm: Matrice; epaisseur: number }[] = [];
  let ctm: Matrice = [1, 0, 0, 1, 0, 0];
  let epaisseur = 1;

  liste.fnArray.forEach((fn, index) => {
    const args: unknown[] = liste.argsArray[index] ?? [];
    switch (fn) {
      case OPS.save:
        pile.push({ ctm, epaisseur });
        break;
      case OPS.restore: {
        const etat = pile.pop();
        if (etat) ({ ctm, epaisseur } = etat);
        break;
      }
      case OPS.transform:
        ctm = multiplier(ctm, args as Matrice);
        break;
      case OPS.setLineWidth:
        epaisseur = Number(args[0]);
        break;
      case OPS.constructPath: {
        // Format pdf.js ≥ 5 : [opérationDePeinture, [Float32Array DrawOPS], minMax]
        const [peinture, [donnees]] = args as [number, [ArrayLike<number> | null]];
        if (!donnees) break;
        const { segments, points, ferme } = decouperChemin(donnees, ctm);
        // DBS enchaîne des moveTo « à vide » avant chaque cellule : la boîte
        // englobante se calcule sur les seuls segments tracés quand il y en a.
        const extremites =
          segments.length > 0
            ? segments.flatMap((s) => [
                { x: s.x1, y: s.y1 },
                { x: s.x2, y: s.y2 },
              ])
            : points;
        if (extremites.length === 0) break;
        const xs = extremites.map((p) => p.x);
        const ys = extremites.map((p) => p.y);
        const xMin = Math.min(...xs);
        const yMin = Math.min(...ys);
        // L'épaisseur effective tient compte de l'échelle de la CTM.
        const echelle = Math.sqrt(Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2]));
        traces.push({
          peinture: nomOperation(peinture),
          epaisseurTrait: arrondir(epaisseur * echelle),
          boite: {
            x: arrondir(xMin),
            y: arrondir(yMin),
            largeur: arrondir(Math.max(...xs) - xMin),
            hauteur: arrondir(Math.max(...ys) - yMin),
          },
          estRectangle: estRectangleAxial(segments, ferme),
          segments: segments.map((s) => ({
            x1: arrondir(s.x1),
            y1: arrondir(s.y1),
            x2: arrondir(s.x2),
            y2: arrondir(s.y2),
          })),
        });
        break;
      }
      default:
        break;
    }
  });
  return traces;
}

/** Nom PostScript de la police (ex. « ABCDEF+Arial-BoldMT ») via les objets communs. */
function nomPolice(page: PDFPageProxy, idPolice: string): string {
  try {
    const police = page.commonObjs.get(idPolice) as { name?: string } | undefined;
    return police?.name ?? idPolice;
  } catch {
    return idPolice;
  }
}

async function mesurerTextes(page: PDFPageProxy): Promise<Texte[]> {
  const contenu = await page.getTextContent();
  const textes: Texte[] = [];
  for (const item of contenu.items) {
    if (!('str' in item) || item.str.trim() === '') continue;
    const [a, b, , , e, f] = item.transform as Matrice;
    const police = nomPolice(page, item.fontName);
    textes.push({
      texte: item.str,
      x: arrondir(e),
      y: arrondir(f),
      largeur: arrondir(item.width),
      taille: arrondir(Math.hypot(a, b)),
      police,
      gras: /bold|black|heavy/i.test(police),
    });
  }
  return textes;
}

async function mesurerPage(document: PDFDocumentProxy, numero: number): Promise<MesuresPage> {
  const page = await document.getPage(numero);
  const [, , largeur, hauteur] = page.view;
  // La liste d'opérateurs charge les polices dans commonObjs : à faire avant les textes.
  const traces = await mesurerTraces(page);
  const textes = await mesurerTextes(page);
  return { numero, largeur: largeur ?? 0, hauteur: hauteur ?? 0, traces, textes };
}

/** Signature géométrique d'une page (hors contenu variable) pour comparer les pages. */
function signatureTraces(page: MesuresPage): string {
  return page.traces
    .map(
      (t) =>
        `${t.peinture}:${t.epaisseurTrait}:${t.boite.x},${t.boite.y},${t.boite.largeur},${t.boite.hauteur}`,
    )
    .join('|');
}

async function principal(): Promise<void> {
  const [cheminArg, ...pagesArg] = process.argv.slice(2);
  const chemin = cheminArg ?? join(process.cwd(), 'tests', 'fixtures', 'modele.pdf');
  if (!existsSync(chemin)) throw new Error(`Modèle introuvable : ${chemin}`);

  const chargement = getDocument({
    data: new Uint8Array(readFileSync(chemin)),
    useSystemFonts: false,
    // Indispensable pour que commonObjs expose le nom PostScript des polices.
    fontExtraProperties: true,
    verbosity: 0,
  });
  const document = await chargement.promise;

  const demandees = pagesArg.length > 0 ? pagesArg.map(Number) : [1, 2, 3, document.numPages];
  const numeros = [...new Set(demandees)].filter(
    (n) => Number.isInteger(n) && n >= 1 && n <= document.numPages,
  );

  const pages: MesuresPage[] = [];
  for (const numero of numeros) pages.push(await mesurerPage(document, numero));

  const reference = pages[0];
  if (!reference) throw new Error('Aucune page mesurée');
  const coherence = pages.map((p) => ({
    page: p.numero,
    nombreTraces: p.traces.length,
    nombreTextes: p.textes.length,
    tracesIdentiquesPage1: signatureTraces(p) === signatureTraces(reference),
  }));

  const sortie = { source: chemin, nombrePages: document.numPages, coherence, pages };
  writeFileSync(FICHIER_SORTIE, `${JSON.stringify(sortie, null, 2)}\n`);
  await chargement.destroy();

  console.log(`Mesures écrites dans ${FICHIER_SORTIE}`);
  console.log(
    `Page 1 : ${reference.largeur} × ${reference.hauteur} pt, ${reference.traces.length} tracés, ${reference.textes.length} textes`,
  );
  console.table(coherence);
}

principal().catch((erreur: unknown) => {
  console.error(erreur instanceof Error ? erreur.message : erreur);
  process.exit(1);
});
