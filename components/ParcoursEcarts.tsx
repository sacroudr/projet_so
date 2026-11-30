'use client';

import {
  genererListe,
  traiterFichiers,
  type Recapitulatif,
  type ResultatTraitement,
} from '@/lib/app/traiterFichier';
import { titreListe } from '@/lib/domain/site';
import type { LigneComptage } from '@/lib/domain/types';
import { formaterCentimes } from '@/lib/extraction/nombres';
import { Apercu, type ColonneApercu, type DispositionPied } from './Apercu';
import { Parcours, type ConfigParcours, type Detail } from './Parcours';

type DonneesEcarts = Omit<
  Extract<ResultatTraitement, { statut: 'succes' }>,
  'statut' | 'avertissements'
>;

/** Colonnes du PDF (RG-04) ; Comptag (vide, complétée au stylo) est omise. */
const COLONNES: readonly ColonneApercu<LigneComptage>[] = [
  { intitule: 'Fournis.', valeur: (l) => l.fournisseur },
  { intitule: 'Constr.', valeur: (l) => l.constructeur, secondaire: true },
  { intitule: 'Référence', valeur: (l) => l.reference, accent: true },
  { intitule: 'Désignation', valeur: (l) => l.designation },
  { intitule: 'Casier', valeur: (l) => l.casier },
  { intitule: 'Qté compt', valeur: (l) => formaterCentimes(l.qteComptCentiemes), numerique: true },
  { intitule: 'PMP', valeur: (l) => formaterCentimes(l.pmpCentimes), numerique: true },
];
/** Le libellé « Valeur des écarts » commence sous cette colonne (comme sur la liste imprimée). */
const COLONNE_LIBELLE_TOTAL = 'Casier';

function dateAffichee(recapitulatif: Pick<Recapitulatif, 'dateInventaire'>): string {
  return recapitulatif.dateInventaire.replace(/^Inventaire du\s*/i, '');
}

/** « Valeur des écarts » en pied de tableau, comme sous la dernière ligne de la liste (RG-17). */
function piedValeurEcarts(valeurCentimes: number | null) {
  if (valeurCentimes === null) return undefined;
  return function Pied({ nbColonnes, rang }: DispositionPied) {
    const nbColonnesAvant = rang(COLONNE_LIBELLE_TOTAL);
    return (
      <tfoot data-testid="apercu-valeur-ecarts">
        <tr className="font-semibold text-fg">
          <td
            colSpan={nbColonnesAvant}
            className="entete-tableau sticky bottom-0 border-t border-border-strong"
          />
          <th
            scope="row"
            colSpan={nbColonnes - nbColonnesAvant - 1}
            className="entete-tableau sticky bottom-0 border-t border-border-strong px-2.5 py-2.5 text-left"
          >
            Valeur des écarts
          </th>
          <td className="entete-tableau sticky bottom-0 border-t border-border-strong px-2.5 py-2.5 text-right text-accent tabular-nums">
            {formaterCentimes(valeurCentimes)}
          </td>
        </tr>
      </tfoot>
    );
  };
}

const CONFIG: ConfigParcours<DonneesEcarts> = {
  outil: 'ecarts',
  traiter: traiterFichiers,
  depot: {
    invite: 'Glisser-déposer ici l’état « Ecarts d’inventaire »',
    libelleFichier: 'Fichier PDF « Ecarts d’inventaire »',
  },
  titreSucces: 'Liste de comptage prête',
  recapitulatif: (succes) => succes.recapitulatif,
  details: ({ recapitulatif }) => {
    const details: Detail[] = [
      { terme: 'Inventaire', valeur: dateAffichee(recapitulatif), testId: 'date-inventaire' },
      { terme: 'Site', valeur: recapitulatif.site, testId: 'site' },
    ];
    if (recapitulatif.valeurEcartsCentimes !== null) {
      details.push({
        terme: 'Valeur des écarts',
        valeur: formaterCentimes(recapitulatif.valeurEcartsCentimes),
        testId: 'valeur-ecarts',
        numerique: true,
        tuile: 'valeur',
      });
    }
    return details;
  },
  actions: ({ lecture }) => ({
    generer: () => genererListe(lecture, { dateGeneration: new Date() }),
    titreDocument: titreListe(lecture.entete),
    libelleTelecharger: 'Télécharger la liste de comptage',
  }),
  apercu: ({ lignes, recapitulatif }) => (
    <Apercu
      lignes={lignes}
      colonnes={COLONNES}
      libelle="Aperçu de la liste de comptage"
      legende="Articles à recompter, triés comme sur la liste imprimée : sans casier en tête, puis par casier et référence."
      pied={piedValeurEcarts(recapitulatif.valeurEcartsCentimes)}
    />
  ),
};

/** Page 1 (demande 1) : état « Ecarts d'inventaire » → liste des articles à recompter. */
export function ParcoursEcarts() {
  return <Parcours config={CONFIG} />;
}
