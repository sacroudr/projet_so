'use client';

import { useEffect, useRef, useState } from 'react';
import {
  choisirModeImpression,
  imprimerDansCadre,
  urlOngletImpression,
  type LibererImpression,
} from '@/lib/app/impression';
import type { ListeComptage } from '@/lib/generation/documentDbs';
import { MESSAGES } from '@/lib/messages';
import { Icone, Spinner } from './Icone';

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
 * Délai avant de révoquer une URL blob : laisse au téléchargement, au nouvel onglet ou au cadre
 * d'impression le temps de lire le PDF. Les URL restantes sont révoquées quand le composant
 * disparaît.
 */
const DELAI_REVOCATION_MS = 60_000;
const TYPE_PDF = 'application/pdf';

/**
 * Boutons Télécharger / Imprimer / Traiter un autre fichier (US-08).
 * Le PDF est généré à chaque clic, avec la date de génération de l'instant (RG-13).
 * Imprimer garde le nom du fichier quel que soit le navigateur : voir lib/app/impression.ts.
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
  /** Cadre de la dernière impression (Chromium), retiré à l'impression suivante ou au démontage. */
  const libererImpression = useRef<LibererImpression | null>(null);

  useEffect(() => {
    const urls = urlsActives.current;
    const impression = libererImpression;
    return () => {
      impression.current?.();
      impression.current = null;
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

  const telechargerSousNom = (url: string, nomFichier: string) => {
    const lien = document.createElement('a');
    lien.href = url;
    lien.download = nomFichier;
    lien.rel = 'noopener';
    document.body.append(lien);
    lien.click();
    lien.remove();
  };

  const executer = async (action: Action) => {
    if (enCours !== null) return;
    setErreur(null);
    const mode = action === 'imprimer' ? choisirModeImpression(navigator) : null;
    // Mode onglet : onglet ouvert dès le clic (geste utilisateur), sinon le navigateur le
    // bloquerait après l'attente de la génération.
    const onglet = mode === 'onglet' ? window.open('', '_blank') : null;
    if (mode === 'onglet' && onglet === null) {
      setErreur(MESSAGES.fenetreBloquee);
      return;
    }
    if (onglet !== null) {
      // Même titre que le PDF (métadonnée Title), que l'onglet garde une fois le PDF affiché.
      onglet.document.title = titreDocument;
      onglet.document.body.textContent = 'Préparation de la liste de comptage…';
    }
    setEnCours(action);
    let liste: ListeComptage;
    try {
      liste = await generer();
    } catch (cause) {
      console.error(cause);
      onglet?.close();
      setErreur(MESSAGES.generationImpossible);
      setEnCours(null);
      return;
    }
    try {
      const url = creerUrl(liste.octets);
      if (onglet !== null) {
        onglet.location.href = urlOngletImpression(url, liste.nomFichier);
      } else if (mode === 'cadre') {
        libererImpression.current?.();
        libererImpression.current = null;
        libererImpression.current = await imprimerDansCadre(url, titreDocument);
      } else {
        // Télécharger, ou Imprimer sans visionneuse PDF (mode « telechargement »).
        telechargerSousNom(url, liste.nomFichier);
      }
    } catch (cause) {
      console.error(cause);
      onglet?.close();
      setErreur(
        action === 'imprimer' ? MESSAGES.impressionImpossible : MESSAGES.generationImpossible,
      );
    } finally {
      setEnCours(null);
    }
  };

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-5 ecran-bas:pt-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          className="bouton bouton-principal px-6"
          onClick={() => void executer('telecharger')}
          disabled={enCours !== null}
          aria-busy={enCours === 'telecharger'}
        >
          {enCours === 'telecharger' ? <Spinner /> : <Icone nom="telecharger" />}
          {enCours === 'telecharger' ? 'Préparation…' : libelleTelecharger}
        </button>
        <button
          type="button"
          className="bouton bouton-secondaire"
          onClick={() => void executer('imprimer')}
          disabled={enCours !== null}
          aria-busy={enCours === 'imprimer'}
        >
          {enCours === 'imprimer' ? <Spinner /> : <Icone nom="imprimer" />}
          {enCours === 'imprimer' ? 'Préparation…' : 'Imprimer'}
        </button>
        {/* Écran étroit : la consigne passe sous les boutons (ordre visuel seul, elle n'est pas
            focalisable) plutôt que de renvoyer « Traiter un autre fichier » à la ligne. */}
        <p className="max-w-[34ch] text-[13px] leading-snug text-fg-muted etroit:order-last etroit:max-w-none etroit:basis-full">
          Imprimer en A4, en <strong className="font-semibold text-fg">taille réelle</strong> (pas
          «&nbsp;Ajuster à la page&nbsp;»).
        </p>
        <button type="button" className="bouton bouton-discret ml-auto" onClick={onRecommencer}>
          <Icone nom="recommencer" className="h-[18px] w-[18px]" />
          Traiter un autre fichier
        </button>
      </div>
      {erreur !== null && (
        <p role="alert" className="encadre-erreur flex items-start gap-3 text-sm">
          <Icone nom="erreur" className="mt-px h-5 w-5 text-danger" />
          {erreur}
        </p>
      )}
    </div>
  );
}
