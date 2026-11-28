import type { ReactNode } from 'react';

export interface CadrePageProps {
  titre: string;
  sousTitre: string;
  children: ReactNode;
}

/** En-tête (titre et sous-titre propres à la page) et zone centrale défilante. */
export function CadrePage({ titre, sousTitre, children }: CadrePageProps) {
  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="conteneur flex flex-col gap-1 py-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{titre}</h1>
          <p className="text-slate-600">{sousTitre}</p>
        </div>
      </header>

      {/* Seule la zone centrale défile : navigation, en-tête et mention de confidentialité restent visibles. */}
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="conteneur flex min-h-full flex-col gap-6 py-8">{children}</div>
      </main>
    </>
  );
}

/** Rappel de confidentialité (traitement local), commun à toutes les pages. */
export function MentionConfidentialite() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <p className="conteneur flex items-center gap-2 py-4 text-sm text-slate-600">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-4 w-4 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="5" y="11" width="14" height="9" rx="1.5" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
        Votre fichier est traité sur votre ordinateur, il n’est envoyé nulle part.
      </p>
    </footer>
  );
}
