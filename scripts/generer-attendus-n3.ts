/**
 * Demande 3 : génère le fichier d'or tests/attendus/n3.json (filtre N°3 sur exemple{1,2,3}).
 * Usage : npx tsx scripts/generer-attendus-n3.ts
 * Le fichier produit doit être VÉRIFIÉ contre demande3-requirements.md §3 (seuil 100 € du
 * 03/12/2026 : 193 / 81 / 2 retenus, 453 / 159 / 36 écartés) avant d'être accepté : il fige ensuite le filtre,
 * le tri et les textes imprimés (Qté compt, Mont. Ecart) pour la non-régression.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { estRetenuN3, preparerLignesN3 } from '../lib/domain/filtreN3';
import { nomFichierListeN3 } from '../lib/domain/site';
import { chargerPdf } from '../lib/extraction/chargerPdf';
import { lireEcarts } from '../lib/extraction/lireEcarts';
import { formaterCentimes } from '../lib/extraction/nombres';
import { chargeurNode } from '../lib/extraction/pdfjsNode';
import { libelleZone } from '../lib/domain/zone';
import { paginerParZone } from '../lib/generation/pagination';

const racine = fileURLToPath(new URL('..', import.meta.url));
const EXEMPLES = ['exemple1', 'exemple2', 'exemple3'] as const;
const montant = (centimes: number | null): string =>
  centimes === null ? '' : formaterCentimes(centimes);

const attendus: Record<string, unknown> = {};
for (const nom of EXEMPLES) {
  const donnees = new Uint8Array(readFileSync(join(racine, 'tests', 'fixtures', `${nom}.pdf`)));
  const lecture = lireEcarts(await chargerPdf(donnees, { chargeur: chargeurNode }));
  const { lignes, nbEcartees } = preparerLignesN3(lecture.lignes);
  attendus[nom] = {
    source: `tests/fixtures/${nom}.pdf`,
    nomFichier: nomFichierListeN3(lecture.entete),
    nbArticlesEtat: lecture.lignes.length,
    nbRetenus: lignes.length,
    nbEcartes: nbEcartees,
    nbSansCasier: lignes.filter((l) => l.casier.trim() === '').length,
    // Une zone par feuille (03/12/2026) : « Zone B : 16 lignes », une entrée par feuille.
    nbPages: paginerParZone(lignes).length,
    pages: paginerParZone(lignes).map(
      ({ zone, lignes: l }) => `${zone === null ? '' : libelleZone(zone)} : ${l.length}`,
    ),
    ecartes: lecture.lignes
      .filter((l) => !estRetenuN3(l))
      .map((l) => ({
        reference: l.reference,
        ecart: formaterCentimes(l.ecartCentiemes),
        montantEcart: montant(l.montantEcartCentimes),
      })),
    // Lignes imprimées, dans l'ordre : référence | casier | Mont. Ecart (plus de Qté compt depuis le 01/12/2026).
    lignes: lignes.map((l) => `${l.reference} | ${l.casier} | ${montant(l.montantEcartCentimes)}`),
  };
  console.log(
    `${nom} : ${lecture.lignes.length} → ${lignes.length} retenus, ${nbEcartees} écartés`,
  );
}
const chemin = join(racine, 'tests', 'attendus', 'n3.json');
writeFileSync(chemin, `${JSON.stringify(attendus, null, 2)}\n`, 'utf8');
console.log(`-> ${chemin}`);
