/**
 * Demande 3 : génère les listes de comptage N°3 des fixtures tests/fixtures/exemple{1,2,3}.pdf
 * dans ../sorties/demande3/ (créé au besoin), sous leur nom de téléchargement réel
 * (`liste_de_comptage_N3_<SITE>.pdf`), puis leurs aperçus PNG (page 1 et dernière page) dans
 * ../sorties/demande3/apercus/ (`<exemple>-p1.png`, `<exemple>-derniere.png`).
 * Usage : npx tsx scripts/generer-exemples-n3.ts
 *
 * Date de génération FIXE (30/11/2026 à 14:30, heure locale) : sorties reproductibles.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerPdf } from '../lib/extraction/chargerPdf';
import { lireEcarts } from '../lib/extraction/lireEcarts';
import { chargeurNode } from '../lib/extraction/pdfjsNode';
import { construireListeComptageN3 } from '../lib/generation/genererListeComptageN3';

const racine = fileURLToPath(new URL('..', import.meta.url));
const dossierSorties = join(racine, '..', 'sorties', 'demande3');
const EXEMPLES = ['exemple1', 'exemple2', 'exemple3'] as const;
/** 30/11/2026 14:30, heure locale (mois 0-based). */
const DATE_GENERATION_EXEMPLES = new Date(2026, 10, 30, 14, 30);

const polices = {
  regular: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Regular.ttf'))),
  bold: new Uint8Array(readFileSync(join(racine, 'public', 'fonts', 'Arimo-Bold.ttf'))),
};

mkdirSync(dossierSorties, { recursive: true });
const apercus: string[] = [];
for (const nom of EXEMPLES) {
  const donnees = new Uint8Array(readFileSync(join(racine, 'tests', 'fixtures', `${nom}.pdf`)));
  const lecture = lireEcarts(await chargerPdf(donnees, { chargeur: chargeurNode }));
  const liste = await construireListeComptageN3(lecture, {
    dateGeneration: DATE_GENERATION_EXEMPLES,
    polices,
  });
  const chemin = join(dossierSorties, liste.nomFichier);
  writeFileSync(chemin, liste.octets);
  apercus.push(`${chemin}:1:${nom}-p1`, `${chemin}:last:${nom}-derniere`);
  const ko = (liste.octets.length / 1024).toFixed(0);
  console.log(
    `${nom} : ${lecture.lignes.length} → ${liste.nbArticles} retenus, ${liste.nbEcartes} écartés, ` +
      `${liste.nbPages} page(s), ${ko} Ko -> ${chemin}`,
  );
}

execFileSync(
  'npx',
  [
    'tsx',
    join(racine, 'scripts', 'rendre-apercus.ts'),
    join(dossierSorties, 'apercus'),
    ...apercus,
  ],
  { stdio: 'inherit' },
);
