'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import type { ControleStockTermine } from '@/lib/app/traiterControleStock';
import { CAUSES, CODES_CAUSES, type CodeCause } from '@/lib/domain/controleStock';
import {
  formaterMontant,
  formaterMontantSigne,
  formaterQuantite,
  formaterQuantiteSignee,
} from '@/lib/domain/formatControle';
import { Icone, Spinner, type NomIcone } from './Icone';
import { BadgeCause, TableauAnomaliesStock, type FiltreCause } from './TableauAnomaliesStock';

export interface ResultatControleStockProps {
  controle: ControleStockTermine;
  refTitre: RefObject<HTMLHeadingElement | null>;
  onModifier: () => void;
  onNouveau: () => void;
}

const TYPE_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Délai avant de révoquer l'URL blob du classeur téléchargé. */
const DELAI_REVOCATION_MS = 60_000;
const nombreFr = (n: number) => n.toLocaleString('fr-FR').replace(/ /g, ' ');

function Tuile({
  terme,
  valeur,
  icone,
  testId,
  alerte = false,
}: {
  terme: string;
  valeur: string;
  icone: NomIcone;
  testId: string;
  alerte?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-champ border border-border bg-surface px-4 py-3">
      <dt className="surtitre flex items-center gap-1.5">
        <Icone nom={icone} className={`h-4 w-4 ${alerte ? 'text-danger' : 'text-accent'}`} />
        {terme}
      </dt>
      <dd
        data-testid={testId}
        className="truncate text-[22px] leading-tight font-semibold tracking-tight whitespace-nowrap text-fg tabular-nums"
      >
        {valeur}
      </dd>
    </div>
  );
}

/** Bouton « Télécharger le contrôle (Excel) » : classeur généré au clic (module chargé à la demande). */
function BoutonExcel({ controle }: { controle: ControleStockTermine }) {
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const urls = useRef(new Set<string>());

  useEffect(() => {
    const actives = urls.current;
    return () => {
      actives.forEach((url) => URL.revokeObjectURL(url));
      actives.clear();
    };
  }, []);

  const telecharger = async () => {
    if (enCours) return;
    setEnCours(true);
    setErreur(null);
    try {
      const { genererClasseurControle } = await import('@/lib/generation/classeurControleStock');
      const octets = genererClasseurControle(controle);
      const url = URL.createObjectURL(new Blob([octets.slice()], { type: TYPE_XLSX }));
      urls.current.add(url);
      window.setTimeout(() => {
        URL.revokeObjectURL(url);
        urls.current.delete(url);
      }, DELAI_REVOCATION_MS);
      const lien = document.createElement('a');
      lien.href = url;
      lien.download = controle.nomFichier;
      lien.rel = 'noopener';
      document.body.append(lien);
      lien.click();
      lien.remove();
    } catch (cause) {
      console.error(cause);
      setErreur('Le classeur Excel n’a pas pu être préparé. Réessayer.');
    } finally {
      setEnCours(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="bouton bouton-principal px-6"
        onClick={() => void telecharger()}
        disabled={enCours}
        aria-busy={enCours}
      >
        {enCours ? <Spinner /> : <Icone nom="telecharger" />}
        {enCours ? 'Préparation…' : 'Télécharger le contrôle (Excel)'}
      </button>
      {erreur !== null && (
        <p role="alert" className="encadre-erreur flex basis-full items-start gap-3 text-sm">
          <Icone nom="erreur" className="mt-px h-5 w-5 text-danger" />
          {erreur}
        </p>
      )}
    </>
  );
}

/** Tableau de l'équation (§6) : quantité et valeur PMP, de l'initial à la différence. */
function Equation({ controle }: { controle: ControleStockTermine }) {
  const { equation } = controle.resultat;
  const lignes: Array<{
    operateur: string;
    libelle: string;
    qte: number | null;
    valeur: number | null;
    total?: boolean;
  }> = [
    {
      operateur: '',
      libelle: 'Stock initial',
      qte: equation.initial.qte,
      valeur: equation.initial.valeur,
    },
    {
      operateur: '−',
      libelle: equation.stockNegatif === null ? 'Stock négatif (non fourni)' : 'Stock négatif',
      qte: equation.stockNegatif?.qte ?? null,
      valeur: equation.stockNegatif?.valeur ?? null,
    },
    {
      operateur: '+',
      libelle: 'Écarts positifs',
      qte: equation.positifs.qte,
      valeur: equation.positifs.valeur,
    },
    {
      operateur: '−',
      libelle: 'Écarts négatifs',
      qte: equation.negatifs.qte,
      valeur: equation.negatifs.valeur,
    },
    {
      operateur: '=',
      libelle: 'Stock final théorique',
      qte: equation.theorique.qte,
      valeur: equation.theorique.valeur,
      total: true,
    },
    {
      operateur: '',
      libelle: 'Stock final DBS',
      qte: equation.final.qte,
      valeur: equation.final.valeur,
    },
  ];
  const cellule = 'px-4 py-2.5 text-right tabular-nums whitespace-nowrap';
  return (
    <section aria-labelledby="titre-equation" className="verre flex flex-col overflow-hidden">
      <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
        <Icone nom="equation" className="h-[18px] w-[18px] text-accent" />
        <h3 id="titre-equation" className="text-base font-semibold text-fg">
          Équation du stock
        </h3>
      </div>
      <table data-testid="equation" className="w-full border-separate border-spacing-0 text-sm">
        <caption className="sr-only">
          Stock initial moins stock négatif plus écarts positifs moins écarts négatifs égale stock
          final, en quantité et en valeur PMP
        </caption>
        <thead>
          <tr className="text-xs font-semibold tracking-[0.02em] text-fg-muted">
            <th scope="col" className="px-4 py-2 text-left font-semibold">
              <span className="sr-only">Ligne</span>
            </th>
            <th scope="col" className="px-4 py-2 text-right font-semibold">
              Quantité
            </th>
            <th scope="col" className="px-4 py-2 text-right font-semibold">
              Valeur PMP
            </th>
          </tr>
        </thead>
        <tbody>
          {lignes.map((l) => (
            <tr key={l.libelle} className={l.total ? 'font-semibold text-fg' : 'text-fg/90'}>
              <th
                scope="row"
                className={`px-4 py-2.5 text-left font-medium ${l.total ? 'border-t border-border-strong font-semibold' : ''}`}
              >
                <span className="inline-block w-4 text-fg-subtle" aria-hidden="true">
                  {l.operateur}
                </span>
                {l.operateur !== '' && (
                  <span className="sr-only">
                    {l.operateur === '−' ? 'moins ' : l.operateur === '+' ? 'plus ' : 'égale '}
                  </span>
                )}
                {l.libelle}
              </th>
              <td className={`${cellule} ${l.total ? 'border-t border-border-strong' : ''}`}>
                {l.qte === null ? '—' : formaterQuantite(l.qte)}
              </td>
              <td className={`${cellule} ${l.total ? 'border-t border-border-strong' : ''}`}>
                {l.valeur === null ? '—' : formaterMontant(l.valeur)}
              </td>
            </tr>
          ))}
          <tr
            data-testid="ligne-difference"
            className={controle.resultat.conforme ? 'text-fg' : 'bg-danger-bg text-fg'}
          >
            <th
              scope="row"
              className="border-t border-border-strong px-4 py-3 text-left font-semibold"
            >
              <span className="inline-flex items-center gap-1.5">
                <Icone
                  nom={controle.resultat.conforme ? 'succes' : 'avertissement'}
                  className={`h-4 w-4 ${controle.resultat.conforme ? 'text-accent' : 'text-danger'}`}
                />
                Différence
              </span>
              <span className="block text-xs font-normal text-fg-muted">final DBS − théorique</span>
            </th>
            <td
              className={`${cellule} border-t border-border-strong py-3 text-base font-semibold`}
              data-testid="difference-qte"
            >
              {formaterQuantiteSignee(equation.difference.qte)}
            </td>
            <td
              className={`${cellule} border-t border-border-strong py-3 text-base font-semibold`}
              data-testid="difference-valeur"
            >
              {formaterMontantSigne(equation.difference.valeur)}
            </td>
          </tr>
        </tbody>
      </table>
      {controle.resultat.valeurEcartsDbs !== null && (
        <p className="mt-auto border-t border-border px-5 py-3 text-[13px] leading-snug text-fg-muted">
          Valeur des écarts recalculée :{' '}
          <span className="whitespace-nowrap tabular-nums">
            {formaterMontantSigne(controle.resultat.valeurEcartsCalculee)}
          </span>{' '}
          · lue dans DBS :{' '}
          <span className="whitespace-nowrap tabular-nums">
            {formaterMontantSigne(Math.round(controle.resultat.valeurEcartsDbs * 100))}
          </span>
        </p>
      )}
    </section>
  );
}

/** Répartition des anomalies par cause probable ; chaque ligne filtre le tableau. */
function RepartitionCauses({
  controle,
  filtre,
  onFiltrer,
}: {
  controle: ControleStockTermine;
  filtre: FiltreCause;
  onFiltrer: (cause: CodeCause) => void;
}) {
  const { parCause } = controle.resultat;
  const maximum = Math.max(1, ...CODES_CAUSES.map((c) => Math.abs(parCause[c].valeur)));
  return (
    <section aria-labelledby="titre-causes" className="verre flex flex-col overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <h3 id="titre-causes" className="text-base font-semibold text-fg">
          Répartition par cause probable
        </h3>
        <p className="text-xs text-fg-subtle">Choisir une cause pour filtrer la liste</p>
      </div>
      <ul className="flex flex-col py-1.5" data-testid="repartition-causes">
        {CODES_CAUSES.map((code) => {
          const cause = parCause[code];
          const actif = filtre === code;
          const part = (Math.abs(cause.valeur) / maximum) * 100;
          return (
            <li key={code}>
              <button
                type="button"
                onClick={() => onFiltrer(code)}
                aria-pressed={actif}
                disabled={cause.nb === 0}
                data-cause={code}
                className={[
                  'group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 px-5 py-2 text-left transition-colors duration-200 ease-premium disabled:cursor-default disabled:opacity-50',
                  actif ? 'bg-accent-glow/35' : 'hover:bg-surface-strong',
                ].join(' ')}
              >
                <BadgeCause code={code} actif={actif} />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="truncate text-sm text-fg" title={CAUSES[code].libelle}>
                    {CAUSES[code].libelle}
                  </span>
                  <span
                    className="h-1 w-full overflow-hidden rounded-full bg-surface-strong"
                    aria-hidden="true"
                  >
                    <span
                      className="block h-full rounded-full bg-accent/70"
                      style={{ width: `${cause.nb === 0 ? 0 : Math.max(2, part)}%` }}
                    />
                  </span>
                </span>
                <span className="flex flex-col items-end text-right tabular-nums whitespace-nowrap">
                  <span className="text-sm font-semibold text-fg">
                    {cause.nb} article{cause.nb > 1 ? 's' : ''}
                  </span>
                  <span className="text-xs text-fg-muted">
                    {cause.qte !== 0 ? `${formaterQuantiteSignee(cause.qte)} · ` : ''}
                    {formaterMontantSigne(cause.valeur)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Résultat du contrôle (§6) : verdict (icône + texte), chiffres clés, téléchargement du classeur,
 * équation, répartition par cause et liste des anomalies filtrable.
 */
export function ResultatControleStock({
  controle,
  refTitre,
  onModifier,
  onNouveau,
}: ResultatControleStockProps) {
  const [filtre, setFiltre] = useState<FiltreCause>('toutes');
  const refTableau = useRef<HTMLElement>(null);
  const { resultat } = controle;
  const { equation, conforme } = resultat;

  const filtrerDepuisRepartition = (cause: CodeCause) => {
    setFiltre((actuel) => (actuel === cause ? 'toutes' : cause));
    refTableau.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section aria-labelledby="titre-resultat" className="flex flex-col gap-5">
      <div className="verre flex flex-col gap-5 p-5 lg:px-6">
        <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
          <div className="flex min-w-0 items-start gap-4">
            <span
              aria-hidden="true"
              className={[
                'flex h-12 w-12 shrink-0 items-center justify-center rounded-champ border',
                conforme
                  ? 'border-accent/40 bg-accent-glow text-accent'
                  : 'border-danger/40 bg-danger-bg text-danger',
              ].join(' ')}
            >
              <Icone nom={conforme ? 'succes' : 'erreur'} className="h-7 w-7" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <p className="surtitre">Verdict du contrôle</p>
              <h2
                id="titre-resultat"
                ref={refTitre}
                tabIndex={-1}
                data-testid="verdict"
                className="text-2xl leading-tight font-bold tracking-[-0.02em] text-fg"
              >
                {conforme ? 'Conforme' : 'Non conforme'}
              </h2>
              <p className="max-w-[68ch] text-sm text-fg-muted">
                {conforme
                  ? 'Stock initial − stock négatif + écarts positifs − écarts négatifs = stock final DBS, en quantité et en valeur PMP (à 0,01 € près).'
                  : `Le stock final DBS ne correspond pas au stock initial corrigé des écarts : ${formaterQuantiteSignee(equation.difference.qte)} en quantité, ${formaterMontantSigne(equation.difference.valeur)} en valeur PMP.`}
              </p>
            </div>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 text-sm">
            <dt className="text-fg-subtle">Site</dt>
            <dd data-testid="site" className="font-medium text-fg">
              {controle.site}
            </dd>
            <dt className="text-fg-subtle">Stock au</dt>
            <dd data-testid="date-stock" className="font-medium text-fg tabular-nums">
              {controle.dateStock}
            </dd>
            <dt className="text-fg-subtle">Fichiers</dt>
            <dd className="text-fg-muted">
              {controle.sources.length} classeur{controle.sources.length > 1 ? 's' : ''}
              {resultat.avecPa ? ', dont les stocks au PA' : ''}
            </dd>
          </dl>
        </div>

        <dl
          aria-label="Chiffres clés"
          className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3"
        >
          <Tuile
            terme="Articles contrôlés"
            valeur={nombreFr(resultat.nombres.controles)}
            icone="articles"
            testId="tuile-articles"
          />
          <Tuile
            terme="Anomalies"
            valeur={nombreFr(resultat.anomalies.length)}
            icone="avertissement"
            testId="tuile-anomalies"
            alerte={resultat.anomalies.length > 0}
          />
          <Tuile
            terme="Écart quantité"
            valeur={formaterQuantiteSignee(equation.difference.qte)}
            icone="numero"
            testId="tuile-ecart-qte"
          />
          <Tuile
            terme="Écart valeur"
            valeur={formaterMontantSigne(equation.difference.valeur)}
            icone="valeur"
            testId="tuile-ecart-valeur"
          />
        </dl>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border pt-5">
          <BoutonExcel controle={controle} />
          <button type="button" className="bouton bouton-secondaire" onClick={onModifier}>
            <Icone nom="tableur" className="h-[18px] w-[18px]" />
            Modifier les fichiers
          </button>
          <p className="flex min-w-0 flex-col text-[13px] leading-snug text-fg-muted">
            <span className="truncate font-medium text-fg" data-testid="nom-classeur">
              {controle.nomFichier}
            </span>
            <span>Synthèse · Anomalies · Tous les articles</span>
          </p>
          <button type="button" className="bouton bouton-discret ml-auto" onClick={onNouveau}>
            <Icone nom="recommencer" className="h-[18px] w-[18px]" />
            Nouveau contrôle
          </button>
        </div>
      </div>

      {controle.avertissements.length > 0 && (
        <details className="encadre-avertissement">
          <summary className="flex cursor-pointer items-center gap-3 font-medium text-fg">
            <Icone nom="avertissement" className="h-5 w-5 text-warning" />
            {controle.avertissements.length} point{controle.avertissements.length > 1 ? 's' : ''} à
            vérifier
          </summary>
          <ul className="mt-3 flex list-disc flex-col gap-1 pl-5 text-sm">
            {controle.avertissements.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </details>
      )}

      <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Equation controle={controle} />
        <RepartitionCauses
          controle={controle}
          filtre={filtre}
          onFiltrer={filtrerDepuisRepartition}
        />
      </div>

      <TableauAnomaliesStock
        refSection={refTableau}
        resultat={resultat}
        filtre={filtre}
        onFiltre={setFiltre}
      />
    </section>
  );
}
