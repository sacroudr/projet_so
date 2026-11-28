'use client';

import { Fragment } from 'react';
import type { LigneComptage } from '@/lib/domain/types';
import { formaterCentimes } from '@/lib/extraction/nombres';
import { TABLEAU } from '@/lib/generation/gabarit';

export interface ApercuProps {
  /** Lignes triées (RG-09), dans l'ordre d'impression. */
  lignes: readonly LigneComptage[];
  /** « Valeur des écarts » de l'état, affichée sous le tableau comme sur la liste ; null : rien. */
  valeurEcartsCentimes: number | null;
}

const CELLULE = 'border-b border-slate-200 px-3 py-1.5 whitespace-pre';
const ENTETE = 'border-b border-slate-300 bg-slate-100 px-3 py-2 font-semibold text-slate-700';
/** N°, Fournis., Constr., Référence, Désignation, Casier, Qté compt, PMP. */
const NB_COLONNES = 8;
/** Colonnes avant le libellé « Valeur des écarts » (N° → Désignation), pour l'aligner sur Casier. */
const NB_COLONNES_AVANT_TOTAL = 5;

/**
 * Aperçu du tableau tel qu'il sera imprimé (US-08) : mêmes colonnes et même ordre que le PDF,
 * avec un repère à chaque changement de page, et la « Valeur des écarts » en pied de tableau.
 * Comptag (vide, complétée au stylo) est omise.
 * Les textes ne sont pas coupés ici : seule l'impression les coupe à la largeur de colonne (RG-05).
 */
export function Apercu({ lignes, valeurEcartsCentimes }: ApercuProps) {
  const parPage = TABLEAU.lignes.nombre;
  return (
    <div
      // Occupe la hauteur restante de l'écran (flex), au moins 18rem ; en-tête collant.
      className="min-h-72 flex-1 basis-0 overflow-auto rounded-md border border-slate-300 bg-white"
      tabIndex={0}
      role="region"
      aria-label="Aperçu de la liste de comptage"
    >
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">
          Articles à recompter, triés comme sur la liste imprimée : sans casier en tête, puis par
          casier et référence.
        </caption>
        <thead className="sticky top-0 z-10">
          <tr>
            <th scope="col" className={`${ENTETE} w-14 text-right`}>
              N°
            </th>
            <th scope="col" className={ENTETE}>
              Fournis.
            </th>
            <th scope="col" className={ENTETE}>
              Constr.
            </th>
            <th scope="col" className={ENTETE}>
              Référence
            </th>
            <th scope="col" className={ENTETE}>
              Désignation
            </th>
            <th scope="col" className={ENTETE}>
              Casier
            </th>
            <th scope="col" className={`${ENTETE} text-right`}>
              Qté compt
            </th>
            <th scope="col" className={`${ENTETE} text-right`}>
              PMP
            </th>
          </tr>
        </thead>
        <tbody>
          {lignes.map((ligne, index) => (
            <Fragment key={index}>
              {index > 0 && index % parPage === 0 && (
                <tr aria-hidden="true">
                  <td
                    colSpan={NB_COLONNES}
                    className="border-y border-slate-300 bg-slate-50 px-3 py-1 text-xs font-medium tracking-wide text-slate-600 uppercase"
                  >
                    Page {index / parPage + 1}
                  </td>
                </tr>
              )}
              <tr className="hover:bg-blue-50">
                <td className={`${CELLULE} text-right text-slate-500 tabular-nums`}>{index + 1}</td>
                <td className={CELLULE}>{ligne.fournisseur}</td>
                <td className={CELLULE}>{ligne.constructeur}</td>
                <td className={`${CELLULE} font-medium`}>{ligne.reference}</td>
                <td className={CELLULE}>{ligne.designation}</td>
                <td className={CELLULE}>{ligne.casier}</td>
                <td className={`${CELLULE} text-right tabular-nums`}>
                  {formaterCentimes(ligne.qteComptCentiemes)}
                </td>
                <td className={`${CELLULE} text-right tabular-nums`}>
                  {formaterCentimes(ligne.pmpCentimes)}
                </td>
              </tr>
            </Fragment>
          ))}
        </tbody>
        {valeurEcartsCentimes !== null && (
          <tfoot data-testid="apercu-valeur-ecarts">
            <tr className="font-semibold text-slate-900">
              <td colSpan={NB_COLONNES_AVANT_TOTAL} className="border-t border-slate-300" />
              <th
                scope="row"
                colSpan={NB_COLONNES - NB_COLONNES_AVANT_TOTAL - 1}
                className="border-t border-slate-300 bg-slate-50 px-3 py-2 text-left"
              >
                Valeur des écarts
              </th>
              <td className="border-t border-slate-300 bg-slate-50 px-3 py-2 text-right tabular-nums">
                {formaterCentimes(valeurEcartsCentimes)}
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
