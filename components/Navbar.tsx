'use client';

import { Fragment } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ID_CONTENU,
  NOM_APPLICATION,
  NOM_NAVIGATION_ETAPES,
  OUTILS,
  ORDRE_OUTILS,
  intituleEtape,
  numeroEtape,
} from '@/lib/app/outils';
import logoGueudet from '@/public/brand/gueudet-logo.png';

/** Hauteur d'affichage du logo (px) ; la largeur suit le ratio du fichier (1000 × 467). */
const HAUTEUR_LOGO = 40;

/**
 * Libellé d'une étape, toujours sur une seule ligne (demande de la cliente du 30/11/2026) :
 * le parcours a sa propre rangée, sur toute la largeur du conteneur, sous le logo. Avec 4 étapes,
 * les titres complets ne tiennent sur une ligne qu'à partir de 1536 px : en dessous, le libellé
 * court (extrait du titre complet) est affiché ; le nom accessible reste le titre complet.
 */
function LibelleOnglet({ libelle, libelleCourt }: { libelle: string; libelleCourt?: string }) {
  return (
    <span data-libelle-etape="" className="whitespace-nowrap">
      {libelleCourt === undefined ? (
        libelle
      ) : (
        <>
          <span className="min-[1536px]:hidden">{libelleCourt}</span>
          <span className="hidden min-[1536px]:inline">{libelle}</span>
        </>
      )}
    </span>
  );
}

/**
 * Numéro d'étape dans une pastille ronde. Étape active : pastille pleine `--primary` (chiffre
 * blanc, 5,2:1) cerclée d'un halo menthe ; autres étapes : pastille cerclée, chiffre
 * `--fg-muted`, qui s'éclaire au survol. Décorative pour les lecteurs d'écran (le numéro est
 * dans le nom accessible du lien).
 */
function PastilleEtape({ numero, actif }: { numero: number; actif: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={[
        'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums transition-colors duration-200 ease-premium',
        actif
          ? 'bg-primary text-on-primary shadow-[0_0_0_3px_var(--accent-glow)]'
          : 'border border-fg-subtle/45 text-fg-muted group-hover:border-accent/60 group-hover:text-fg',
      ].join(' ')}
    >
      {numero}
    </span>
  );
}

/** Trait fin entre deux étapes : marque la continuité du parcours (décoratif). */
function ConnecteurEtapes() {
  return (
    <span
      aria-hidden="true"
      data-connecteur-etapes=""
      className="mx-1 h-px w-full rounded-full bg-fg-subtle/35 min-[1104px]:mx-1.5 min-[1280px]:mx-2"
    />
  );
}

/** Une barre oblique finale éventuelle ne change pas la page (« /tri-liste/ » = « /tri-liste »). */
function normaliserChemin(chemin: string): string {
  return chemin.length > 1 ? chemin.replace(/\/+$/, '') : chemin;
}

/**
 * Barre du haut, commune à toutes les pages (design-system.md §6) : lien d'évitement, logo
 * Gueudet (lien vers l'accueil), nom de l'application et le parcours en étapes numérotées
 * (« stepper »), construit à partir de OUTILS / ORDRE_OUTILS (ajouter une étape n'oblige pas à
 * toucher ce composant).
 */
export function Navbar() {
  const chemin = normaliserChemin(usePathname() ?? '/');
  return (
    <div className="sticky top-0 z-20 border-b border-border bg-bg-deep/70 backdrop-blur-xl">
      <a
        href={`#${ID_CONTENU}`}
        // Hors écran tant qu'il n'a pas le focus clavier (1re tabulation de la page).
        className="bouton bouton-principal absolute top-2.5 left-4 z-30 -translate-y-24 focus:translate-y-0"
      >
        Aller au contenu
      </a>
      {/* Rangée 1 : identité (logo Gueudet + nom de l'application). */}
      <div className="conteneur flex h-14 items-center gap-4">
        <Link href="/" className="-m-1.5 rounded-champ p-1.5">
          <Image
            src={logoGueudet}
            alt="Gueudet"
            height={HAUTEUR_LOGO}
            priority
            unoptimized
            // Logo noir sur transparent, rendu blanc (§2) sans autre recoloration.
            className="w-auto brightness-0 invert"
            style={{ height: HAUTEUR_LOGO }}
          />
        </Link>
        <span aria-hidden="true" className="h-6 w-px bg-border-strong" />
        <span className="text-sm font-medium tracking-tight text-fg-muted">{NOM_APPLICATION}</span>
      </div>

      {/* Rangée 2 : le parcours en étapes, sur toute la largeur, chaque titre sur une ligne. */}
      <div className="border-t border-border">
        <nav aria-label={NOM_NAVIGATION_ETAPES} className="conteneur h-12">
          {/* Liste ordonnée : le parcours a un ordre (étape 1, 2, 3) ; chaque étape reste
              librement accessible (simple navigation, pas un assistant bloquant). */}
          <ol className="flex h-full items-center">
            {ORDRE_OUTILS.map((outil, index) => {
              const { href, libelle, libelleCourt, description } = OUTILS[outil];
              const actif = chemin === href;
              return (
                <Fragment key={outil}>
                  {/* Connecteur dans son propre élément : les traits entre étapes ont tous la
                      même longueur, quelle que soit la longueur des titres. */}
                  {index > 0 && (
                    <li aria-hidden="true" className="flex h-full min-w-2 flex-1 items-center">
                      <ConnecteurEtapes />
                    </li>
                  )}
                  <li className="flex h-full shrink-0 items-center">
                    <Link
                      href={href}
                      title={description}
                      // Nom accessible : « Étape N : <titre complet> », quel que soit le libellé
                      // visible (le chiffre de la pastille est décoratif).
                      aria-label={`${intituleEtape(outil)} : ${libelle}`}
                      aria-current={actif ? 'page' : undefined}
                      className={[
                        // Taille du texte par largeur (4 titres sur une ligne, design-system §6) :
                        // 12,5 px < 1104 px · 13 px < 1280 px · 14 px < 1536 px (libellés courts) ;
                        // 13 px < 2560 px · 14 px au-delà (titres complets).
                        'group relative inline-flex shrink-0 items-center gap-1.5 rounded-champ py-1.5 pr-2 pl-1 text-[12.5px] leading-tight font-medium whitespace-nowrap transition-colors duration-200 ease-premium min-[1104px]:text-[13px] min-[1280px]:gap-2 min-[1280px]:pr-2.5 min-[1280px]:pl-1.5 min-[1280px]:text-sm min-[1536px]:text-[13px] min-[2560px]:text-sm',
                        // Soulignement de l'étape active, posé sur la bordure basse de la barre.
                        "after:absolute after:inset-x-1.5 after:-bottom-[9px] after:h-0.5 after:rounded-full after:content-['']",
                        actif
                          ? 'text-accent after:bg-accent'
                          : 'text-fg-muted after:bg-transparent hover:bg-surface hover:text-fg',
                      ].join(' ')}
                    >
                      <PastilleEtape numero={numeroEtape(outil)} actif={actif} />
                      <LibelleOnglet libelle={libelle} libelleCourt={libelleCourt} />
                    </Link>
                  </li>
                </Fragment>
              );
            })}
          </ol>
        </nav>
      </div>
    </div>
  );
}
