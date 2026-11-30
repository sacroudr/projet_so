'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ID_CONTENU,
  NOM_APPLICATION,
  OUTILS,
  ORDRE_OUTILS,
  decouperLibelle,
} from '@/lib/app/outils';
import logoGueudet from '@/public/brand/gueudet-logo.png';
import { Icone } from './Icone';

/** Hauteur d'affichage du logo (px) ; la largeur suit le ratio du fichier (1000 × 467). */
const HAUTEUR_LOGO = 40;

/**
 * Libellé d'un onglet. Sous 1536 px de large (variante `2xl`), trois onglets ne tiennent pas
 * sur une ligne : chaque libellé est alors imprimé sur deux lignes fixes (decouperLibelle :
 * après « → », sinon au mot le plus équilibré), jamais tronqué, l'onglet prenant exactement la
 * largeur de sa plus longue ligne. Au-delà, une seule ligne. L'espace entre les deux moitiés
 * reste dans le texte : le nom accessible est le libellé complet.
 */
function LibelleOnglet({ libelle }: { libelle: string }) {
  const [premiere, seconde] = decouperLibelle(libelle);
  return (
    <span>
      <span className="block whitespace-nowrap 2xl:inline">{premiere}</span>{' '}
      <span className="block whitespace-nowrap 2xl:inline">{seconde}</span>
    </span>
  );
}

/** Une barre oblique finale éventuelle ne change pas la page (« /tri-liste/ » = « /tri-liste »). */
function normaliserChemin(chemin: string): string {
  return chemin.length > 1 ? chemin.replace(/\/+$/, '') : chemin;
}

/**
 * Barre du haut, commune à toutes les pages (design-system.md §6) : lien d'évitement, logo
 * Gueudet (lien vers l'accueil), nom de l'application et un onglet par outil, construit à partir
 * de la liste OUTILS (ajouter un outil n'oblige pas à toucher ce composant).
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

        <nav aria-label="Outils" className="ml-auto self-stretch">
          <ul className="flex h-full gap-1">
            {ORDRE_OUTILS.map((outil) => {
              const { href, libelle, icone, description } = OUTILS[outil];
              const actif = chemin === href;
              return (
                <li key={outil} className="flex">
                  <Link
                    href={href}
                    title={description}
                    aria-current={actif ? 'page' : undefined}
                    className={[
                      'group relative my-2.5 inline-flex items-center gap-2 rounded-champ px-3.5 text-left text-sm leading-tight font-medium transition-colors duration-200 ease-premium',
                      // Soulignement de l'onglet actif, posé sur la bordure basse de la barre.
                      "after:absolute after:inset-x-3 after:-bottom-2.5 after:h-0.5 after:rounded-full after:content-['']",
                      actif
                        ? 'text-accent after:bg-accent'
                        : 'text-fg-muted after:bg-transparent hover:bg-surface hover:text-fg',
                    ].join(' ')}
                  >
                    <Icone
                      nom={icone}
                      className={`h-[18px] w-[18px] ${actif ? 'text-accent' : 'text-fg-subtle group-hover:text-fg-muted'}`}
                    />
                    <LibelleOnglet libelle={libelle} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}
