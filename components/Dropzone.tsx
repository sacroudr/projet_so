'use client';

import { forwardRef, useEffect, useRef, useState, type DragEvent } from 'react';

export interface DropzoneProps {
  /** Fichiers déposés ou choisis (le contrôle « un seul fichier » est fait par l'appelant). */
  onFichiers: (fichiers: File[]) => void;
  /** Invite principale, ex. « Glissez-déposez ici l’état « Ecarts d’inventaire » ». */
  invite: string;
  /** Nom accessible du champ fichier, ex. « Fichier PDF « Ecarts d’inventaire » ». */
  libelleFichier: string;
  desactive?: boolean;
}

/** Le glisser-déposer transporte-t-il des fichiers (et non du texte ou un lien) ? */
function contientFichiers(evenement: DragEvent | globalThis.DragEvent): boolean {
  return Array.from(evenement.dataTransfer?.types ?? []).includes('Files');
}

/**
 * Dépôt du PDF par glisser-déposer ou bouton « Choisir un fichier » (US-01).
 * Le bouton est l'élément focalisable : la zone reste utilisable au clavier.
 * La ref transmise pointe vers ce bouton (retour du focus après « Traiter un autre fichier »).
 */
export const Dropzone = forwardRef<HTMLButtonElement, DropzoneProps>(function Dropzone(
  { onFichiers, invite, libelleFichier, desactive = false },
  refBouton,
) {
  const refInput = useRef<HTMLInputElement>(null);
  const [survol, setSurvol] = useState(false);
  // Compteur dragenter/dragleave : les enfants de la zone déclenchent leurs propres événements.
  const profondeurSurvol = useRef(0);

  // Un fichier lâché à côté de la zone ne doit pas remplacer la page par le PDF.
  useEffect(() => {
    const empecher = (evenement: globalThis.DragEvent) => {
      if (contientFichiers(evenement)) evenement.preventDefault();
    };
    window.addEventListener('dragover', empecher);
    window.addEventListener('drop', empecher);
    return () => {
      window.removeEventListener('dragover', empecher);
      window.removeEventListener('drop', empecher);
    };
  }, []);

  const transmettre = (liste: FileList | null) => {
    if (desactive || liste === null) return;
    onFichiers(Array.from(liste));
  };

  const surEntree = (evenement: DragEvent<HTMLDivElement>) => {
    if (!contientFichiers(evenement)) return;
    evenement.preventDefault();
    profondeurSurvol.current++;
    if (!desactive) setSurvol(true);
  };
  const surSortie = () => {
    profondeurSurvol.current = Math.max(0, profondeurSurvol.current - 1);
    if (profondeurSurvol.current === 0) setSurvol(false);
  };
  const surDepot = (evenement: DragEvent<HTMLDivElement>) => {
    evenement.preventDefault();
    profondeurSurvol.current = 0;
    setSurvol(false);
    transmettre(evenement.dataTransfer.files);
  };

  return (
    <div
      data-testid="zone-depot"
      onDragEnter={surEntree}
      onDragOver={(e) => {
        if (contientFichiers(e)) e.preventDefault();
      }}
      onDragLeave={surSortie}
      onDrop={surDepot}
      onClick={(e) => {
        // Clic n'importe où dans la zone ; le bouton gère déjà son propre clic.
        if (e.target === e.currentTarget && !desactive) refInput.current?.click();
      }}
      className={[
        'flex min-h-72 flex-col items-center justify-center gap-5 rounded-lg border-2 border-dashed px-8 py-12 text-center transition-colors',
        survol ? 'border-blue-700 bg-blue-50' : 'border-slate-300 bg-white hover:border-slate-400',
        desactive ? 'opacity-60' : 'cursor-pointer',
      ].join(' ')}
    >
      <IconeDocument />
      <div className="pointer-events-none flex flex-col gap-1">
        <p className="text-lg font-semibold text-slate-900">
          {survol ? 'Relâchez pour déposer le fichier' : invite}
        </p>
        <p className="text-slate-600">
          Un seul fichier PDF exporté de Dealer Business, 10 Mo maximum.
        </p>
      </div>
      <div className="pointer-events-none flex items-center gap-3 text-sm text-slate-500">
        <span className="h-px w-12 bg-slate-300" aria-hidden="true" />
        ou
        <span className="h-px w-12 bg-slate-300" aria-hidden="true" />
      </div>
      <button
        ref={refBouton}
        type="button"
        disabled={desactive}
        onClick={() => refInput.current?.click()}
        className="bouton bouton-principal"
      >
        Choisir un fichier
      </button>
      <input
        ref={refInput}
        type="file"
        accept="application/pdf"
        aria-label={libelleFichier}
        tabIndex={-1}
        className="sr-only"
        disabled={desactive}
        onChange={(e) => {
          transmettre(e.target.files);
          // Permet de redéposer le même fichier après une erreur.
          e.target.value = '';
        }}
      />
    </div>
  );
});

function IconeDocument() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="pointer-events-none h-12 w-12 text-slate-400"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M12 17v-6" />
      <path d="m9 14 3-3 3 3" />
    </svg>
  );
}
