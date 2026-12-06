/**
 * Demande 4 — écrit le classeur d'exemple du contrôle du stock (exports réels de Caen-Verson,
 * tests/fixtures/stock/) dans ../sorties/demande4/, sous son nom de téléchargement réel.
 * Date de contrôle FIXE (06/12/2026 à 14:30, heure locale) : sortie reproductible.
 *   npx tsx scripts/generer-exemple-controle-stock.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  affecter,
  ajouterFichiers,
  DEPOT_VIDE,
  lancerControle,
  lireFichierExport,
  type FichierReconnu,
} from '../lib/app/traiterControleStock';
import { genererClasseurControle } from '../lib/generation/classeurControleStock';

const racine = fileURLToPath(new URL('..', import.meta.url));
const dossierFixtures = join(racine, 'tests', 'fixtures', 'stock');
const dossierSorties = join(racine, '..', 'sorties', 'demande4');
const NOMS = [
  'stock_initial_pmp.xlsx',
  'ecarts_pmp.xlsx',
  'stock_final_pmp.xlsx',
  'stock_initial_pa.xlsx',
  'stock_final_pa.xlsx',
];

const fichiers: FichierReconnu[] = [];
for (const nom of NOMS) {
  const octets = new Uint8Array(readFileSync(join(dossierFixtures, nom)));
  const lecture = await lireFichierExport({
    name: nom,
    size: octets.length,
    arrayBuffer: async () => octets.slice().buffer as ArrayBuffer,
  });
  if (lecture.statut !== 'reconnu') throw new Error(`${nom} : ${lecture.refus.message}`);
  fichiers.push(lecture.fichier);
}
const controle = lancerControle(affecter(ajouterFichiers(DEPOT_VIDE, fichiers).depot).emplacements);
const octets = genererClasseurControle(controle, { dateGeneration: new Date(2026, 11, 6, 14, 30) });
mkdirSync(dossierSorties, { recursive: true });
const chemin = join(dossierSorties, controle.nomFichier);
writeFileSync(chemin, octets);
const { equation, anomalies } = controle.resultat;
console.log(
  `${chemin} : ${octets.length} octets · différence ${equation.difference.qte / 100} / ${equation.difference.valeur / 100} € · ${anomalies.length} anomalies`,
);
