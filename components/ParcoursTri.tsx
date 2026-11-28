'use client';

import {
  preparerListeTriee,
  traiterListeComptage,
  type ResultatTraitementTri,
} from '@/lib/app/traiterListe';
import { titreListeTriee } from '@/lib/domain/site';
import type { LigneListe } from '@/lib/domain/types';
import { Apercu, type ColonneApercu } from './Apercu';
import { Parcours, type ConfigParcours, type Detail } from './Parcours';

type DonneesTri = Omit<
  Extract<ResultatTraitementTri, { statut: 'succes' }>,
  'statut' | 'avertissements'
>;

/** Colonnes de la liste triée (D2-04) : sans Qté théo. ; Comptag et PA tels que lus. */
const COLONNES: readonly ColonneApercu<LigneListe>[] = [
  { intitule: 'Fournis.', valeur: (l) => l.fournisseur },
  { intitule: 'Constr.', valeur: (l) => l.constructeur },
  { intitule: 'Référence', valeur: (l) => l.reference, accent: true },
  { intitule: 'Désignation', valeur: (l) => l.designation },
  { intitule: 'Casier', valeur: (l) => l.casier },
  { intitule: 'Comptag', valeur: (l) => l.comptage, numerique: true },
  { intitule: 'PA', valeur: (l) => l.pa, numerique: true },
];

const CONFIG: ConfigParcours<DonneesTri> = {
  traiter: traiterListeComptage,
  depot: {
    invite: 'Glissez-déposez ici la « Liste de comptage »',
    libelleFichier: 'Fichier PDF « Liste de comptage »',
  },
  titreSucces: 'Liste triée prête',
  recapitulatif: (succes) => succes.recapitulatif,
  details: ({ recapitulatif }) => {
    const details: Detail[] = [
      {
        terme: 'Inventaire',
        valeur: recapitulatif.dateInventaire.replace(/^Inventaire du\s*/i, ''),
        testId: 'date-inventaire',
      },
      { terme: 'Site', valeur: recapitulatif.site, testId: 'site' },
    ];
    if (recapitulatif.numeroListing !== '') {
      details.push({ terme: 'Listing n°', valeur: recapitulatif.numeroListing, testId: 'listing' });
    }
    return details;
  },
  actions: ({ lecture }) => ({
    generer: () => preparerListeTriee(lecture, { dateGeneration: new Date() }),
    titreDocument: titreListeTriee(lecture.entete),
    libelleTelecharger: 'Télécharger la liste triée',
  }),
  apercu: ({ lignes }) => (
    <Apercu
      lignes={lignes}
      colonnes={COLONNES}
      libelle="Aperçu de la liste triée"
      legende="Articles de la liste de comptage, triés comme sur la liste imprimée : sans casier en tête, puis par casier et référence."
    />
  ),
};

/** Page 2 (demande 2) : liste de comptage DBS → même liste triée par casier, sans Qté théo. */
export function ParcoursTri() {
  return <Parcours config={CONFIG} />;
}
