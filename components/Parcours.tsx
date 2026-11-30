'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { OUTILS, outilsPour } from '@/lib/app/outils';
import {
  formaterRecapitulatif,
  type OptionsTraitement,
  type Recapitulatif,
  type ResultatTraitementDe,
} from '@/lib/app/traiterFichier';
import type { Anomalie } from '@/lib/domain/types';
import type { ListeComptage } from '@/lib/generation/documentDbs';
import { RENVOIS, type DocumentDbs, type Outil } from '@/lib/messages';
import { Actions } from './Actions';
import { Anomalies } from './Anomalies';
import { Dropzone } from './Dropzone';
import { Icone, Spinner, type NomIcone } from './Icone';

/** Données de succès d'un outil, telles que renvoyées par son traitement. */
export type SuccesDe<T extends object> = Extract<ResultatTraitementDe<T>, { statut: 'succes' }>;

/** Une ligne du bloc d'informations du résultat (Inventaire, Site…). */
export interface Detail {
  terme: string;
  valeur: string;
  testId?: string;
  numerique?: boolean;
  /** Chiffre clé : affiché en tuile (avec cette icône) plutôt que dans la liste des détails. */
  tuile?: NomIcone;
  /** Tuile placée juste après « Articles » (et non après « Pages »), ex. « Écartés ». */
  apresArticles?: boolean;
}

/**
 * Ce qui distingue un outil d'un autre dans le parcours commun : traitement, textes,
 * informations affichées, génération du PDF et aperçu. Tout le reste (dépôt, progression,
 * erreurs, anomalies, focus, annonces) est partagé.
 */
export interface ConfigParcours<T extends object> {
  /** Outil de la page : jamais proposé comme cible d'un renvoi. */
  outil: Outil;
  traiter: (fichiers: File[], options: OptionsTraitement) => Promise<ResultatTraitementDe<T>>;
  depot: { invite: string; libelleFichier: string };
  titreSucces: string;
  /** Intitulé de la tuile du nombre d'articles ; « Articles » par défaut. */
  libelleArticles?: string;
  /** Une ligne sous le récapitulatif (ex. rappel des conditions du filtre de la page 3). */
  rappel?: string;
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
  | { etape: 'erreur'; nomFichier: string; message: string; renvoi?: DocumentDbs }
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
        <EcranErreur
          etat={etat}
          outilCourant={config.outil}
          refTitre={refTitreResultat}
          onRecommencer={recommencer}
        />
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

/**
 * Écran « Fichier refusé ». Si le fichier relève d'autres onglets (renvoi), un lien par onglet
 * cible : le premier est l'action principale, les suivants et « Choisir un autre fichier »
 * sont secondaires ; sans renvoi, l'action principale est un nouveau dépôt.
 */
function EcranErreur({
  etat,
  outilCourant,
  refTitre,
  onRecommencer,
}: {
  etat: Extract<Etat<object>, { etape: 'erreur' }>;
  outilCourant: Outil;
  refTitre: RefObject<HTMLHeadingElement | null>;
  onRecommencer: () => void;
}) {
  const cibles =
    etat.renvoi === undefined ? [] : outilsPour(etat.renvoi).filter((o) => o !== outilCourant);
  return (
    <section aria-labelledby="titre-resultat" className="flex max-w-3xl flex-col gap-5">
      <div role="alert" className="encadre-erreur flex gap-4 px-6 py-5">
        <Icone nom="erreur" className="mt-0.5 h-6 w-6 text-danger" />
        <div className="flex min-w-0 flex-col gap-2">
          <h2
            id="titre-resultat"
            ref={refTitre}
            tabIndex={-1}
            className="text-lg font-semibold text-fg"
          >
            Fichier refusé
          </h2>
          <p className="text-fg">{etat.message}</p>
          {cibles.length > 0 && etat.renvoi !== undefined && (
            <p className="text-fg-muted">{RENVOIS[etat.renvoi]}</p>
          )}
          <NomFichier nom={etat.nomFichier} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {cibles.map((outil, rang) => (
          <Link
            key={outil}
            href={OUTILS[outil].href}
            className={`bouton ${rang === 0 ? 'bouton-principal px-6' : 'bouton-secondaire'}`}
          >
            <Icone nom={OUTILS[outil].icone} />
            Aller à « {OUTILS[outil].libelle} »
            <Icone nom="fleche" className="h-4 w-4" />
          </Link>
        ))}
        <button
          type="button"
          className={`bouton ${cibles.length === 0 ? 'bouton-principal px-6' : 'bouton-secondaire'}`}
          onClick={onRecommencer}
        >
          <Icone nom="recommencer" className="h-[18px] w-[18px]" />
          Choisir un autre fichier
        </button>
      </div>
    </section>
  );
}

function NomFichier({ nom }: { nom: string }) {
  return (
    <p className="flex items-center gap-1.5 text-sm break-all text-fg-muted">
      <Icone nom="fichier" className="h-4 w-4 text-fg-subtle" />
      Fichier : {nom}
    </p>
  );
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
  const pourcentage = totalPages === null ? 0 : Math.round((pageLue / totalPages) * 100);
  return (
    <div className="verre flex min-h-80 flex-col items-center justify-center gap-6 rounded-depot px-8 py-14 text-center">
      <span
        aria-hidden="true"
        className="flex h-16 w-16 items-center justify-center rounded-carte border border-accent/40 bg-accent-glow text-accent"
      >
        <Spinner className="h-7 w-7" />
      </span>
      <div className="flex w-full max-w-md flex-col gap-3">
        <div className="flex items-baseline justify-between gap-4" aria-hidden="true">
          <p className="text-base font-semibold text-fg">{libelle}</p>
          {totalPages !== null && (
            <p className="text-sm font-medium text-accent tabular-nums">{pourcentage} %</p>
          )}
        </div>
        <div
          role="progressbar"
          aria-label="Lecture du PDF"
          aria-valuemin={0}
          aria-valuemax={totalPages ?? 1}
          aria-valuenow={pageLue}
          aria-valuetext={libelle}
          className="h-1.5 w-full overflow-hidden rounded-full bg-surface-strong"
        >
          <div
            className={`h-full rounded-full bg-accent transition-[width] duration-200 ease-premium ${totalPages === null ? 'w-1/12 animate-pulse' : ''}`}
            style={
              totalPages === null
                ? undefined
                : { width: `${Math.max(4, (pageLue / totalPages) * 100)}%` }
            }
          />
        </div>
      </div>
      <p className="flex items-center gap-1.5 text-sm break-all text-fg-muted">
        <Icone nom="fichier" className="h-4 w-4 text-fg-subtle" />
        {nomFichier}
      </p>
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
    <section aria-labelledby="titre-resultat" className="flex flex-col gap-5">
      <div role="alert" className="encadre-erreur flex gap-4 px-6 py-5">
        <Icone nom="erreur" className="mt-0.5 h-6 w-6 text-danger" />
        <div className="flex min-w-0 flex-col gap-2">
          <h2
            id="titre-resultat"
            ref={refTitre}
            tabIndex={-1}
            className="text-lg font-semibold text-fg"
          >
            Liste non générée
          </h2>
          <p>{etat.message}</p>
          {constats.length > 0 && (
            <ul
              aria-label="Contrôles de l’état"
              className="list-disc pl-5 text-sm marker:text-danger"
            >
              {constats.map((constat, index) => (
                <li key={index}>{phraseConstat(constat)}</li>
              ))}
            </ul>
          )}
          <p className="text-sm text-fg-muted">
            {lignes.length > 0 &&
              `${lignes.length} ligne${lignes.length > 1 ? 's' : ''} en cause. `}
            Vérifier le fichier exporté de Dealer Business, ou transmettre ce détail à l’assistance.
          </p>
          <NomFichier nom={etat.nomFichier} />
        </div>
      </div>
      {lignes.length > 0 && (
        <Anomalies anomalies={lignes} legende="Lignes qui n’ont pas pu être lues" />
      )}
      <div>
        <button type="button" className="bouton bouton-principal px-6" onClick={onRecommencer}>
          <Icone nom="recommencer" className="h-[18px] w-[18px]" />
          Choisir un autre fichier
        </button>
      </div>
    </section>
  );
}

/** Paire terme/valeur des détails : transparente dans la grille, groupée en ligne sur écran bas. */
const PAIRE_DETAIL = 'contents ecran-bas:flex ecran-bas:gap-2';

/** Une tuile de chiffre clé (§6 « stat tiles »). */
function Tuile({
  terme,
  valeur,
  icone,
  testId,
}: {
  terme: string;
  valeur: string;
  icone: NomIcone;
  testId?: string | undefined;
}) {
  return (
    // Écran bas : tuile plus basse, jamais plus étroite que son intitulé (une seule rangée).
    <div className="flex min-w-0 flex-col gap-1.5 rounded-champ border border-border bg-surface px-4 py-3 ecran-bas:min-w-max ecran-bas:flex-1 ecran-bas:gap-1 ecran-bas:py-2">
      <dt className="surtitre flex items-center gap-1.5">
        <Icone nom={icone} className="h-4 w-4 text-accent" />
        {terme}
      </dt>
      <dd
        data-testid={testId}
        className="truncate text-[22px] leading-tight font-semibold tracking-tight text-fg tabular-nums ecran-bas:text-lg"
      >
        {valeur}
      </dd>
    </div>
  );
}

function TuileDetail({ detail }: { detail: Detail }) {
  return (
    <Tuile
      terme={detail.terme}
      valeur={detail.valeur}
      icone={detail.tuile ?? 'valeur'}
      testId={detail.testId}
    />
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
  const recapitulatif = config.recapitulatif(succes);
  const details = config.details(succes);
  const tuilesOutil = details.filter((d) => d.tuile !== undefined);
  const tuilesApresArticles = tuilesOutil.filter((d) => d.apresArticles === true);
  const tuilesFin = tuilesOutil.filter((d) => d.apresArticles !== true);
  const lignesDetail = details.filter((d) => d.tuile === undefined);
  return (
    <section aria-labelledby="titre-resultat" className="flex flex-1 flex-col gap-5">
      {/* Écran bas (< 900 px de haut) : carte resserrée — détails sur une ligne à côté du titre,
          tuiles plus basses sur une seule rangée — pour laisser voir l'aperçu (design-system §7). */}
      <div className="verre flex flex-col gap-5 p-5 lg:px-6 ecran-bas:gap-4 ecran-bas:py-4">
        <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4 ecran-bas:items-center ecran-bas:gap-y-2">
          <div className="flex min-w-0 items-start gap-4">
            <span
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-champ border border-accent/40 bg-accent-glow text-accent"
            >
              <Icone nom="succes" className="h-6 w-6" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <h2
                id="titre-resultat"
                ref={refTitre}
                tabIndex={-1}
                className="text-2xl leading-tight font-bold tracking-[-0.02em] text-fg"
              >
                {config.titreSucces}
              </h2>
              <p data-testid="recapitulatif" className="text-sm text-fg-muted tabular-nums">
                {formaterRecapitulatif(recapitulatif)}
              </p>
              {config.rappel !== undefined && (
                <p data-testid="rappel" className="flex items-center gap-1.5 text-sm text-fg-muted">
                  <Icone nom="filtre" className="h-4 w-4 text-fg-subtle" />
                  {config.rappel}
                </p>
              )}
            </div>
          </div>
          {/* Écran haut : liste en grille (terme | valeur). Écran bas : paires côte à côte. */}
          <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 text-sm ecran-bas:flex ecran-bas:flex-wrap ecran-bas:gap-x-6">
            {lignesDetail.map((detail) => (
              <div key={detail.terme} className={PAIRE_DETAIL}>
                <dt className="text-fg-subtle">{detail.terme}</dt>
                <dd
                  data-testid={detail.testId}
                  className={`font-medium break-words text-fg ${detail.numerique ? 'tabular-nums' : ''}`}
                >
                  {detail.valeur}
                </dd>
              </div>
            ))}
            <div className={PAIRE_DETAIL}>
              <dt className="text-fg-subtle">Fichier</dt>
              <dd className="max-w-[40ch] break-all text-fg-muted">{etat.nomFichier}</dd>
            </div>
          </dl>
        </div>

        <dl
          aria-label="Chiffres clés"
          className="grid grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))] gap-3 ecran-bas:flex ecran-bas:flex-wrap"
        >
          <Tuile
            terme={config.libelleArticles ?? 'Articles'}
            valeur={String(recapitulatif.nbArticles)}
            icone="articles"
          />
          {tuilesApresArticles.map((detail) => (
            <TuileDetail key={detail.terme} detail={detail} />
          ))}
          <Tuile terme="Sans casier" valeur={String(recapitulatif.nbSansCasier)} icone="casier" />
          <Tuile terme="Pages" valeur={String(recapitulatif.nbPages)} icone="pages" />
          {tuilesFin.map((detail) => (
            <TuileDetail key={detail.terme} detail={detail} />
          ))}
        </dl>

        <Actions
          generer={actions.generer}
          titreDocument={actions.titreDocument}
          libelleTelecharger={actions.libelleTelecharger}
          onRecommencer={onRecommencer}
        />
      </div>

      {avertissements.length > 0 && (
        <details className="encadre-avertissement group">
          <summary className="flex cursor-pointer items-center gap-3 font-medium text-fg">
            <Icone nom="avertissement" className="h-5 w-5 text-warning" />
            {avertissements.length} point{avertissements.length > 1 ? 's' : ''} à vérifier (non
            bloquant{avertissements.length > 1 ? 's' : ''})
          </summary>
          <div className="mt-4">
            <Anomalies anomalies={avertissements} legende="Points à vérifier, non bloquants" />
          </div>
        </details>
      )}

      <div className="flex flex-1 flex-col gap-2.5">
        <h3 className="surtitre">Aperçu, dans l’ordre d’impression</h3>
        {config.apercu(succes)}
      </div>
    </section>
  );
}
