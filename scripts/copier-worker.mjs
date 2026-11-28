// Copie le worker pdf.js depuis node_modules vers public/ afin qu'il soit servi
// par le site lui-même (CSP worker-src 'self', aucun CDN). Exécuté en postinstall,
// predev et prebuild. Le fichier copié est ignoré par git.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

let source;
try {
  source = join(dirname(require.resolve('pdfjs-dist/package.json')), 'build', 'pdf.worker.min.mjs');
} catch {
  console.error('[copier-worker] pdfjs-dist introuvable : lancez « npm install ».');
  process.exit(1);
}

if (!existsSync(source)) {
  console.error(`[copier-worker] Fichier absent : ${source}`);
  process.exit(1);
}

const dossierCible = join(racine, 'public');
mkdirSync(dossierCible, { recursive: true });
const cible = join(dossierCible, 'pdf.worker.min.mjs');
copyFileSync(source, cible);
console.log(`[copier-worker] ${source} -> ${cible}`);
