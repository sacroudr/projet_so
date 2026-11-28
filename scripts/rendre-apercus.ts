/**
 * Rend des pages PDF en PNG pour la vérification visuelle (pdf.js legacy + @napi-rs/canvas).
 * Usage : npx tsx scripts/rendre-apercus.ts <sortie-dossier> <fichier.pdf>:<page|last>[:nom] …
 * Exemple : npx tsx scripts/rendre-apercus.ts ../sorties/apercus tests/fixtures/modele.pdf:1:modele-p1
 *
 * Aperçus de contrôle des listes générées (après scripts/generer-exemples.ts) :
 *   npx tsx scripts/rendre-apercus.ts ../sorties/apercus \
 *     ../sorties/liste_de_comptage_CAMPING_CAR_DE_L_ODON.pdf:1:exemple3-p1 \
 *     ../sorties/liste_de_comptage_AMIENS_DURY.pdf:1:exemple1-p1 \
 *     ../sorties/liste_de_comptage_AMIENS_DURY.pdf:last:exemple1-derniere \
 *     ../sorties/liste_de_comptage_SECLIN.pdf:last:exemple2-derniere
 */
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createRequire } from 'node:module';
import { createCanvas } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

/** 2 = 144 dpi : lisible pour une comparaison de mise en page. */
const ECHELLE = 2;
const require = createRequire(import.meta.url);
/** Polices standard (Helvetica non intégrée du modèle DBS). */
const URL_POLICES_STANDARD = join(
  require.resolve('pdfjs-dist/package.json'),
  '..',
  'standard_fonts/',
);

const [dossier, ...demandes] = process.argv.slice(2);
if (dossier === undefined || demandes.length === 0) {
  console.error('Usage : npx tsx scripts/rendre-apercus.ts <dossier> <pdf>:<page|last>[:nom] …');
  process.exit(1);
}
mkdirSync(dossier, { recursive: true });

for (const demande of demandes) {
  const [fichier = '', pageDemandee = '1', nom] = demande.split(':');
  const tache = getDocument({
    data: new Uint8Array(readFileSync(fichier)),
    standardFontDataUrl: URL_POLICES_STANDARD,
    verbosity: 0,
  });
  const document = await tache.promise;
  const numero = pageDemandee === 'last' ? document.numPages : Number(pageDemandee);
  const page = await document.getPage(numero);
  const viewport = page.getViewport({ scale: ECHELLE });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  // pdf.js attend un HTMLCanvasElement ; le canevas @napi-rs en implémente l'API 2D utile.
  await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
  const sortie = join(dossier, `${nom ?? `${basename(fichier, '.pdf')}-p${numero}`}.png`);
  writeFileSync(sortie, canvas.toBuffer('image/png'));
  console.log(`${fichier} p.${numero}/${document.numPages} -> ${sortie}`);
  await tache.destroy();
}
