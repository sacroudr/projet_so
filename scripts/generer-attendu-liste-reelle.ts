/**
 * Demande 2 : fichier d'or tests/attendus/liste_reelle.json, à partir du premier VRAI export
 * DBS non trié fourni par la cliente (tests/fixtures/liste_reelle_non_triee.pdf, site SECLIN,
 * 2 pages, 75 articles, colonne « PMP », filtres vides, rangée « Total valorisation »).
 * Usage : npx tsx scripts/generer-attendu-liste-reelle.ts
 *
 * Le fichier produit doit être VÉRIFIÉ à la main contre le PDF avant d'être accepté (fait le
 * 28/11/2026 : 75 lignes relues) : il fige la lecture et l'ordre de tri de ce fichier pour les
 * tests de non-régression (tests/unit/listeReelle.test.ts).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyserListe } from '../lib/app/traiterListe';
import { chargerPdf } from '../lib/extraction/chargerPdf';
import { lireListeComptage } from '../lib/extraction/lireListeComptage';
import { chargeurNode } from '../lib/extraction/pdfjsNode';
import { controlerListe } from '../lib/validation/controlesListe';

const racine = fileURLToPath(new URL('..', import.meta.url));
const SOURCE = 'tests/fixtures/liste_reelle_non_triee.pdf';

const donnees = new Uint8Array(readFileSync(join(racine, SOURCE)));
const lecture = lireListeComptage(await chargerPdf(donnees, { chargeur: chargeurNode }));
const analyse = analyserListe(lecture);
if (analyse.statut !== 'succes') {
  throw new Error(`Liste réelle non triable : ${JSON.stringify(analyse)}`);
}

const attendu = {
  source: SOURCE,
  resume: {
    nbLignes: lecture.lignes.length,
    nbLignesParPage: [1, 2].map((page) => lecture.lignes.filter((l) => l.page === page).length),
    nbSansCasier: analyse.recapitulatif.nbSansCasier,
    nbPagesSortie: analyse.recapitulatif.nbPages,
    controles: controlerListe(lecture),
  },
  /** Ordre de la liste triée : « casier | référence », rang par rang. */
  ordreTrie: analyse.lignes.map((l) => `${l.casier} | ${l.reference}`),
  resultat: lecture,
};
const chemin = join(racine, 'tests', 'attendus', 'liste_reelle.json');
writeFileSync(chemin, `${JSON.stringify(attendu, null, 2)}\n`, 'utf8');
console.log(
  `${SOURCE} : ${lecture.lignes.length} lignes, ${lecture.anomalies.length} anomalie(s), ` +
    `${attendu.resume.controles.length} contrôle(s) en échec -> ${chemin}`,
);
