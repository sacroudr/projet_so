import { ErreurLecture } from '../erreurs';
import { MESSAGES, type CodeMessage } from '../messages';
import { extraireTraits, normaliserElements, type PageTexte } from './elementsTexte';
import {
  chargeurNavigateur,
  type ChargeurPdfjs,
  type DocumentPdfjs,
  type ModulePdfjs,
} from './pdfjs';

/** Taille maximale acceptée (requirements.md §7). */
export const TAILLE_MAX_OCTETS = 10 * 1024 * 1024;
const SIGNATURE_PDF = '%PDF-';
/** VerbosityLevel.ERRORS de pdf.js : pas d'avertissements dans la console. */
const VERBOSITE_ERREURS = 0;

/*
 * Garde-fous contre les PDF malveillants ou aberrants (déni de service du navigateur,
 * architecture.md §8). Les états DBS réels sont très en dessous : 23 pages, ~1 000 morceaux
 * de texte et ~21 000 opérateurs par page au plus sur les 3 exemples (mesuré le 28/11/2026).
 */
/** Nombre maximal de pages lues (refus avant toute lecture de page). */
export const PAGES_MAX = 200;
/** Morceaux de texte pdf.js par page (≈ 20 × un état DBS). */
export const ELEMENTS_TEXTE_MAX_PAR_PAGE = 20_000;
/** Morceaux de texte pour tout le document (≈ 200 pages DBS pleines). */
export const ELEMENTS_TEXTE_MAX_TOTAL = 250_000;
/** Opérateurs de dessin par page (≈ 25 × un état DBS). */
export const OPERATEURS_MAX_PAR_PAGE = 500_000;
/** Durée maximale d'ouverture + lecture ; au-delà, le worker pdf.js est arrêté. */
export const DELAI_MAX_MS = 60_000;
/**
 * Aucune image n'est décodée (pdf.js `maxImageSize`, en pixels) : seuls le texte et les traits
 * sont lus. Supprime la surface d'attaque des décodeurs d'images (JPX, JBIG2, CCITT…) et les
 * bombes de décompression logées dans des images.
 */
const PIXELS_IMAGE_MAX = 0;

function erreur(code: CodeMessage): ErreurLecture {
  return new ErreurLecture(code, MESSAGES[code]);
}

/** Contrôle de la signature `%PDF-` et de la taille (≤ 10 Mo). */
export function verifierFichier(donnees: Uint8Array): void {
  if (donnees.length === 0) throw erreur('videOuCorrompu');
  if (donnees.length > TAILLE_MAX_OCTETS) throw erreur('tropVolumineux');
  const entete = String.fromCharCode(...donnees.subarray(0, SIGNATURE_PDF.length));
  if (entete !== SIGNATURE_PDF) throw erreur('pasUnPdf');
}

/** Aucun texte sur aucune page : PDF scanné (pas d'OCR, refus explicite). */
export function verifierTextePresent(pages: readonly PageTexte[]): void {
  if (!pages.some((page) => page.elements.length > 0)) throw erreur('pdfScanne');
}

/** Traduit une erreur d'ouverture pdf.js en erreur métier. */
function traduireErreurOuverture(cause: unknown): ErreurLecture {
  const nom = cause instanceof Error ? cause.name : '';
  return erreur(nom === 'PasswordException' ? 'protege' : 'videOuCorrompu');
}

export interface OptionsChargement {
  /** Chargeur pdf.js ; par défaut celui du navigateur. Les tests passent `chargeurNode`. */
  chargeur?: ChargeurPdfjs;
  /** Appelé après la lecture de chaque page (indicateur de progression de l'interface). */
  surPageLue?: (numero: number, total: number) => void;
  /** Délai maximal en millisecondes (défaut DELAI_MAX_MS) ; réduit par les tests. */
  delaiMaxMs?: number;
}

type TachePdfjs = ReturnType<ModulePdfjs['getDocument']>;

/** Lit toutes les pages ; `abandonne()` devient vrai quand le délai est dépassé. */
async function lireDocument(
  tache: TachePdfjs,
  pdfjs: ModulePdfjs,
  options: OptionsChargement,
  abandonne: () => boolean,
): Promise<PageTexte[]> {
  let document: DocumentPdfjs;
  try {
    document = await tache.promise;
  } catch (cause) {
    throw traduireErreurOuverture(cause);
  }

  try {
    if (document.numPages < 1) throw erreur('videOuCorrompu');
    if (document.numPages > PAGES_MAX) throw erreur('tropDePages');
    const pages: PageTexte[] = [];
    let elementsLus = 0;
    for (let numero = 1; numero <= document.numPages; numero++) {
      if (abandonne()) throw erreur('delaiDepasse');
      const page = await document.getPage(numero);
      const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = page.view;
      const hauteur = y1 - y0;
      const origine = { x: x0, y: y0 };
      // disableNormalization : textes conservés tels quels (pas de NFKC sur ligatures, etc.).
      const contenu = await page.getTextContent({ disableNormalization: true });
      elementsLus += contenu.items.length;
      if (
        contenu.items.length > ELEMENTS_TEXTE_MAX_PAR_PAGE ||
        elementsLus > ELEMENTS_TEXTE_MAX_TOTAL
      ) {
        throw erreur('tropComplexe');
      }
      if (abandonne()) throw erreur('delaiDepasse');
      const operateurs = await page.getOperatorList();
      if (operateurs.fnArray.length > OPERATEURS_MAX_PAR_PAGE) throw erreur('tropComplexe');
      pages.push({
        numero,
        largeur: x1 - x0,
        hauteur,
        elements: normaliserElements(contenu.items, hauteur, origine),
        traits: extraireTraits(
          operateurs.fnArray,
          operateurs.argsArray,
          pdfjs.OPS,
          hauteur,
          origine,
        ),
      });
      page.cleanup();
      if (abandonne()) throw erreur('delaiDepasse');
      options.surPageLue?.(numero, document.numPages);
    }
    verifierTextePresent(pages);
    return pages;
  } catch (cause) {
    if (cause instanceof ErreurLecture) throw cause;
    throw erreur('videOuCorrompu');
  }
}

/**
 * Charge un PDF avec pdf.js (import dynamique, worker /pdf.worker.min.mjs ; pdf.js 6
 * n'évalue plus de code, voir pdfjs.ts) et renvoie le texte positionné et les traits de chaque page.
 * Lève ErreurLecture : pasUnPdf, tropVolumineux, videOuCorrompu, protege, pdfScanne,
 * tropDePages, tropComplexe, delaiDepasse.
 */
export async function chargerPdf(
  donnees: Uint8Array,
  options: OptionsChargement = {},
): Promise<PageTexte[]> {
  verifierFichier(donnees);
  const pdfjs = await (options.chargeur ?? chargeurNavigateur)();

  const tache = pdfjs.getDocument({
    // Copie : pdf.js transfère (détache) le tampon vers son worker.
    data: donnees.slice(),
    verbosity: VERBOSITE_ERREURS,
    disableFontFace: true,
    maxImageSize: PIXELS_IMAGE_MAX,
    enableXfa: false,
    useWasm: false,
  });

  let abandonne = false;
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const expiration = new Promise<never>((_, rejeter) => {
    minuteur = setTimeout(() => {
      abandonne = true;
      rejeter(erreur('delaiDepasse'));
    }, options.delaiMaxMs ?? DELAI_MAX_MS);
  });
  const lecture = lireDocument(tache, pdfjs, options, () => abandonne);
  // Après expiration, la lecture finit en erreur (worker détruit) : rejet volontairement ignoré.
  lecture.catch(() => undefined);

  try {
    return await Promise.race([lecture, expiration]);
  } finally {
    clearTimeout(minuteur);
    // Libère le document et arrête le worker, y compris s'il est bloqué sur une page.
    await tache.destroy().catch(() => undefined);
  }
}
