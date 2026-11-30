import { RAPPEL_CONDITIONS_N3 } from '../domain/filtreN3';
import type { DocumentDbs, Outil } from '../messages';

/**
 * Icônes disponibles pour un outil (tracés SVG dans components/Icone.tsx). Le type est déclaré
 * ici, côté données, pour que la liste des outils reste indépendante de React.
 */
export type NomIconeOutil = 'ecarts' | 'tri' | 'ecartsN2';

/**
 * Un outil du site = une étape du parcours d'inventaire : un onglet numéroté de la barre de
 * navigation (« stepper »), une page, et la cible des renvois des messages d'erreur. Ajouter
 * une étape = ajouter une entrée ici et sa place dans ORDRE_OUTILS (design-system.md §8).
 */
export interface DescriptionOutil {
  /** Chemin de la page (« / », « /tri-liste »). */
  href: string;
  /** Libellé de l'onglet (et titre des renvois « Aller à « … » »). */
  libelle: string;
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
    href: '/',
    libelle: 'Liste des écarts → Liste de comptage N°2',
    icone: 'ecarts',
    rubrique: 'Écarts d’inventaire',
    description: 'Préparer la liste des articles à recompter depuis un état des écarts.',
    entree: 'etatEcarts',
  },
  triListe: {
    href: '/tri-liste',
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
    icone: 'ecartsN2',
    rubrique: 'Écarts N°2',
    description: `Préparer la liste de comptage N°3 depuis l’état des écarts du 2ᵉ comptage (${RAPPEL_CONDITIONS_N3}).`,
    entree: 'etatEcarts',
  },
};

/**
 * Ordre du parcours : la position dans cette liste EST le numéro d'étape (1, 2, 3…), affiché
 * dans la navbar et la pastille d'en-tête. Source unique : aucun numéro n'est écrit en dur.
 */
export const ORDRE_OUTILS: readonly Outil[] = ['ecarts', 'triListe', 'ecartsN2'];

/** Numéro d'étape (à partir de 1) d'un outil dans le parcours. */
export function numeroEtape(outil: Outil): number {
  return ORDRE_OUTILS.indexOf(outil) + 1;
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

/** Séparateur des libellés « source → résultat » : coupure préférée d'un libellé sur deux lignes. */
const FLECHE = ' → ';

/**
 * Découpe un libellé d'onglet en deux lignes (navbar étroite) : juste après « → » s'il y en a
 * une (« Liste des écarts → » / « Liste de comptage »), sinon entre deux mots, là où la plus
 * longue des deux lignes est la plus courte. Les deux lignes rejointes par une espace
 * redonnent le libellé ; un libellé d'un seul mot reste entier (seconde ligne vide).
 */
export function decouperLibelle(libelle: string): [string, string] {
  const fleche = libelle.indexOf(FLECHE);
  if (fleche >= 0) {
    return [libelle.slice(0, fleche + FLECHE.length - 1), libelle.slice(fleche + FLECHE.length)];
  }
  const mots = libelle.split(' ');
  let meilleure: [string, string] = [libelle, ''];
  let plusLongue = Number.POSITIVE_INFINITY;
  for (let coupure = 1; coupure < mots.length; coupure++) {
    const lignes: [string, string] = [
      mots.slice(0, coupure).join(' '),
      mots.slice(coupure).join(' '),
    ];
    const longueur = Math.max(lignes[0].length, lignes[1].length);
    if (longueur < plusLongue) {
      plusLongue = longueur;
      meilleure = lignes;
    }
  }
  return meilleure;
}
