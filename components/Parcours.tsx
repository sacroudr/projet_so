'use client';

import Link from 'next/link';
import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { OUTILS } from '@/lib/app/outils';
import {
  formaterRecapitulatif,
  type OptionsTraitement,
  type Recapitulatif,
  type ResultatTraitementDe,
} from '@/lib/app/traiterFichier';
import type { Anomalie } from '@/lib/domain/types';
import type { ListeComptage } from '@/lib/generation/documentDbs';
import { RENVOIS, type Outil } from '@/lib/messages';
import { Actions } from './Actions';
import { Anomalies } from './Anomalies';
import { Dropzone } from './Dropzone';

/** Données de succès d'un outil, telles que renvoyées par son traitement. */
export type SuccesDe<T extends object> = Extract<ResultatTraitementDe<T>, { statut: 'succes' }>;

/** Une ligne du bloc d'informations du résultat (Inventaire, Site…). */
export interface Detail {
  terme: string;
  valeur: string;
  testId?: string;
  numerique?: boolean;
}

/**
 * Ce qui distingue un outil d'un autre dans le parcours commun : traitement, textes,
 * informations affichées, génération du PDF et aperçu. Tout le reste (dépôt, progression,
 * erreurs, anomalies, focus, annonces) est partagé.
 */
export interface ConfigParcours<T extends object> {
  traiter: (fichiers: File[], options: OptionsTraitement) => Promise<ResultatTraitementDe<T>>;
  depot: { invite: string; libelleFichier: string };
  titreSucces: string;
  recapitulatif: (
    succes: SuccesDe<T>,
  ) => Pick<Recapitulatif, 'nbArticles' | 'nbSansCasier' | 'nbPages'>;
  details: (succes: SuccesDe<T>) => readonly Detail[];
  actions: (succes: SuccesDe<T>) => {
    generer: () => Promise<ListeComptage>;
    titreDocument: string;
    libelleTelecharger: string;
  };
  apercu: (succes: SuccesDe<T>) => ReactNode;
}

type Etat<T extends object> =
  | { etape: 'accueil' }
  | { etape: 'lecture'; nomFichier: string; pageLue: number; totalPages: number | null }
  | { etape: 'erreur'; nomFichier: string; message: string; renvoi?: Outil }
  | { etape: 'anomalies'; nomFichier: string; message: string; anomalies: Anomalie[] }
  | { etape: 'succes'; nomFichier: string; succes: SuccesDe<T> };

function versEtat<T extends object>(
  nomFichier: string,
  resultat: ResultatTraitementDe<T>,
): Etat<T> {
  switch (resultat.statut) {
    case 'succes':
      return { etape: 'succes', nomFichier, succes: resultat as SuccesDe<T> };
    case 'anomalies':
      return {
        etape: 'anomalies',
        nomFichier,
        message: resultat.message,
        anomalies: resultat.anomalies,
      };
    case 'erreur':
      return {
        etape: 'erreur',
        nomFichier,
        message: resultat.message,
        ...(resultat.renvoi === undefined ? {} : { renvoi: resultat.renvoi }),
      };
  }
}

/** Texte annoncé par la région aria-live (l'erreur, elle, est annoncée par role="alert"). */
function annonce<T extends object>(etat: Etat<T>, config: ConfigParcours<T>): string {
  switch (etat.etape) {
    case 'accueil':
      return '';
    case 'lecture':
      return etat.totalPages === null
        ? 'Ouverture du fichier…'
        : `Lecture de la page ${etat.pageLue} sur ${etat.totalPages}`;
    case 'succes':
      return `Liste prête : ${formaterRecapitulatif(config.recapitulatif(etat.succes))}.`;
    default:
      return '';
  }
}

/** Parcours d'un outil : dépôt → lecture → erreur, anomalies ou aperçu + actions. */
export function Parcours<T extends object>({ config }: { config: ConfigParcours<T> }) {
  const [etat, setEtat] = useState<Etat<T>>({ etape: 'accueil' });
  // Ignore le résultat d'un traitement abandonné (« Traiter un autre fichier »).
  const traitementCourant = useRef(0);
  const refTitreResultat = useRef<HTMLHeadingElement>(null);
  const refBoutonChoisir = useRef<HTMLButtonElement>(null);
  const focusApresReset = useRef(false);

  const traiter = useCallback(
    async (fichiers: File[]) => {
      const numero = ++traitementCourant.current;
      const nomFichier =
        fichiers.length === 1 ? (fichiers[0]?.name ?? '') : `${fichiers.length} fichiers`;
      setEtat({ etape: 'lecture', nomFichier, pageLue: 0, totalPages: null });
      const resultat = await config.traiter(fichiers, {
        surProgression: (pageLue, totalPages) => {
          if (numero === traitementCourant.current) {
            setEtat({ etape: 'lecture', nomFichier, pageLue, totalPages });
          }
        },
      });
      if (numero === traitementCourant.current) setEtat(versEtat(nomFichier, resultat));
    },
    [config],
  );

  const recommencer = useCallback(() => {
    traitementCourant.current++;
    focusApresReset.current = true;
    setEtat({ etape: 'accueil' });
  }, []);

  // Focus : sur le titre du résultat (clavier, lecteur d'écran), ou sur le bouton de dépôt après reset.
  useEffect(() => {
    if (etat.etape === 'succes' || etat.etape === 'erreur' || etat.etape === 'anomalies') {
      refTitreResultat.current?.focus();
    } else if (etat.etape === 'accueil' && focusApresReset.current) {
      focusApresReset.current = false;
      refBoutonChoisir.current?.focus();
    }
  }, [etat.etape]);

  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        {annonce(etat, config)}
      </p>

      {(etat.etape === 'accueil' || etat.etape === 'lecture') && (
        <section aria-labelledby="titre-depot" className="flex flex-col gap-4">
          <h2 id="titre-depot" className="sr-only">
            Dépôt du fichier
          </h2>
          {etat.etape === 'accueil' ? (
            <Dropzone
              ref={refBoutonChoisir}
              invite={config.depot.invite}
              libelleFichier={config.depot.libelleFichier}
              onFichiers={(f) => void traiter(f)}
            />
          ) : (
            <Progression {...etat} />
          )}
        </section>
      )}

      {etat.etape === 'erreur' && (
        <section aria-labelledby="titre-resultat" className="flex flex-col gap-4">
          <div role="alert" className="encadre-erreur flex flex-col gap-2">
            <h2
              id="titre-resultat"
              ref={refTitreResultat}
              tabIndex={-1}
              className="text-lg font-semibold"
            >
              Fichier refusé
            </h2>
            <p>{etat.message}</p>
            {etat.renvoi !== undefined && <p>{RENVOIS[etat.renvoi]}</p>}
            <NomFichier nom={etat.nomFichier} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="bouton bouton-principal" onClick={recommencer}>
              Choisir un autre fichier
            </button>
            {etat.renvoi !== undefined && (
              <Link href={OUTILS[etat.renvoi].href} className="bouton bouton-secondaire">
                Aller à « {OUTILS[etat.renvoi].libelle} »
              </Link>
            )}
          </div>
        </section>
      )}

      {etat.etape === 'anomalies' && (
        <EcranAnomalies etat={etat} refTitre={refTitreResultat} onRecommencer={recommencer} />
      )}

      {etat.etape === 'succes' && (
        <Succes
          etat={etat}
          config={config}
          refTitre={refTitreResultat}
          onRecommencer={recommencer}
        />
      )}
    </>
  );
}

function NomFichier({ nom }: { nom: string }) {
  return <p className="text-sm break-all opacity-80">Fichier : {nom}</p>;
}

function Progression({
  nomFichier,
  pageLue,
  totalPages,
}: Extract<Etat<object>, { etape: 'lecture' }>) {
  const libelle =
    totalPages === null
      ? 'Ouverture du fichier…'
      : `Lecture de la page ${pageLue} sur ${totalPages}…`;
  return (
    <div className="flex min-h-72 flex-col items-center justify-center gap-4 rounded-lg border border-slate-300 bg-white px-8 py-12 text-center">
      <p className="text-lg font-semibold text-slate-900" aria-hidden="true">
        {libelle}
      </p>
      <div
        role="progressbar"
        aria-label="Lecture du PDF"
        aria-valuemin={0}
        aria-valuemax={totalPages ?? 1}
        aria-valuenow={pageLue}
        aria-valuetext={libelle}
        className="h-2 w-full max-w-md overflow-hidden rounded-full bg-slate-200"
      >
        <div
          className={`h-full rounded-full bg-blue-700 transition-[width] duration-200 ${totalPages === null ? 'w-1/12 animate-pulse' : ''}`}
          style={
            totalPages === null
              ? undefined
              : { width: `${Math.max(4, (pageLue / totalPages) * 100)}%` }
          }
        />
      </div>
      <p className="text-sm break-all text-slate-600">{nomFichier}</p>
    </div>
  );
}

/** Constat global sur l'état, en phrase : « Colonnes introuvables : Famille (page 3). » */
function phraseConstat(constat: Anomalie): string {
  const page = constat.page > 0 ? ` (page ${constat.page})` : '';
  const detail = constat.texteBrut === '' ? '' : ` : ${constat.texteBrut}`;
  return `${constat.raison}${detail}${page}.`;
}

/**
 * Écran « Liste non générée » (RG-15) : les contrôles globaux de l'état sont énoncés à part ;
 * seules les lignes réellement illisibles sont comptées et détaillées dans le tableau.
 */
function EcranAnomalies({
  etat,
  refTitre,
  onRecommencer,
}: {
  etat: Extract<Etat<object>, { etape: 'anomalies' }>;
  refTitre: RefObject<HTMLHeadingElement | null>;
  onRecommencer: () => void;
}) {
  const lignes = etat.anomalies.filter((a) => a.portee === 'ligne');
  const constats = etat.anomalies.filter((a) => a.portee === 'etat');
  return (
    <section aria-labelledby="titre-resultat" className="flex flex-col gap-4">
      <div role="alert" className="encadre-erreur flex flex-col gap-2">
        <h2 id="titre-resultat" ref={refTitre} tabIndex={-1} className="text-lg font-semibold">
          Liste non générée
        </h2>
        <p>{etat.message}</p>
        {constats.length > 0 && (
          <ul aria-label="Contrôles de l’état" className="list-disc pl-5 text-sm">
            {constats.map((constat, index) => (
              <li key={index}>{phraseConstat(constat)}</li>
            ))}
          </ul>
        )}
        <p className="text-sm">
          {lignes.length > 0 && `${lignes.length} ligne${lignes.length > 1 ? 's' : ''} en cause. `}
          Vérifiez le fichier exporté de Dealer Business, ou transmettez ce détail à l’assistance.
        </p>
        <NomFichier nom={etat.nomFichier} />
      </div>
      {lignes.length > 0 && (
        <Anomalies anomalies={lignes} legende="Lignes qui n’ont pas pu être lues" />
      )}
      <div>
        <button type="button" className="bouton bouton-principal" onClick={onRecommencer}>
          Choisir un autre fichier
        </button>
      </div>
    </section>
  );
}

function Succes<T extends object>({
  etat,
  config,
  refTitre,
  onRecommencer,
}: {
  etat: Extract<Etat<T>, { etape: 'succes' }>;
  config: ConfigParcours<T>;
  refTitre: RefObject<HTMLHeadingElement | null>;
  onRecommencer: () => void;
}) {
  const { succes } = etat;
  const { avertissements } = succes;
  const actions = config.actions(succes);
  return (
    <section aria-labelledby="titre-resultat" className="flex flex-1 flex-col gap-5">
      <div className="flex flex-col gap-5 rounded-lg border border-slate-300 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h2
              id="titre-resultat"
              ref={refTitre}
              tabIndex={-1}
              className="text-2xl font-bold tracking-tight"
            >
              {config.titreSucces}
            </h2>
            <p
              data-testid="recapitulatif"
              className="text-lg font-medium text-slate-800 tabular-nums"
            >
              {formaterRecapitulatif(config.recapitulatif(succes))}
            </p>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {config.details(succes).map((detail) => (
              <Fragment key={detail.terme}>
                <dt className="text-slate-500">{detail.terme}</dt>
                <dd
                  data-testid={detail.testId}
                  className={`font-medium break-words ${detail.numerique ? 'tabular-nums' : ''}`}
                >
                  {detail.valeur}
                </dd>
              </Fragment>
            ))}
            <dt className="text-slate-500">Fichier</dt>
            <dd className="break-all text-slate-700">{etat.nomFichier}</dd>
          </dl>
        </div>
        <Actions
          generer={actions.generer}
          titreDocument={actions.titreDocument}
          libelleTelecharger={actions.libelleTelecharger}
          onRecommencer={onRecommencer}
        />
      </div>

      {avertissements.length > 0 && (
        <details className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">
          <summary className="cursor-pointer font-medium">
            {avertissements.length} point{avertissements.length > 1 ? 's' : ''} à vérifier (non
            bloquant{avertissements.length > 1 ? 's' : ''})
          </summary>
          <div className="mt-3">
            <Anomalies anomalies={avertissements} legende="Points à vérifier, non bloquants" />
          </div>
        </details>
      )}

      <div className="flex flex-1 flex-col gap-2">
        <h3 className="text-base font-semibold text-slate-800">
          Aperçu, dans l’ordre d’impression
        </h3>
        {config.apercu(succes)}
      </div>
    </section>
  );
}
