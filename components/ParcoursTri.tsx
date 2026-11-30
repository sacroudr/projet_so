'use client';

import {
  preparerListeTriee,
  traiterListeComptage,
  type ResultatTraitementTri,
} from '@/lib/app/traiterListe';
import { titreListeTriee } from '@/lib/domain/site';
import { formaterValeurTotal } from '@/lib/extraction/nombres';
import type { LigneListe, RangeeTotalListe } from '@/lib/domain/types';
import { Apercu, type ColonneApercu, type DispositionPied } from './Apercu';
import { Parcours, type ConfigParcours, type Detail } from './Parcours';

type DonneesTri = Omit<
  Extract<ResultatTraitementTri, { statut: 'succes' }>,
  'statut' | 'avertissements'
>;

/**
 * Colonnes de la liste triée (D2-04) : sans Qté théo. ; Comptag et PA tels que lus. La
 * dernière colonne garde l'intitulé de l'entrée (« PA » ou « PMP »).
 */
function colonnes(intitulePrix: string): readonly ColonneApercu<LigneListe>[] {
  return [
    { intitule: 'Fournis.', valeur: (l) => l.fournisseur },
    { intitule: 'Constr.', valeur: (l) => l.constructeur, secondaire: true },
    { intitule: 'Référence', valeur: (l) => l.reference, accent: true },
    { intitule: 'Désignation', valeur: (l) => l.designation },
    { intitule: 'Casier', valeur: (l) => l.casier },
    { intitule: 'Comptag', valeur: (l) => l.comptage, numerique: true },
    { intitule: intitulePrix, valeur: (l) => l.pa, numerique: true },
  ];
}

/** « Total valorisation » en pied de tableau, comme sous la dernière ligne de la liste imprimée. */
function piedTotal(total: RangeeTotalListe | null) {
  if (total === null) return undefined;
  return function Pied({ nbColonnes }: DispositionPied) {
    return (
      <tfoot data-testid="apercu-total-valorisation">
        <tr className="font-semibold text-fg">
          <th
            scope="row"
            colSpan={nbColonnes - 1}
            className="entete-tableau sticky bottom-0 border-t border-border-strong px-2.5 py-2.5 text-left"
          >
            {total.libelle}
          </th>
          <td className="entete-tableau sticky bottom-0 border-t border-border-strong px-2.5 py-2.5 text-right text-accent tabular-nums">
            {formaterValeurTotal(total.valeur)}
          </td>
        </tr>
      </tfoot>
    );
  };
}

const CONFIG: ConfigParcours<DonneesTri> = {
  outil: 'triListe',
  traiter: traiterListeComptage,
  depot: {
    invite: 'Glisser-déposer ici la « Liste de comptage »',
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
      details.push({
        terme: 'Comptage n°',
        valeur: recapitulatif.numeroListing,
        testId: 'listing',
        tuile: 'numero',
      });
    }
    if (recapitulatif.totalValorisation !== null) {
      details.push({
        terme: recapitulatif.totalValorisation.libelle,
        valeur: formaterValeurTotal(recapitulatif.totalValorisation.valeur),
        testId: 'total-valorisation',
        numerique: true,
        tuile: 'valeur',
      });
    }
    return details;
  },
  actions: ({ lecture }) => ({
    generer: () => preparerListeTriee(lecture, { dateGeneration: new Date() }),
    titreDocument: titreListeTriee(lecture.entete),
    libelleTelecharger: 'Télécharger la liste triée',
  }),
  apercu: ({ lignes, recapitulatif }) => (
    <Apercu
      lignes={lignes}
      colonnes={colonnes(recapitulatif.intitulePrix)}
      libelle="Aperçu de la liste triée"
      legende="Articles de la liste de comptage, triés comme sur la liste imprimée : sans casier en tête, puis par casier et référence."
      pied={piedTotal(recapitulatif.totalValorisation)}
    />
  ),
};

/** Page 2 (demande 2) : liste de comptage DBS → même liste triée par casier, sans Qté théo. */
export function ParcoursTri() {
  return <Parcours config={CONFIG} />;
}
