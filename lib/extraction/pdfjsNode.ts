import { verifierModule, type ChargeurPdfjs } from './pdfjs';

/**
 * Chargeur Node (tests Vitest, scripts) : build legacy de pdf.js, qui embarque les
 * polyfills nécessaires et démarre son worker en interne (« fake worker »).
 * À ne pas importer depuis le code client.
 */
export const chargeurNode: ChargeurPdfjs = async () => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  return verifierModule(pdfjs);
};
