import type { Outil } from '../messages';

/** Onglets du site (barre de navigation, renvois des messages d'erreur). */
export interface DescriptionOutil {
  href: string;
  /** Libellé de l'onglet. */
  libelle: string;
}

export const OUTILS: Readonly<Record<Outil, DescriptionOutil>> = {
  ecarts: { href: '/', libelle: 'Écarts → Liste de comptage' },
  triListe: { href: '/tri-liste', libelle: 'Trier une liste de comptage' },
};

/** Ordre d'affichage dans la barre de navigation. */
export const ORDRE_OUTILS: readonly Outil[] = ['ecarts', 'triListe'];
