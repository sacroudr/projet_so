/**
 * Génère les fichiers d'or tests/attendus/exemple{1,2,3}.json à partir des fixtures.
 * Usage : npx tsx scripts/generer-attendus.ts
 * Les fichiers produits doivent être VÉRIFIÉS à la main contre les PDF avant d'être
 * acceptés : ils figent le comportement de l'extraction pour les tests de non-régression.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerPdf } from '../lib/extraction/chargerPdf';
import { lireEcarts } from '../lib/extraction/lireEcarts';
import { chargeurNode } from '../lib/extraction/pdfjsNode';
import { controler, sommeMontants } from '../lib/validation/controles';

const racine = fileURLToPath(new URL('..', import.meta.url));
const EXEMPLES = ['exemple1', 'exemple2', 'exemple3'] as const;

for (const nom of EXEMPLES) {
  const donnees = new Uint8Array(readFileSync(join(racine, 'tests', 'fixtures', `${nom}.pdf`)));
  const resultat = lireEcarts(await chargerPdf(donnees, { chargeur: chargeurNode }));
  const controles = controler(resultat);
  const attendu = {
    source: `tests/fixtures/${nom}.pdf`,
    resume: {
      nbLignes: resultat.lignes.length,
      nbSansLocalisation: resultat.lignes.filter((l) => l.localisation === '').length,
      sommeMontantsCentimes: sommeMontants(resultat.lignes),
      valeurEcartsCentimes: resultat.valeurEcartsCentimes,
      controles,
    },
    resultat,
  };
  const chemin = join(racine, 'tests', 'attendus', `${nom}.json`);
  writeFileSync(chemin, `${JSON.stringify(attendu, null, 2)}\n`, 'utf8');
  console.log(
    `${nom} : ${resultat.lignes.length} lignes, ${controles.length} anomalie(s) de contrôle -> ${chemin}`,
  );
}
