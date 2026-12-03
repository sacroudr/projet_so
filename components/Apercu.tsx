'use client';

import { Fragment, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { REQUETE_ECRAN_ETROIT } from '@/lib/app/ecrans';
import { libelleZone } from '@/lib/domain/zone';
import { paginerParZone } from '@/lib/generation/pagination';

/** Une colonne de l'aperçu : intitulé, valeur affichée, alignement. */
export interface ColonneApercu<L> {
  intitule: string;
  valeur: (ligne: L) => string;
  /** Aligné à droite, chiffres tabulaires. */
  numerique?: boolean;
  /** Mis en avant (Référence). */
  accent?: boolean;
  /** Colonne secondaire : masquée de l'aperçu sur écran étroit (le PDF, lui, la garde). */
  secondaire?: boolean;
}

/** Colonnes réellement affichées, transmises au pied pour qu'il aligne ses cellules. */
export interface DispositionPied {
  /** Nombre de colonnes affichées (N° compris s'il est affiché). */
  nbColonnes: number;
  /** Nombre de colonnes affichées avant la colonne de cet intitulé. */
  rang: (intitule: string) => number;
}

/** Ce dont l'aperçu a besoin d'une ligne : son casier, qui donne sa zone (feuille). */
export interface LigneApercu {
  casier: string;
}

export interface ApercuProps<L extends LigneApercu> {
  /** Lignes triées, dans l'ordre d'impression. */
  lignes: readonly L[];
  colonnes: readonly ColonneApercu<L>[];
  /** Nom accessible de la région défilante. */
  libelle: string;
  /** Légende du tableau (lecteurs d'écran). */
  legende: string;
  /** Pied de tableau facultatif (ex. « Valeur des écarts »), aligné sur les colonnes affichées. */
  pied?: (disposition: DispositionPied) => ReactNode;
}

const INTITULE_NUMERO = 'N°';
const CELLULE = 'border-b border-border px-2.5 py-[7px] whitespace-pre etroit:px-2';
const ENTETE =
  'entete-tableau border-b border-border-strong px-2.5 py-2.5 text-xs font-semibold tracking-[0.02em] whitespace-nowrap text-fg-muted etroit:px-2';

function abonnerEcranEtroit(surChangement: () => void): () => void {
  const requete = window.matchMedia(REQUETE_ECRAN_ETROIT);
  requete.addEventListener('change', surChangement);
  return () => requete.removeEventListener('change', surChangement);
}

/**
 * Écran étroit (< 1104 px) : les colonnes secondaires ne sont pas rendues du tout (plutôt que
 * masquées en CSS), pour que les colSpan du pied restent justes. L'aperçu n'existe qu'après un
 * dépôt de fichier : jamais rendu côté serveur, la valeur serveur n'est qu'un repli.
 */
function useEcranEtroit(): boolean {
  return useSyncExternalStore(
    abonnerEcranEtroit,
    () => window.matchMedia(REQUETE_ECRAN_ETROIT).matches,
    () => false,
  );
}

/**
 * Repères de page : index de la 1re ligne de chaque feuille → « Page 3 · Zone B ». Même
 * pagination que le PDF (paginerParZone) : une zone par feuille, 40 lignes au plus.
 */
function reperesDePage(lignes: readonly LigneApercu[]): ReadonlyMap<number, string> {
  const indexees = lignes.map((ligne, index) => ({ casier: ligne.casier, index }));
  const reperes = new Map<number, string>();
  paginerParZone(indexees).forEach(({ zone, lignes: lignesPage }, rang) => {
    const premiere = lignesPage[0];
    if (premiere === undefined || zone === null) return;
    reperes.set(premiere.index, `Page ${rang + 1} · ${libelleZone(zone)}`);
  });
  return reperes;
}

/**
 * Aperçu du tableau tel qu'il sera imprimé (US-08) : mêmes colonnes et même ordre que le PDF,
 * précédées d'un N°, avec un repère au début de chaque feuille (numéro et zone). Sur écran
 * étroit, le N° et les colonnes secondaires sont omis (le PDF n'est pas concerné).
 * Les textes ne sont pas coupés ici : seule l'impression les coupe à la largeur de colonne (RG-05).
 */
export function Apercu<L extends LigneApercu>({
  lignes,
  colonnes: toutesColonnes,
  libelle,
  legende,
  pied,
}: ApercuProps<L>) {
  const reperes = useMemo(() => reperesDePage(lignes), [lignes]);
  const etroit = useEcranEtroit();
  // Sur écran étroit : ni N° ni colonnes secondaires (Constr.), pour garder Qté/PMP visibles.
  const afficherNumero = !etroit;
  const colonnes = etroit ? toutesColonnes.filter((c) => c.secondaire !== true) : toutesColonnes;
  const intitulesAffiches = [
    ...(afficherNumero ? [INTITULE_NUMERO] : []),
    ...colonnes.map((c) => c.intitule),
  ];
  const nbColonnes = intitulesAffiches.length;
  const disposition: DispositionPied = {
    nbColonnes,
    rang: (intitule) => intitulesAffiches.indexOf(intitule),
  };
  return (
    <div
      className={[
        // Page entière défilante (ecran-bas) : la carte ne défile pas (overflow clip ne crée pas
        // de conteneur de défilement), l'en-tête colle sous la navbar.
        'verre overflow-clip',
        // Coque d'application (ecran-haut) : occupe la hauteur restante, au moins 18rem, et
        // défile elle-même, en-tête collant en haut de la carte.
        'ecran-haut:min-h-72 ecran-haut:flex-1 ecran-haut:basis-0 ecran-haut:overflow-auto',
      ].join(' ')}
      tabIndex={0}
      role="region"
      aria-label={libelle}
    >
      <table className="w-full border-separate border-spacing-0 text-left text-sm">
        <caption className="sr-only">{legende}</caption>
        <thead className="sticky top-(--hauteur-navbar) z-10 ecran-haut:top-0">
          <tr>
            {afficherNumero && (
              <th scope="col" className={`${ENTETE} w-14 text-right`}>
                {INTITULE_NUMERO}
              </th>
            )}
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
          {lignes.map((ligne, index) => {
            const repere = reperes.get(index);
            return (
              <Fragment key={index}>
                {repere !== undefined && (
                  <tr aria-hidden="true" data-testid="repere-page">
                    <td
                      colSpan={nbColonnes}
                      className="border-b border-border-strong bg-accent-glow/30 px-3 py-1.5 text-xs font-semibold tracking-[0.08em] text-accent uppercase"
                    >
                      {repere}
                    </td>
                  </tr>
                )}
                <tr className="transition-colors duration-150 hover:bg-surface-strong">
                  {afficherNumero && (
                    <td className={`${CELLULE} text-right text-fg-subtle tabular-nums`}>
                      {index + 1}
                    </td>
                  )}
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
            );
          })}
        </tbody>
        {pied?.(disposition)}
      </table>
    </div>
  );
}
