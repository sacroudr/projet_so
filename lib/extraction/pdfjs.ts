/**
 * Petite abstraction au-dessus de pdf.js : seule la façon de charger le module diffère
 * entre le navigateur (build moderne + worker servi par le site) et Node (build legacy,
 * « fake worker » chargé en interne, utilisé par les tests et les scripts).
 * Le reste du code ne dépend que des types structurels ci-dessous.
 *
 * Sécurité (architecture.md §8) : l'option `isEvalSupported: false` demandée par
 * l'architecture n'existe plus dans pdfjs-dist 6.x — pdf.js n'y compile plus aucune police
 * ni fonction PDF via `eval` / `new Function`, il n'y a donc plus rien à désactiver.
 * Le chargement reste confiné au worker servi par le site (CSP worker-src 'self').
 */

/** Sous-ensemble de l'API pdf.js utilisé par l'extraction. */
export interface PagePdfjs {
  /** Boîte de la page [x0, y0, x1, y1] en points PDF. */
  readonly view: readonly number[];
  getTextContent(options?: { disableNormalization?: boolean }): Promise<{ items: unknown[] }>;
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[] }>;
  cleanup(): boolean | void;
}

export interface DocumentPdfjs {
  readonly numPages: number;
  getPage(numero: number): Promise<PagePdfjs>;
}

export interface ParametresOuverture {
  data: Uint8Array;
  verbosity: number;
  disableFontFace: boolean;
  /** Pixels maximum d'une image décodée ; 0 = aucune image décodée (-1 = sans limite). */
  maxImageSize: number;
  enableXfa: boolean;
  /** WebAssembly des décodeurs d'images (inutile : aucune image n'est décodée). */
  useWasm: boolean;
}

export interface ModulePdfjs {
  getDocument(parametres: ParametresOuverture): {
    promise: Promise<DocumentPdfjs>;
    /** Libère le document et le worker (PDFDocumentLoadingTask.destroy). */
    destroy(): Promise<void>;
  };
  OPS: { save: number; restore: number; transform: number; constructPath: number };
}

/** Fournit le module pdf.js prêt à l'emploi (worker configuré). */
export type ChargeurPdfjs = () => Promise<ModulePdfjs>;

/** Worker copié dans public/ par scripts/copier-worker.mjs (CSP worker-src 'self'). */
export const URL_WORKER_PDFJS = '/pdf.worker.min.mjs';

/** Chargeur navigateur : import dynamique du build moderne, worker servi par le site. */
export const chargeurNavigateur: ChargeurPdfjs = async () => {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = URL_WORKER_PDFJS;
  return verifierModule(pdfjs);
};

/** Vérification statique : le module pdf.js réel doit satisfaire `ModulePdfjs`. */
export function verifierModule(module: ModulePdfjs): ModulePdfjs {
  return module;
}
