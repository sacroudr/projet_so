import type { ReactNode } from 'react';
import { ID_CONTENU, OUTILS, ORDRE_OUTILS } from '@/lib/app/outils';
import type { Outil } from '@/lib/messages';
import { Icone } from './Icone';

export interface CadrePageProps {
  /** Outil de la page : pastille (numéro, icône, rubrique) tirée de la liste OUTILS. */
  outil: Outil;
  titre: string;
  sousTitre: string;
  children: ReactNode;
}

/** En-tête de page (pastille, titre, sous-titre) et zone centrale (§6, §7). */
export function CadrePage({ outil, titre, sousTitre, children }: CadrePageProps) {
  const { icone, rubrique } = OUTILS[outil];
  const numero = ORDRE_OUTILS.indexOf(outil) + 1;
  return (
    <>
      <header>
        <div className="conteneur flex flex-col items-start gap-2.5 pt-7 pb-5 ecran-bas:pt-5 ecran-bas:pb-4">
          <p className="surtitre inline-flex items-center gap-2 rounded-full border border-border bg-surface py-1 pr-3 pl-1.5 backdrop-blur-xl">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-accent-glow text-accent">
              <Icone nom={icone} className="h-3.5 w-3.5" />
            </span>
            <span>
              Outil {numero} <span aria-hidden="true">·</span> {rubrique}
            </span>
          </p>
          <h1 className="text-[32px] leading-tight font-bold tracking-[-0.02em] text-fg">
            {titre}
          </h1>
          <p className="max-w-[70ch] text-[15px] leading-normal text-fg-muted">{sousTitre}</p>
        </div>
      </header>

      {/* Écran haut : seule la zone centrale défile (navigation, en-tête et mention restent visibles).
          Écran bas : la page entière défile (layout.tsx). */}
      <main
        id={ID_CONTENU}
        tabIndex={-1}
        className="flex-1 ecran-haut:min-h-0 ecran-haut:overflow-y-auto"
      >
        <div className="conteneur flex min-h-full flex-col gap-6 pt-2 pb-10">{children}</div>
      </main>
    </>
  );
}

/** Rappel de confidentialité (traitement local), commun à toutes les pages. */
export function MentionConfidentialite() {
  return (
    <footer className="border-t border-border bg-bg-deep/60 backdrop-blur-xl">
      <p className="conteneur flex items-center gap-2 py-3.5 text-sm text-fg-subtle">
        <Icone nom="cadenas" className="h-4 w-4 text-fg-subtle" />
        Votre fichier est traité sur votre ordinateur, il n’est envoyé nulle part.
      </p>
    </footer>
  );
}
