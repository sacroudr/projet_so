'use client';

import { Fragment, type ReactNode } from 'react';
import { TABLEAU } from '@/lib/generation/gabarit';

/** Une colonne de l'aperçu : intitulé, valeur affichée, alignement. */
export interface ColonneApercu<L> {
  intitule: string;
  valeur: (ligne: L) => string;
  /** Aligné à droite, chiffres tabulaires. */
  numerique?: boolean;
  /** Mis en avant (Référence). */
  accent?: boolean;
}

export interface ApercuProps<L> {
  /** Lignes triées, dans l'ordre d'impression. */
  lignes: readonly L[];
  colonnes: readonly ColonneApercu<L>[];
  /** Nom accessible de la région défilante. */
  libelle: string;
  /** Légende du tableau (lecteurs d'écran). */
  legende: string;
  /** Pied de tableau facultatif (ex. « Valeur des écarts »), reçoit le nombre total de colonnes. */
  pied?: (nbColonnes: number) => ReactNode;
}

const CELLULE = 'border-b border-border px-2.5 py-[7px] whitespace-pre';
const ENTETE =
  'entete-tableau border-b border-border-strong px-2.5 py-2.5 text-xs font-semibold tracking-[0.02em] whitespace-nowrap text-fg-muted';

/**
 * Aperçu du tableau tel qu'il sera imprimé (US-08) : mêmes colonnes et même ordre que le PDF,
 * précédées d'un N°, avec un repère à chaque changement de page.
 * Les textes ne sont pas coupés ici : seule l'impression les coupe à la largeur de colonne (RG-05).
 */
export function Apercu<L>({ lignes, colonnes, libelle, legende, pied }: ApercuProps<L>) {
  const parPage = TABLEAU.lignes.nombre;
  // N° + colonnes.
  const nbColonnes = colonnes.length + 1;
  return (
    <div
      // Occupe la hauteur restante de l'écran (flex), au moins 18rem ; en-tête collant.
      className="verre min-h-72 flex-1 basis-0 overflow-auto"
      tabIndex={0}
      role="region"
      aria-label={libelle}
    >
      <table className="w-full border-separate border-spacing-0 text-left text-sm">
        <caption className="sr-only">{legende}</caption>
        <thead className="sticky top-0 z-10">
          <tr>
            <th scope="col" className={`${ENTETE} w-14 text-right`}>
              N°
            </th>
            {colonnes.map((colonne) => (
              <th
                key={colonne.intitule}
                scope="col"
                className={colonne.numerique ? `${ENTETE} text-right` : ENTETE}
              >
                {colonne.intitule}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((ligne, index) => (
            <Fragment key={index}>
              {index > 0 && index % parPage === 0 && (
                <tr aria-hidden="true">
                  <td
                    colSpan={nbColonnes}
                    className="border-b border-border-strong bg-accent-glow/30 px-3 py-1.5 text-xs font-semibold tracking-[0.08em] text-accent uppercase"
                  >
                    Page {index / parPage + 1}
                  </td>
                </tr>
              )}
              <tr className="transition-colors duration-150 hover:bg-surface-strong">
                <td className={`${CELLULE} text-right text-fg-subtle tabular-nums`}>{index + 1}</td>
                {colonnes.map((colonne) => (
                  <td
                    key={colonne.intitule}
                    className={[
                      CELLULE,
                      colonne.numerique ? 'text-right tabular-nums' : '',
                      colonne.accent ? 'font-medium text-fg' : 'text-fg/85',
                    ].join(' ')}
                  >
                    {colonne.valeur(ligne)}
                  </td>
                ))}
              </tr>
            </Fragment>
          ))}
        </tbody>
        {pied?.(nbColonnes)}
      </table>
    </div>
  );
}
