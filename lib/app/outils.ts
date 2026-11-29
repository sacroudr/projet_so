import type { Outil } from '../messages';

/**
 * Icônes disponibles pour un outil (tracés SVG dans components/Icone.tsx). Le type est déclaré
 * ici, côté données, pour que la liste des outils reste indépendante de React.
 */
export type NomIconeOutil = 'ecarts' | 'tri';

/**
 * Un outil du site : un onglet de la barre de navigation, une page, et la cible des renvois
 * des messages d'erreur. Ajouter un outil = ajouter une entrée ici (design-system.md §8).
 */
export interface DescriptionOutil {
  /** Chemin de la page (« / », « /tri-liste »). */
  href: string;
  /** Libellé de l'onglet (et titre des renvois « Aller à « … » »). */
  libelle: string;
  /** Icône de l'onglet et de la pastille d'en-tête de page. */
  icone: NomIconeOutil;
  /** Rubrique courte de la pastille d'en-tête de page (« Outil 1 · Écarts d’inventaire »). */
  rubrique: string;
  /** Une phrase : ce que fait l'outil (infobulle de l'onglet). */
  description: string;
}

export const OUTILS: Readonly<Record<Outil, DescriptionOutil>> = {
  ecarts: {
    href: '/',
    libelle: 'Liste des écarts → Liste de comptage',
    icone: 'ecarts',
    rubrique: 'Écarts d’inventaire',
    description: 'Préparer la liste des articles à recompter depuis un état des écarts.',
  },
  triListe: {
    href: '/tri-liste',
    libelle: 'Trier la liste des pièces non comptées',
    icone: 'tri',
    rubrique: 'Tri par casier',
    description:
      'Trier par casier la liste de comptage DBS des pièces non comptées, sans la quantité théorique.',
  },
};

/** Ordre d'affichage dans la barre de navigation. */
export const ORDRE_OUTILS: readonly Outil[] = ['ecarts', 'triListe'];

/** Nom de l'application, affiché discrètement à côté du logo. */
export const NOM_APPLICATION = 'Outils inventaire';

/** Identifiant de la zone principale de chaque page, cible du lien d'évitement « Aller au contenu ». */
export const ID_CONTENU = 'contenu';
