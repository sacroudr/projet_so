'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ID_CONTENU,
  NOM_APPLICATION,
  NOM_NAVIGATION_ETAPES,
  OUTILS,
  ORDRE_OUTILS,
  decouperLibelle,
  intituleEtape,
  numeroEtape,
} from '@/lib/app/outils';
import logoGueudet from '@/public/brand/gueudet-logo.png';

/** Hauteur d'affichage du logo (px) ; la largeur suit le ratio du fichier (1000 × 467). */
const HAUTEUR_LOGO = 40;

/**
 * Libellé d'un onglet. Sous 2560 px de large (variante `min-[2560px]`), trois onglets ne tiennent pas
 * sur une ligne : chaque libellé est alors imprimé sur deux lignes fixes (decouperLibelle :
 * après « → », sinon au mot le plus équilibré), jamais tronqué, l'onglet prenant exactement la
 * largeur de sa plus longue ligne. Au-delà, une seule ligne. L'espace entre les deux moitiés
 * reste dans le texte : le nom accessible est le libellé complet.
 */
function LibelleOnglet({ libelle }: { libelle: string }) {
  const [premiere, seconde] = decouperLibelle(libelle);
  return (
    <span data-libelle-etape="">
      <span className="block whitespace-nowrap min-[2560px]:inline">{premiere}</span>{' '}
      <span className="block whitespace-nowrap min-[2560px]:inline">{seconde}</span>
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
      className="mx-1 h-px w-4 shrink-0 rounded-full bg-fg-subtle/35 min-[2560px]:w-5"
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
      <div className="conteneur flex h-16 items-center gap-6">
        <div className="flex shrink-0 items-center gap-4">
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
          <span className="text-sm font-medium tracking-tight text-fg-muted">
            {NOM_APPLICATION}
          </span>
        </div>

        <nav aria-label={NOM_NAVIGATION_ETAPES} className="ml-auto self-stretch">
          {/* Liste ordonnée : le parcours a un ordre (étape 1, 2, 3) ; chaque étape reste
              librement accessible (simple navigation, pas un assistant bloquant). */}
          <ol className="flex h-full items-center">
            {ORDRE_OUTILS.map((outil, index) => {
              const { href, libelle, description } = OUTILS[outil];
              const actif = chemin === href;
              return (
                <li key={outil} className="flex h-full items-center">
                  {index > 0 && <ConnecteurEtapes />}
                  <Link
                    href={href}
                    title={description}
                    aria-current={actif ? 'page' : undefined}
                    className={[
                      'group relative my-2.5 inline-flex items-center gap-2 rounded-champ py-1.5 pr-3 pl-2 text-left text-sm leading-tight font-medium transition-colors duration-200 ease-premium',
                      // Soulignement de l'étape active, posé sur la bordure basse de la barre.
                      "after:absolute after:inset-x-2 after:-bottom-2.5 after:h-0.5 after:rounded-full after:content-['']",
                      actif
                        ? 'text-accent after:bg-accent'
                        : 'text-fg-muted after:bg-transparent hover:bg-surface hover:text-fg',
                    ].join(' ')}
                  >
                    <PastilleEtape numero={numeroEtape(outil)} actif={actif} />
                    {/* Nom accessible : « Étape N : <libellé> » (le chiffre de la pastille est décoratif). */}
                    <span className="sr-only">{intituleEtape(outil)} : </span>
                    <LibelleOnglet libelle={libelle} />
                  </Link>
                </li>
              );
            })}
          </ol>
        </nav>
      </div>
    </div>
  );
}
