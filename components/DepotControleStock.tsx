'use client';

import type { RefObject } from 'react';
import {
  EMPLACEMENTS,
  type Affectation,
  type DescriptionEmplacement,
  type FichierReconnu,
  type FichierRefuse,
  type Probleme,
} from '@/lib/app/traiterControleStock';
import type { ExportDbs, Valorisation } from '@/lib/domain/stock';
import { Dropzone } from './Dropzone';
import { Icone, Spinner } from './Icone';

/** Types acceptés par le sélecteur : classeurs Excel .xlsx. */
const ACCEPT_XLSX = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface DepotControleStockProps {
  refBoutonChoisir: RefObject<HTMLButtonElement | null>;
  affectation: Affectation;
  problemes: readonly Probleme[];
  refus: readonly FichierRefuse[];
  /** Noms des fichiers en cours de lecture ; null si aucune lecture. */
  lecture: readonly string[] | null;
  pret: boolean;
  erreurControle: string | null;
  onDeposer: (fichiers: File[]) => void;
  onRetirer: (id: string) => void;
  onInverser: (valorisation: Valorisation) => void;
  onFermerRefus: () => void;
  onToutRetirer: () => void;
  onLancer: () => void;
}

const nombreFr = (n: number) => n.toLocaleString('fr-FR').replace(/ /g, ' ');

/** Détail d'un fichier reconnu : date d'édition et nombre de lignes lues. */
function detailFichier(lu: ExportDbs): string {
  if (lu.nature === 'stock') {
    return `Édité le ${lu.editeLe.texte} · ${nombreFr(lu.articles.size)} articles`;
  }
  if (lu.nature === 'stockNegatif') {
    return `Stock négatif au ${lu.dateStock} · ${nombreFr(lu.articles.size)} articles`;
  }
  return `Inventaire du ${lu.inventaireDu.texte} · ${nombreFr(lu.lignes.size)} articles en écart`;
}

function LigneEmplacement({
  emplacement,
  fichier,
  onRetirer,
}: {
  emplacement: DescriptionEmplacement;
  fichier: FichierReconnu | null;
  onRetirer: (id: string) => void;
}) {
  const rempli = fichier !== null;
  return (
    <li
      data-emplacement={emplacement.id}
      className="flex min-h-[60px] items-center gap-3.5 px-4 py-3 sm:px-5"
    >
      <span
        aria-hidden="true"
        className={[
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border',
          rempli
            ? 'border-accent/45 bg-accent-glow text-accent'
            : 'border-dashed border-fg-subtle/55 text-fg-subtle',
        ].join(' ')}
      >
        {rempli ? (
          <Icone nom="succes" className="h-[18px] w-[18px]" />
        ) : (
          <Icone nom="tableur" className="h-4 w-4" />
        )}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="font-semibold text-fg">{emplacement.libelle}</span>
          <span
            className={[
              'rounded-full border px-2 py-px text-[11px] font-medium tracking-[0.04em] uppercase',
              emplacement.obligatoire
                ? 'border-border-strong text-fg-muted'
                : 'border-border text-fg-subtle',
            ].join(' ')}
          >
            {emplacement.obligatoire ? 'Obligatoire' : 'Facultatif'}
          </span>
        </p>
        {rempli ? (
          <p className="truncate text-sm text-fg-muted" data-testid={`fichier-${emplacement.id}`}>
            <span className="text-fg/90">{fichier.nom}</span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{detailFichier(fichier.export)}</span>
          </p>
        ) : (
          <p className="text-sm text-fg-subtle">
            {emplacement.obligatoire
              ? 'En attente du fichier'
              : emplacement.id === 'negatifPmp'
                ? 'Retranché du stock initial dans l’équation'
                : 'Aide à expliquer les écarts de prix (PA)'}
          </p>
        )}
      </div>
      {rempli && (
        <button
          type="button"
          onClick={() => onRetirer(fichier.id)}
          aria-label={`Retirer ${fichier.nom} (${emplacement.libelle})`}
          title="Retirer ce fichier"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-champ text-fg-muted transition-colors duration-200 ease-premium hover:bg-surface-strong hover:text-fg"
        >
          <Icone nom="fermer" className="h-[18px] w-[18px]" />
        </button>
      )}
    </li>
  );
}

/** Bouton « Inverser initial et final », entre les deux stocks d'une valorisation. */
function BoutonInverser({
  valorisation,
  onInverser,
}: {
  valorisation: Valorisation;
  onInverser: () => void;
}) {
  return (
    <li aria-hidden="false" className="flex items-center gap-3 px-4 py-1.5 sm:px-5">
      <span className="h-px flex-1 bg-border" aria-hidden="true" />
      <button
        type="button"
        onClick={onInverser}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3 text-[13px] font-medium text-fg-muted transition-colors duration-200 ease-premium hover:border-accent/50 hover:text-fg"
      >
        <Icone nom="inverser" className="h-4 w-4" />
        Inverser stock initial et final {valorisation}
      </button>
      <span className="h-px flex-1 bg-border" aria-hidden="true" />
    </li>
  );
}

/**
 * Dépôt des exports DBS : zone de dépôt (plusieurs fichiers, en une fois ou un par un) et liste
 * des 5 emplacements avec le fichier reconnu dans chacun, refus et contrôles de cohérence, puis
 * « Lancer le contrôle », actif dès que les 3 fichiers obligatoires sont là.
 */
export function DepotControleStock({
  refBoutonChoisir,
  affectation,
  problemes,
  refus,
  lecture,
  pret,
  erreurControle,
  onDeposer,
  onRetirer,
  onInverser,
  onFermerRefus,
  onToutRetirer,
  onLancer,
}: DepotControleStockProps) {
  const { emplacements, inversables } = affectation;
  const obligatoires = EMPLACEMENTS.filter((e) => e.obligatoire);
  const nbObligatoires = obligatoires.filter((e) => emplacements[e.id] !== null).length;
  const nbDeposes = EMPLACEMENTS.filter((e) => emplacements[e.id] !== null).length;
  const bloquants = problemes.filter((p) => p.niveau === 'bloquant');
  const avertissements = problemes.filter((p) => p.niveau === 'avertissement');
  const consigneLancer =
    nbObligatoires < obligatoires.length
      ? `Déposer ${obligatoires.length - nbObligatoires === 1 ? 'le fichier obligatoire manquant' : 'les fichiers obligatoires manquants'} pour lancer le contrôle.`
      : bloquants.length > 0
        ? 'Corriger les fichiers signalés pour lancer le contrôle.'
        : 'Les fichiers obligatoires sont là : le contrôle peut être lancé.';

  return (
    <section aria-labelledby="titre-depot" className="flex flex-col gap-5">
      <h2 id="titre-depot" className="sr-only">
        Dépôt des fichiers
      </h2>
      {refus.length > 0 && (
        <div role="alert" className="encadre-erreur flex gap-4 px-6 py-5">
          <Icone nom="erreur" className="mt-0.5 h-6 w-6 text-danger" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h3 className="text-lg font-semibold text-fg">
              {refus.length > 1 ? `${refus.length} fichiers refusés` : 'Fichier refusé'}
            </h3>
            <ul className="flex flex-col gap-2">
              {refus.map((r, i) => (
                <li key={`${r.nom}-${i}`} className="flex flex-col gap-0.5">
                  <span className="flex items-center gap-1.5 text-sm break-all text-fg-muted">
                    <Icone nom="fichier" className="h-4 w-4 text-fg-subtle" />
                    {r.nom}
                  </span>
                  <span className="text-fg">{r.message}</span>
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={onFermerRefus}
            aria-label="Masquer ce message"
            className="-mt-1 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-champ text-fg-muted hover:bg-surface hover:text-fg"
          >
            <Icone nom="fermer" className="h-[18px] w-[18px]" />
          </button>
        </div>
      )}

      {bloquants.length > 0 && (
        <div role="alert" className="encadre-erreur flex gap-4 px-6 py-5">
          <Icone nom="erreur" className="mt-0.5 h-6 w-6 text-danger" />
          <div className="flex min-w-0 flex-col gap-2">
            <h3 className="text-lg font-semibold text-fg">Fichiers incompatibles</h3>
            <ul className="flex flex-col gap-1.5">
              {bloquants.map((p) => (
                <li key={p.message}>{p.message}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {avertissements.length > 0 && (
        <div className="encadre-avertissement flex gap-4">
          <Icone nom="avertissement" className="mt-0.5 h-5 w-5 text-warning" />
          <ul className="flex flex-col gap-1.5 text-sm">
            {avertissements.map((p) => (
              <li key={p.message}>{p.message}</li>
            ))}
          </ul>
        </div>
      )}

      {erreurControle !== null && (
        <p role="alert" className="encadre-erreur flex items-start gap-3 text-sm">
          <Icone nom="erreur" className="mt-px h-5 w-5 text-danger" />
          {erreurControle}
        </p>
      )}
      <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="relative flex flex-col">
          <Dropzone
            ref={refBoutonChoisir}
            invite="Glisser-déposer ici les exports Excel de Dealer Business"
            consigne="Stock initial, écarts d’inventaire et stock final (.xlsx), en une fois ou un par un. 20 Mo maximum par fichier."
            libelleFichier="Fichiers Excel des exports Dealer Business"
            libelleBouton="Choisir des fichiers"
            accept={ACCEPT_XLSX}
            multiple
            desactive={lecture !== null}
            onFichiers={onDeposer}
          />
          {lecture !== null && (
            <div
              className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-depot bg-bg-base/70 px-6 text-center backdrop-blur-sm"
              aria-hidden="true"
            >
              <Spinner className="h-7 w-7 text-accent" />
              <p className="font-semibold text-fg">
                Lecture de {lecture.length > 1 ? `${lecture.length} fichiers` : lecture[0]}…
              </p>
            </div>
          )}
        </div>

        <div className="verre flex flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-3.5 sm:px-5">
            <div className="flex flex-col">
              <h3 className="text-base font-semibold text-fg">Fichiers du contrôle</h3>
              <p className="text-sm text-fg-muted tabular-nums" data-testid="compte-obligatoires">
                {nbObligatoires} / {obligatoires.length} obligatoires déposés
              </p>
            </div>
            {nbDeposes > 0 && (
              <button
                type="button"
                className="bouton bouton-discret text-sm"
                onClick={onToutRetirer}
              >
                Tout retirer
              </button>
            )}
          </div>
          <ul
            aria-label="Emplacements des fichiers"
            className="flex flex-1 flex-col divide-y divide-border"
          >
            {EMPLACEMENTS.map((emplacement) => {
              const ligne = (
                <LigneEmplacement
                  key={emplacement.id}
                  emplacement={emplacement}
                  fichier={emplacements[emplacement.id]}
                  onRetirer={onRetirer}
                />
              );
              // Proposition d'inversion juste après le stock final de chaque valorisation.
              const valorisation: Valorisation | null =
                emplacement.id === 'finalPmp' ? 'PMP' : emplacement.id === 'finalPa' ? 'PA' : null;
              if (valorisation === null || !inversables.includes(valorisation)) return ligne;
              return [
                ligne,
                <BoutonInverser
                  key={`inverser-${valorisation}`}
                  valorisation={valorisation}
                  onInverser={() => onInverser(valorisation)}
                />,
              ];
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-4 py-4 sm:px-5">
            <button
              type="button"
              className="bouton bouton-principal px-6"
              disabled={!pret}
              onClick={onLancer}
            >
              <Icone nom="equation" />
              Lancer le contrôle
            </button>
            <p className="min-w-0 flex-1 text-[13px] leading-snug text-fg-muted">
              {consigneLancer}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
