'use client';

import {
  genererListeN3,
  traiterFichiersN3,
  type ResultatTraitementN3,
} from '@/lib/app/traiterEcartsN3';
import { RAPPEL_CONDITIONS_N3 } from '@/lib/domain/filtreN3';
import { titreListeN3 } from '@/lib/domain/site';
import type { LigneComptageN3 } from '@/lib/domain/types';
import { formaterCentimes } from '@/lib/extraction/nombres';
import { Apercu, type ColonneApercu } from './Apercu';
import { Parcours, type ConfigParcours } from './Parcours';
import { piedValeurEcarts } from './ParcoursEcarts';

type DonneesN3 = Omit<
  Extract<ResultatTraitementN3, { statut: 'succes' }>,
  'statut' | 'avertissements'
>;

/** Colonnes du PDF N°3 (D3-07) ; Comptag (vide, complétée au stylo) est omise. */
const COLONNES: readonly ColonneApercu<LigneComptageN3>[] = [
  { intitule: 'Fournis.', valeur: (l) => l.fournisseur },
  { intitule: 'Constr.', valeur: (l) => l.constructeur, secondaire: true },
  { intitule: 'Référence', valeur: (l) => l.reference, accent: true },
  { intitule: 'Désignation', valeur: (l) => l.designation },
  { intitule: 'Casier', valeur: (l) => l.casier },
  {
    intitule: 'Mont. Ecart',
    // Vide dans DBS (PMP 0,00) → vide ici aussi, comme sur la liste imprimée (gros écarts).
    valeur: (l) =>
      l.montantEcartCentimes === null ? '' : formaterCentimes(l.montantEcartCentimes),
    numerique: true,
  },
];

const CONFIG: ConfigParcours<DonneesN3> = {
  outil: 'ecartsN2',
  traiter: traiterFichiersN3,
  depot: {
    invite: 'Glisser-déposer ici l’état « Ecarts d’inventaire » du 2ᵉ comptage',
    libelleFichier: 'Fichier PDF « Ecarts d’inventaire »',
  },
  titreSucces: 'Liste de comptage N°3 prête',
  libelleArticles: 'Articles retenus',
  rappel: `Conditions : ${RAPPEL_CONDITIONS_N3}.`,
  recapitulatif: (succes) => succes.recapitulatif,
  details: ({ recapitulatif }) => [
    {
      terme: 'Inventaire',
      valeur: recapitulatif.dateInventaire.replace(/^Inventaire du\s*/i, ''),
      testId: 'date-inventaire',
    },
    { terme: 'Site', valeur: recapitulatif.site, testId: 'site' },
    {
      terme: 'Écartés',
      valeur: String(recapitulatif.nbEcartes),
      testId: 'ecartes',
      numerique: true,
      tuile: 'filtre',
      apresArticles: true,
    },
    {
      // Somme des Mont. Ecart des articles retenus (calculée par l'outil, pas la valeur DBS).
      terme: 'Valeur des écarts',
      valeur: formaterCentimes(recapitulatif.valeurEcartsCentimes),
      testId: 'valeur-ecarts',
      numerique: true,
      tuile: 'valeur',
    },
  ],
  actions: ({ lecture }) => ({
    generer: () => genererListeN3(lecture, { dateGeneration: new Date() }),
    titreDocument: titreListeN3(lecture.entete),
    libelleTelecharger: 'Télécharger la liste de comptage N°3',
  }),
  apercu: ({ lignes, recapitulatif }) => (
    <Apercu
      lignes={lignes}
      colonnes={COLONNES}
      libelle="Aperçu de la liste de comptage N°3"
      legende="Articles retenus, triés comme sur la liste imprimée : sans casier en tête, puis par casier et référence."
      pied={piedValeurEcarts(recapitulatif.valeurEcartsCentimes)}
    />
  ),
};

/** Page 3 (demande 3) : écarts du 2ᵉ comptage → liste de comptage N°3 (articles filtrés). */
export function ParcoursEcartsN3() {
  return <Parcours config={CONFIG} />;
}
