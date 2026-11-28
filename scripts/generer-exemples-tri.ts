/**
 * Demande 2 : fabrique les listes de comptage NON TRIÉES à partir de tests/fixtures/modele.pdf
 * (mélange à graine fixe, gabarit DBS AVEC Qté théo.) et les trie avec l'outil.
 * Usage : npx tsx scripts/generer-exemples-tri.ts
 *
 * Écrit :
 *  - tests/fixtures/liste_melangee.pdf (1 094 lignes, 28 pages) et liste_melangee_2p.pdf
 *    (60 lignes, 2 pages) : entrées des tests unitaires et e2e ;
 *  - ../sorties/demande2/ : les mêmes entrées (entree_*.pdf) et les listes triées produites,
 *    sous leur nom de téléchargement réel (préfixe « 2p_ » pour la petite liste).
 * Date de génération FIXE (28/11/2026 à 14:30, heure locale) : sorties reproductibles.
 *
 * Aperçus de contrôle (page 1 et dernière page de la sortie) :
 *   npx tsx scripts/rendre-apercus.ts ../sorties/demande2/apercus \
 *     ../sorties/demande2/liste_de_comptage_triee_CAMPING_CAR_DE_L_ODON.pdf:1:triee-p1 \
 *     ../sorties/demande2/liste_de_comptage_triee_CAMPING_CAR_DE_L_ODON.pdf:last:triee-derniere \
 *     ../sorties/demande2/entree_liste_melangee.pdf:1:entree-p1
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerPdf } from '../lib/extraction/chargerPdf';
import { lireListeComptage } from '../lib/extraction/lireListeComptage';
import { chargeurNode } from '../lib/extraction/pdfjsNode';
import { construireListeTriee } from '../lib/generation/genererListeTriee';
import {
  fabriquerListeMelangee,
  fabriquerPetiteListeMelangee,
  lirePolices,
} from '../tests/unit/outils/fabriqueListe';

const racine = fileURLToPath(new URL('..', import.meta.url));
const dossierFixtures = join(racine, 'tests', 'fixtures');
const dossierSorties = join(racine, '..', 'sorties', 'demande2');
/** 28/11/2026 14:30, heure locale (mois 0-based). */
const DATE_GENERATION = new Date(2026, 10, 28, 14, 30);

const lire = async (octets: Uint8Array) =>
  lireListeComptage(await chargerPdf(octets, { chargeur: chargeurNode }));

mkdirSync(dossierSorties, { recursive: true });
const modele = await lire(new Uint8Array(readFileSync(join(dossierFixtures, 'modele.pdf'))));
const polices = lirePolices();

const jeux = [
  { fixture: 'liste_melangee.pdf', prefixe: '', liste: await fabriquerListeMelangee(modele) },
  {
    fixture: 'liste_melangee_2p.pdf',
    prefixe: '2p_',
    liste: await fabriquerPetiteListeMelangee(modele),
  },
];

for (const { fixture, prefixe, liste } of jeux) {
  writeFileSync(join(dossierFixtures, fixture), liste.octets);
  writeFileSync(join(dossierSorties, `entree_${fixture}`), liste.octets);
  const triee = await construireListeTriee(await lire(liste.octets), {
    dateGeneration: DATE_GENERATION,
    polices,
  });
  const chemin = join(dossierSorties, `${prefixe}${triee.nomFichier}`);
  writeFileSync(chemin, triee.octets);
  console.log(
    `${fixture} : ${liste.lignes.length} lignes en entrée -> ${triee.nbArticles} articles, ` +
      `${triee.nbPages} page(s), ${(triee.octets.length / 1024).toFixed(0)} Ko -> ${chemin}`,
  );
}
