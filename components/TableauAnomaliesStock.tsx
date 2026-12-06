'use client';

import { Fragment, useId, useMemo, useState, type ReactNode, type RefObject } from 'react';
import {
  CAUSES,
  CODES_CAUSES,
  type ArticleControle,
  type CodeCause,
  type ResultatControleStock,
} from '@/lib/domain/controleStock';
import {
  formaterMontant,
  formaterMontantSigne,
  formaterQuantite,
  formaterQuantiteSignee,
} from '@/lib/domain/formatControle';
import { Icone } from './Icone';

export type FiltreCause = 'toutes' | CodeCause;

/** Pastille de la cause (lettre A à F) : le libellé est toujours donné à côté ou en infobulle. */
export function BadgeCause({ code, actif = false }: { code: CodeCause; actif?: boolean }) {
  return (
    <span
      className={[
        'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-[13px] font-bold',
        actif
          ? 'border-accent bg-primary text-on-primary'
          : 'border-border-strong bg-surface-strong text-fg',
      ].join(' ')}
    >
      {code}
    </span>
  );
}

/** Texte comparable pour la recherche : minuscules, sans accents. */
function normaliser(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .trim();
}

const qte = (centiemes: number | null | undefined) =>
  centiemes === null || centiemes === undefined ? '—' : formaterQuantite(centiemes);
const montant = (centimes: number | null | undefined) =>
  centimes === null || centimes === undefined ? '—' : formaterMontant(centimes);

/** Cellule à deux étages : quantité (haut) et valeur (bas). */
function Paire({ haut, bas, fort = false }: { haut: string; bas: string; fort?: boolean }) {
  return (
    <span className="flex flex-col items-end leading-tight">
      <span className={fort ? 'font-semibold text-fg' : 'text-fg/90'}>{haut}</span>
      <span className={`text-xs ${fort ? 'font-medium text-fg' : 'text-fg-muted'}`}>{bas}</span>
    </span>
  );
}

function Detail({ terme, children }: { terme: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-fg-subtle">{terme}</dt>
      <dd className="text-sm text-fg tabular-nums">{children}</dd>
    </div>
  );
}

/** Détail complet d'une anomalie, déplié sous sa ligne. */
function DetailAnomalie({ article, avecPa }: { article: ArticleControle; avecPa: boolean }) {
  const { cause } = article;
  return (
    <div className="flex flex-col gap-4 px-5 py-4">
      {cause !== null && (
        <p className="flex items-start gap-2.5 text-sm text-fg-muted">
          <BadgeCause code={cause} />
          <span className="pt-1">
            <span className="font-medium text-fg">{CAUSES[cause].libelle}.</span>{' '}
            {CAUSES[cause].regle}
          </span>
        </p>
      )}
      <dl className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-x-6 gap-y-3">
        <Detail terme="Stock initial">
          {article.initial === null
            ? 'Absent'
            : `${qte(article.initial.qte)} · ${montant(article.initial.valeur)}`}
        </Detail>
        <Detail terme="Écart · Mont. Ecart">
          {article.ecart === null
            ? 'Absent de la liste'
            : `${formaterQuantiteSignee(article.ecart.ecartCentiemes)} · ${article.ecart.montantVide ? 'vide' : formaterMontantSigne(article.ecart.montantEcartCentimes)}`}
        </Detail>
        <Detail terme="Théorique">
          {qte(article.theorique.qte)} · {montant(article.theorique.valeur)}
        </Detail>
        <Detail terme="Stock final DBS">
          {article.final === null
            ? 'Absent'
            : `${qte(article.final.qte)} · ${montant(article.final.valeur)}`}
        </Detail>
        <Detail terme="Différence">
          {formaterQuantiteSignee(article.difference.qte)} ·{' '}
          {formaterMontantSigne(article.difference.valeur)}
        </Detail>
        <Detail terme="PMP initial">{montant(article.initial?.prixUnitaire)}</Detail>
        <Detail terme="PMP final">{montant(article.final?.prixUnitaire)}</Detail>
        <Detail terme="PMP de l’écart">{montant(article.ecart?.pmpCentimes)}</Detail>
        {article.ecart !== null && (
          <Detail terme="Qté théo. · comptée">
            {qte(article.ecart.qteTheoCentiemes)} · {qte(article.ecart.qteComptCentiemes)}
          </Detail>
        )}
        {avecPa && (
          <>
            <Detail terme="PA initial">{montant(article.paInitial)}</Detail>
            <Detail terme="PA final">{montant(article.paFinal)}</Detail>
            <Detail terme="Prix utilisé = PA">
              {article.prixEgalPa === null ? '—' : article.prixEgalPa ? 'Oui' : 'Non'}
            </Detail>
          </>
        )}
        {article.ecart !== null && article.ecart.fournisseur !== '' && (
          <Detail terme="Fournisseur">{article.ecart.fournisseur}</Detail>
        )}
      </dl>
    </div>
  );
}

const ENTETE =
  'entete-tableau border-b border-border-strong px-3 py-2.5 text-xs font-semibold tracking-[0.02em] whitespace-nowrap text-fg-muted';
const CELLULE = 'border-b border-border px-3 py-2 align-middle';

export interface TableauAnomaliesStockProps {
  refSection: RefObject<HTMLElement | null>;
  resultat: ResultatControleStock;
  filtre: FiltreCause;
  onFiltre: (filtre: FiltreCause) => void;
}

/**
 * Liste des anomalies (§6), triée par écart de valeur décroissant (valeur absolue) : filtre par
 * cause, recherche par référence (ou désignation), détail déplié ligne par ligne.
 */
export function TableauAnomaliesStock({
  refSection,
  resultat,
  filtre,
  onFiltre,
}: TableauAnomaliesStockProps) {
  const [recherche, setRecherche] = useState('');
  const [ouvertes, setOuvertes] = useState<ReadonlySet<string>>(new Set());
  const idRecherche = useId();
  const { anomalies, parCause, avecPa } = resultat;

  const affichees = useMemo(() => {
    const motif = normaliser(recherche);
    return anomalies.filter(
      (a) =>
        (filtre === 'toutes' || a.cause === filtre) &&
        (motif === '' ||
          normaliser(a.reference).includes(motif) ||
          normaliser(a.designation).includes(motif) ||
          normaliser(a.constructeur).includes(motif)),
    );
  }, [anomalies, filtre, recherche]);

  const basculer = (cle: string) =>
    setOuvertes((actuelles) => {
      const suivantes = new Set(actuelles);
      if (suivantes.has(cle)) suivantes.delete(cle);
      else suivantes.add(cle);
      return suivantes;
    });

  const filtres: Array<{ id: FiltreCause; libelle: string; nb: number; titre: string }> = [
    { id: 'toutes', libelle: 'Toutes', nb: anomalies.length, titre: 'Toutes les causes' },
    ...CODES_CAUSES.map((code) => ({
      id: code,
      libelle: code,
      nb: parCause[code].nb,
      titre: CAUSES[code].libelle,
    })),
  ];
  const nbColonnes = 9;

  return (
    <section
      ref={refSection}
      aria-labelledby="titre-anomalies"
      className="flex scroll-mt-4 flex-col gap-3"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1">
          <h3 id="titre-anomalies" className="text-lg font-semibold text-fg">
            Anomalies{' '}
            <span className="font-normal text-fg-muted tabular-nums">({anomalies.length})</span>
          </h3>
          <p className="text-sm text-fg-muted">
            Triées par écart de valeur décroissant. Chaque cellule chiffrée donne la quantité, puis
            la valeur.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Filtrer par cause" className="flex flex-wrap gap-1.5">
            {filtres.map((f) => {
              const actif = filtre === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={actif}
                  title={f.titre}
                  disabled={f.nb === 0 && f.id !== 'toutes'}
                  onClick={() => onFiltre(f.id)}
                  data-filtre={f.id}
                  className={[
                    'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium tabular-nums transition-colors duration-200 ease-premium disabled:opacity-40',
                    actif
                      ? 'border-accent bg-accent-glow text-fg'
                      : 'border-border-strong bg-surface text-fg-muted hover:border-accent/50 hover:text-fg',
                  ].join(' ')}
                >
                  <span className="sr-only">{f.id === 'toutes' ? '' : 'Cause '}</span>
                  {f.libelle}
                  <span className={actif ? 'text-accent' : 'text-fg-subtle'}>{f.nb}</span>
                </button>
              );
            })}
          </div>
          <div className="relative">
            <label htmlFor={idRecherche} className="sr-only">
              Rechercher une référence
            </label>
            <Icone
              nom="recherche"
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-fg-subtle"
            />
            <input
              id={idRecherche}
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Rechercher une référence"
              autoComplete="off"
              spellCheck={false}
              className="h-9 w-64 rounded-full border border-border-strong bg-surface pr-3 pl-9 text-sm text-fg placeholder:text-fg-subtle focus:border-accent/70"
            />
          </div>
        </div>
      </div>

      <p className="sr-only" aria-live="polite" data-testid="compte-anomalies">
        {affichees.length} anomalie{affichees.length > 1 ? 's' : ''} affichée
        {affichees.length > 1 ? 's' : ''}
      </p>

      <div
        className="verre overflow-x-auto"
        role="region"
        aria-label="Liste des anomalies"
        tabIndex={0}
      >
        <table
          className="w-full border-separate border-spacing-0 text-left text-sm"
          data-testid="tableau-anomalies"
        >
          <caption className="sr-only">
            Anomalies du contrôle du stock : cause, article, quantités et valeurs initiale, écart,
            théorique, finale et différence
          </caption>
          <thead>
            <tr>
              <th scope="col" className={ENTETE}>
                Cause
              </th>
              <th scope="col" className={ENTETE}>
                Référence · Constructeur
              </th>
              <th scope="col" className={ENTETE}>
                Désignation · Casier
              </th>
              <th scope="col" className={`${ENTETE} text-right`}>
                Initial
              </th>
              <th scope="col" className={`${ENTETE} text-right`}>
                Écart
              </th>
              <th scope="col" className={`${ENTETE} text-right`}>
                Théorique
              </th>
              <th scope="col" className={`${ENTETE} text-right`}>
                Final DBS
              </th>
              <th scope="col" className={`${ENTETE} text-right`}>
                Différence
              </th>
              <th scope="col" className={`${ENTETE} w-12`}>
                <span className="sr-only">Détail</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {affichees.length === 0 && (
              <tr>
                <td colSpan={nbColonnes} className="px-5 py-8 text-center text-fg-muted">
                  Aucune anomalie ne correspond à ce filtre.
                </td>
              </tr>
            )}
            {affichees.map((a) => {
              const ouverte = ouvertes.has(a.cle);
              const idDetail = `detail-${a.cle.replace(/[^A-Za-z0-9]/g, '_')}`;
              return (
                <Fragment key={a.cle}>
                  <tr
                    data-testid="ligne-anomalie"
                    data-cause={a.cause ?? ''}
                    className="transition-colors duration-150 hover:bg-surface-strong"
                  >
                    <td className={CELLULE}>
                      {a.cause !== null && (
                        <span title={CAUSES[a.cause].libelle} className="inline-flex">
                          <BadgeCause code={a.cause} />
                          <span className="sr-only">{CAUSES[a.cause].libelle}</span>
                        </span>
                      )}
                    </td>
                    <td className={`${CELLULE} max-w-[16rem]`}>
                      <span className="flex flex-col leading-tight">
                        <span className="font-medium break-all text-fg" data-testid="reference">
                          {a.reference}
                        </span>
                        <span className="truncate text-xs text-fg-muted">{a.constructeur}</span>
                      </span>
                    </td>
                    <td className={`${CELLULE} max-w-[20rem]`}>
                      <span className="flex flex-col leading-tight">
                        <span className="truncate text-fg/90" title={a.designation}>
                          {a.designation}
                        </span>
                        <span className="truncate text-xs text-fg-muted">
                          {a.casier === '' ? '—' : a.casier}
                        </span>
                      </span>
                    </td>
                    <td className={`${CELLULE} text-right whitespace-nowrap tabular-nums`}>
                      <Paire haut={qte(a.initial?.qte)} bas={montant(a.initial?.valeur)} />
                    </td>
                    <td className={`${CELLULE} text-right whitespace-nowrap tabular-nums`}>
                      <Paire
                        haut={
                          a.ecart === null ? '—' : formaterQuantiteSignee(a.ecart.ecartCentiemes)
                        }
                        bas={
                          a.ecart === null || a.ecart.montantVide
                            ? '—'
                            : formaterMontantSigne(a.ecart.montantEcartCentimes)
                        }
                      />
                    </td>
                    <td className={`${CELLULE} text-right whitespace-nowrap tabular-nums`}>
                      <Paire haut={qte(a.theorique.qte)} bas={montant(a.theorique.valeur)} />
                    </td>
                    <td className={`${CELLULE} text-right whitespace-nowrap tabular-nums`}>
                      <Paire haut={qte(a.final?.qte)} bas={montant(a.final?.valeur)} />
                    </td>
                    <td
                      className={`${CELLULE} text-right whitespace-nowrap tabular-nums`}
                      data-testid="difference"
                    >
                      <Paire
                        haut={formaterQuantiteSignee(a.difference.qte)}
                        bas={formaterMontantSigne(a.difference.valeur)}
                        fort
                      />
                    </td>
                    <td className={`${CELLULE} text-right`}>
                      <button
                        type="button"
                        aria-expanded={ouverte}
                        aria-controls={ouverte ? idDetail : undefined}
                        aria-label={`Détail de ${a.reference}`}
                        onClick={() => basculer(a.cle)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-champ text-fg-muted transition-colors duration-200 ease-premium hover:bg-surface-strong hover:text-fg"
                      >
                        <Icone
                          nom="chevron"
                          className={`h-4 w-4 transition-transform duration-200 ease-premium ${ouverte ? 'rotate-90 text-accent' : ''}`}
                        />
                      </button>
                    </td>
                  </tr>
                  {ouverte && (
                    <tr id={idDetail}>
                      <td colSpan={nbColonnes} className="border-b border-border-strong bg-surface">
                        <DetailAnomalie article={a} avecPa={avecPa} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[13px] text-fg-muted tabular-nums" aria-hidden="true">
        {affichees.length} anomalie{affichees.length > 1 ? 's' : ''} affichée
        {affichees.length > 1 ? 's' : ''} sur {anomalies.length}
      </p>
    </section>
  );
}
