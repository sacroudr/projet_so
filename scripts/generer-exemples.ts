/**
 * Génère les listes de comptage des fixtures tests/fixtures/exemple{1,2,3}.pdf
 * dans ../sorties/ (créé au besoin).
 * Usage : npx tsx scripts/generer-exemples.ts
 *
 * La date de génération est FIXE (26/11/2026 à 14:30, heure locale) pour que les
 * sorties soient reproductibles d'une exécution à l'autre.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerPdf } from '../lib/extraction/chargerPdf';
import { lireEcarts } from '../lib/extraction/lireEcarts';
import { chargeurNode } from '../lib/extraction/pdfjsNode';
import { construireListeComptage } from '../lib/generation/genererListeComptage';

const racine = fileURLToPath(new URL('..', import.meta.url));
const dossierSorties = join(racine, '..', 'sorties');
const EXEMPLES = ['exemple1', 'exemple2', 'exemple3'] as const;
/** 26/11/2026 14:30, heure locale (mois 0-based). */
const DATE_GENERATION_EXEMPLES = new Date(2026, 10, 26, 14, 30);

const polices = {
  regular: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Regular.ttf'))),
  bold: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Bold.ttf'))),
};

mkdirSync(dossierSorties, { recursive: true });

for (const nom of EXEMPLES) {
  const donnees = new Uint8Array(readFileSync(join(racine, 'tests', 'fixtures', `${nom}.pdf`)));
  const resultat = lireEcarts(await chargerPdf(donnees, { chargeur: chargeurNode }));
  const liste = await construireListeComptage(resultat, {
    dateGeneration: DATE_GENERATION_EXEMPLES,
    polices,
  });
  const chemin = join(dossierSorties, `${nom} - ${liste.nomFichier}`);
  writeFileSync(chemin, liste.octets);
  const ko = (liste.octets.length / 1024).toFixed(0);
  console.log(
    `${nom} : ${liste.nbArticles} articles, ${liste.nbPages} page(s), ${ko} Ko -> ${chemin}`,
  );
}
