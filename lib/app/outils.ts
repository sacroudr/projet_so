import { RAPPEL_CONDITIONS_N3 } from '../domain/filtreN3';
import type { DocumentDbs, Outil } from '../messages';

/**
 * Icônes disponibles pour un outil (tracés SVG dans components/Icone.tsx). Le type est déclaré
 * ici, côté données, pour que la liste des outils reste indépendante de React.
 */
export type NomIconeOutil = 'ecarts' | 'tri' | 'ecartsN2' | 'controle';

/**
 * Un outil du site = une étape du parcours d'inventaire : un onglet numéroté de la barre de
 * navigation (« stepper »), une page, et la cible des renvois des messages d'erreur. Ajouter
 * une étape = ajouter une entrée ici et sa place dans ORDRE_OUTILS (design-system.md §8).
 */
export interface DescriptionOutil {
  /** Chemin de la page (« / » = étape 1, « /ecarts »). */
  href: string;
  /** Libellé de l'onglet (et titre des renvois « Aller à « … » »). */
  libelle: string;
  /**
   * Libellé court affiché dans la barre sous 1536 px de large, où les 4 titres complets ne
   * tiennent pas sur une ligne (design-system.md §6). Toujours un extrait du libellé complet
   * (le nom accessible « Étape N : <libellé> » contient ainsi le texte visible, WCAG 2.5.3).
   */
  libelleCourt?: string;
  /** Icône de l'onglet et de la pastille d'en-tête de page. */
  icone: NomIconeOutil;
  /** Rubrique courte de la pastille d'en-tête de page (« Étape 1 · Écarts d’inventaire »). */
  rubrique: string;
  /** Une phrase : ce que fait l'outil (infobulle de l'onglet). */
  description: string;
  /** Document DBS attendu : un fichier de cette nature déposé ailleurs renvoie ici. */
  entree: DocumentDbs;
}

export const OUTILS: Readonly<Record<Outil, DescriptionOutil>> = {
  ecarts: {
    href: '/ecarts',
    libelle: 'Liste des écarts → Liste de comptage N°2',
    libelleCourt: 'Écarts → Liste de comptage N°2',
    icone: 'ecarts',
    rubrique: 'Écarts d’inventaire',
    description: 'Préparer la liste des articles à recompter depuis un état des écarts.',
    entree: 'etatEcarts',
  },
  triListe: {
    href: '/',
    libelle: 'Trier la liste des pièces non comptées',
    icone: 'tri',
    rubrique: 'Tri par casier',
    description:
      'Trier par casier la liste de comptage DBS des pièces non comptées, sans la quantité théorique.',
    entree: 'listeComptage',
  },
  ecartsN2: {
    href: '/ecarts-n2',
    libelle: 'Liste des écarts N°2 → Liste de comptage N°3',
    libelleCourt: 'Écarts N°2 → Liste de comptage N°3',
    icone: 'ecartsN2',
    rubrique: 'Écarts N°2',
    description: `Préparer la liste de comptage N°3 depuis l’état des écarts du 2ᵉ comptage (${RAPPEL_CONDITIONS_N3}).`,
    entree: 'etatEcarts',
  },
  controleStock: {
    href: '/controle-stock',
    libelle: 'Contrôle du stock après inventaire',
    libelleCourt: 'Contrôle du stock',
    icone: 'controle',
    rubrique: 'Contrôle du stock',
    description:
      'Vérifier que stock initial + écarts d’inventaire = stock final, en quantité et en valeur PMP, et expliquer chaque anomalie.',
    entree: 'exportsStock',
  },
};

/**
 * Ordre du parcours : la position dans cette liste EST le numéro d'étape (1, 2, 3…), affiché
 * dans la navbar et la pastille d'en-tête. Source unique : aucun numéro n'est écrit en dur.
 */
export const ORDRE_OUTILS: readonly Outil[] = ['triListe', 'ecarts', 'ecartsN2', 'controleStock'];

/** Numéro d'étape (à partir de 1) d'un outil dans le parcours. */
export function numeroEtape(outil: Outil): number {
  return ORDRE_OUTILS.indexOf(outil) + 1;
}

/** Libellé visible dans la barre sous 1536 px : le libellé court s'il existe, sinon le complet. */
export function libelleBarre(outil: Outil): string {
  return OUTILS[outil].libelleCourt ?? OUTILS[outil].libelle;
}

/** Intitulé d'une étape (« Étape 2 »), commun à la navbar et à l'en-tête de page. */
export function intituleEtape(outil: Outil): string {
  return `Étape ${numeroEtape(outil)}`;
}

/** Nom accessible de la navigation entre les étapes. */
export const NOM_NAVIGATION_ETAPES = 'Étapes du parcours';

/** Onglets qui traitent un document de cette nature (cibles d'un renvoi), dans l'ordre de la navbar. */
export function outilsPour(document: DocumentDbs): Outil[] {
  return ORDRE_OUTILS.filter((outil) => OUTILS[outil].entree === document);
}

/** Nom de l'application, affiché discrètement à côté du logo. */
export const NOM_APPLICATION = 'Outils inventaire';

/** Identifiant de la zone principale de chaque page, cible du lien d'évitement « Aller au contenu ». */
export const ID_CONTENU = 'contenu';
