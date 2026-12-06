'use client';

import { forwardRef, useEffect, useRef, useState, type DragEvent } from 'react';
import { Icone } from './Icone';

export interface DropzoneProps {
  /** Fichiers déposés ou choisis (le contrôle « un seul fichier » est fait par l'appelant). */
  onFichiers: (fichiers: File[]) => void;
  /** Invite principale, ex. « Glisser-déposer ici l’état « Ecarts d’inventaire » ». */
  invite: string;
  /** Nom accessible du champ fichier, ex. « Fichier PDF « Ecarts d’inventaire » ». */
  libelleFichier: string;
  desactive?: boolean;
  /** Types acceptés par le sélecteur de fichiers ; PDF par défaut (étapes 1 à 3). */
  accept?: string;
  /** Plusieurs fichiers à la fois (étape 4) ; un seul par défaut. */
  multiple?: boolean;
  /** Consigne sous l'invite ; par défaut celle des étapes PDF. */
  consigne?: string;
  /** Libellé du bouton ; « Choisir un fichier » par défaut. */
  libelleBouton?: string;
}

const CONSIGNE_PDF = 'Un seul fichier PDF exporté de Dealer Business, 10 Mo maximum.';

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
  {
    onFichiers,
    invite,
    libelleFichier,
    desactive = false,
    accept = 'application/pdf',
    multiple = false,
    consigne = CONSIGNE_PDF,
    libelleBouton = 'Choisir un fichier',
  },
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
        'group relative flex min-h-80 flex-col items-center justify-center gap-6 overflow-hidden rounded-depot border-2 border-dashed px-8 py-14 text-center backdrop-blur-xl transition-[border-color,background-color,box-shadow] duration-200 ease-premium',
        // Focus clavier sur le bouton : la zone entière s'éclaire aussi (focus-within).
        survol
          ? 'border-accent bg-accent-glow/40 shadow-halo'
          : 'border-border-strong bg-surface hover:border-accent/70 hover:bg-surface-strong hover:shadow-halo focus-within:border-accent/70 focus-within:shadow-halo',
        desactive ? 'opacity-60' : 'cursor-pointer',
      ].join(' ')}
    >
      <span
        aria-hidden="true"
        className={[
          'pointer-events-none flex h-16 w-16 items-center justify-center rounded-carte border transition-colors duration-200 ease-premium',
          survol
            ? 'border-accent/50 bg-accent-glow text-accent'
            : 'border-border-strong bg-surface-strong text-fg-muted group-hover:text-accent',
        ].join(' ')}
      >
        <Icone nom="depot" className="h-8 w-8" />
      </span>
      <div className="pointer-events-none flex flex-col gap-2">
        <p className="text-lg font-semibold text-fg">
          {survol ? `Relâcher pour déposer ${multiple ? 'les fichiers' : 'le fichier'}` : invite}
        </p>
        <p className="text-sm text-fg-muted">{consigne}</p>
      </div>
      <div className="pointer-events-none flex items-center gap-3 text-xs font-medium tracking-[0.08em] text-fg-subtle uppercase">
        <span className="h-px w-12 bg-border-strong" aria-hidden="true" />
        ou
        <span className="h-px w-12 bg-border-strong" aria-hidden="true" />
      </div>
      <button
        ref={refBouton}
        type="button"
        disabled={desactive}
        onClick={() => refInput.current?.click()}
        className="bouton bouton-principal px-6"
      >
        <Icone nom="fichier" className="h-[18px] w-[18px]" />
        {libelleBouton}
      </button>
      <input
        ref={refInput}
        type="file"
        accept={accept}
        multiple={multiple}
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
