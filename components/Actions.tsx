'use client';

import { useEffect, useRef, useState } from 'react';
import type { ListeComptage } from '@/lib/generation/documentDbs';
import { MESSAGES } from '@/lib/messages';

export interface ActionsProps {
  /** Génère le PDF (appelé à chaque clic, pour dater la liste de l'instant, RG-13). */
  generer: () => Promise<ListeComptage>;
  /** Titre de l'onglet d'impression, identique à la métadonnée Title du PDF. */
  titreDocument: string;
  /** Libellé du bouton principal, ex. « Télécharger la liste de comptage ». */
  libelleTelecharger: string;
  onRecommencer: () => void;
}

type Action = 'telecharger' | 'imprimer';

/**
 * Délai avant de révoquer une URL blob : laisse au téléchargement ou au nouvel onglet le temps
 * de lire le PDF. Les URL restantes sont révoquées quand le composant disparaît.
 */
const DELAI_REVOCATION_MS = 60_000;
const TYPE_PDF = 'application/pdf';

/**
 * Boutons Télécharger / Imprimer / Traiter un autre fichier (US-08).
 * Le PDF est généré à chaque clic, avec la date de génération de l'instant (RG-13).
 */
export function Actions({
  generer,
  titreDocument,
  libelleTelecharger,
  onRecommencer,
}: ActionsProps) {
  const [enCours, setEnCours] = useState<Action | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const urlsActives = useRef(new Set<string>());

  useEffect(() => {
    const urls = urlsActives.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const creerUrl = (octets: Uint8Array): string => {
    // Copie dans un ArrayBuffer neuf : Blob n'accepte pas un tampon partagé (typage DOM strict).
    const url = URL.createObjectURL(new Blob([octets.slice()], { type: TYPE_PDF }));
    urlsActives.current.add(url);
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
      urlsActives.current.delete(url);
    }, DELAI_REVOCATION_MS);
    return url;
  };

  const executer = async (action: Action) => {
    if (enCours !== null) return;
    setErreur(null);
    // Onglet ouvert dès le clic (geste utilisateur), sinon le navigateur le bloquerait
    // après l'attente de la génération.
    const onglet = action === 'imprimer' ? window.open('', '_blank') : null;
    if (action === 'imprimer' && onglet === null) {
      setErreur(MESSAGES.fenetreBloquee);
      return;
    }
    if (onglet !== null) {
      // Même titre que le PDF (métadonnée Title), que l'onglet garde une fois le PDF affiché.
      onglet.document.title = titreDocument;
      onglet.document.body.textContent = 'Préparation de la liste de comptage…';
    }
    setEnCours(action);
    try {
      const liste = await generer();
      const url = creerUrl(liste.octets);
      if (onglet !== null) {
        onglet.location.href = url;
      } else {
        const lien = document.createElement('a');
        lien.href = url;
        lien.download = liste.nomFichier;
        lien.rel = 'noopener';
        document.body.append(lien);
        lien.click();
        lien.remove();
      }
    } catch (cause) {
      console.error(cause);
      onglet?.close();
      setErreur(MESSAGES.generationImpossible);
    } finally {
      setEnCours(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="bouton bouton-principal"
          onClick={() => void executer('telecharger')}
          disabled={enCours !== null}
          aria-busy={enCours === 'telecharger'}
        >
          <IconeTelecharger />
          {enCours === 'telecharger' ? 'Préparation…' : libelleTelecharger}
        </button>
        <button
          type="button"
          className="bouton bouton-secondaire"
          onClick={() => void executer('imprimer')}
          disabled={enCours !== null}
          aria-busy={enCours === 'imprimer'}
        >
          <IconeImprimer />
          {enCours === 'imprimer' ? 'Préparation…' : 'Imprimer'}
        </button>
        <button type="button" className="bouton bouton-discret ml-auto" onClick={onRecommencer}>
          Traiter un autre fichier
        </button>
      </div>
      <p className="text-sm text-slate-600">
        Imprimez en A4, en <strong className="font-semibold">taille réelle</strong> (pas « Ajuster à
        la page »).
      </p>
      {erreur !== null && (
        <p role="alert" className="encadre-erreur text-sm">
          {erreur}
        </p>
      )}
    </div>
  );
}

const PROPS_ICONE = {
  'aria-hidden': true,
  viewBox: '0 0 24 24',
  className: 'h-5 w-5 shrink-0',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

function IconeTelecharger() {
  return (
    <svg {...PROPS_ICONE}>
      <path d="M12 4v11" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 20h14" />
    </svg>
  );
}

function IconeImprimer() {
  return (
    <svg {...PROPS_ICONE}>
      <path d="M7 9V4h10v5" />
      <rect x="4" y="9" width="16" height="7" rx="1.5" />
      <path d="M7 14h10v6H7z" />
    </svg>
  );
}
