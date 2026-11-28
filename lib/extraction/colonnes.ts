import type { ElementTexte, PageTexte, TraitVertical } from './elementsTexte';
import { regrouperParBande, TOLERANCE_BANDE, type Bande } from './lignes';
import { normaliserLibelle } from './texte';

export type NomColonne =
  | 'page'
  | 'fournisseur'
  | 'constructeur'
  | 'reference'
  | 'designation'
  | 'localisation'
  | 'famille'
  | 'date'
  | 'qteTheo'
  | 'qteCompt'
  | 'qteStock'
  | 'ecart'
  | 'pmp'
  | 'montantEcart'
  // Liste de comptage DBS (demande 2)
  | 'casier'
  | 'comptage'
  | 'pa';

export interface Colonne {
  nom: NomColonne;
  xDebut: number;
  xFin: number;
  /** Texte : affectation par bord gauche ; nombre : par bord droit. */
  alignement: 'gauche' | 'droite';
}

/** Intitulés DBS tels qu'affichés dans l'état, pour les messages destinés à l'utilisateur. */
export const INTITULES_DBS: Readonly<Record<NomColonne, string>> = {
  page: 'Page',
  fournisseur: 'Fournisseur',
  constructeur: 'Constructeur',
  reference: 'Référence',
  designation: 'Désignation',
  localisation: 'Localisation',
  famille: 'Famille',
  date: 'Date',
  qteTheo: 'Qté théo.',
  qteCompt: 'Qté compt',
  qteStock: 'Qté stock',
  ecart: 'Ecart',
  pmp: 'PMP',
  montantEcart: 'Mont. Ecart',
  casier: 'Casier',
  comptage: 'Comptag',
  pa: 'PA',
};

/** Intitulés reconnus (après normalisation : minuscules, sans accents ni points). */
const LIBELLES: Readonly<Record<string, NomColonne>> = {
  page: 'page',
  fournisseur: 'fournisseur',
  constructeur: 'constructeur',
  reference: 'reference',
  designation: 'designation',
  localisation: 'localisation',
  famille: 'famille',
  date: 'date',
  'date/heure': 'date',
  'qte theo': 'qteTheo',
  'qte compt': 'qteCompt',
  'qte stock': 'qteStock',
  ecart: 'ecart',
  pmp: 'pmp',
  'mont ecart': 'montantEcart',
};

/** Colonnes obligatoires ; « Page » n'existe qu'en édition partielle. */
export const COLONNES_OBLIGATOIRES: readonly NomColonne[] = [
  'fournisseur',
  'constructeur',
  'reference',
  'designation',
  'localisation',
  'famille',
  'date',
  'qteTheo',
  'qteCompt',
  'qteStock',
  'ecart',
  'pmp',
  'montantEcart',
];

export const COLONNES_NUMERIQUES: ReadonlySet<NomColonne> = new Set<NomColonne>([
  'page',
  'qteTheo',
  'qteCompt',
  'qteStock',
  'ecart',
  'pmp',
  'montantEcart',
]);

/**
 * Description d'un tableau DBS à lire (état d'écarts, liste de comptage) : la mécanique de
 * repérage (intitulés, traits verticaux, mode dégradé) est commune, seuls changent les
 * intitulés reconnus, les colonnes numériques et la façon de reconnaître une ligne article.
 */
export interface ProfilTableau {
  /** Intitulés reconnus, après normalisation (minuscules, sans accents ni points). */
  libelles: Readonly<Record<string, NomColonne>>;
  /** Colonnes alignées à droite (affectation des morceaux par leur bord droit). */
  numeriques: ReadonlySet<NomColonne>;
  /** Intitulés qui, présents ensemble sur une bande, désignent la ligne d'intitulés. */
  reperesEntete: readonly NomColonne[];
  /** Colonnes obligatoires sur chaque page du tableau. */
  obligatoires: readonly NomColonne[];
  /** Intitulés tels qu'imprimés par DBS, pour les messages destinés à l'utilisateur. */
  intitules: Readonly<Record<NomColonne, string>>;
  /**
   * Mode dégradé : bande observée pour déduire les bornes des colonnes (ligne article
   * probable), avant même de connaître les colonnes.
   */
  estBandeArticle: (bande: Bande) => boolean;
}

/** Deux traits plus proches que cela (pt) sont le même bord. */
const FUSION_TRAITS = 0.5;
/** Marge (pt) entre un intitulé et le trait qui le borde. */
const MARGE_INTITULE = 0.5;
/** Deux bords de morceaux plus proches que cela (pt) sont le même alignement de colonne. */
const FUSION_ALIGNEMENTS = 0.5;
/** Marge (pt) laissée entre un alignement de données déduit et la borne de colonne. */
const MARGE_DONNEES = 1;
/** Début d'une date `jj/mm/aaaa` : repère des lignes articles avant même de connaître les colonnes. */
const MOTIF_DEBUT_DATE = /^\d{2}\/\d{2}\/\d{4}/;

/** Tableau de l'état « Ecarts d'inventaire » (demande 1) : comportement historique. */
export const PROFIL_ECARTS: ProfilTableau = {
  libelles: LIBELLES,
  numeriques: COLONNES_NUMERIQUES,
  reperesEntete: ['fournisseur', 'reference'],
  obligatoires: COLONNES_OBLIGATOIRES,
  intitules: INTITULES_DBS,
  estBandeArticle: (bande) => bande.elements.some((e) => MOTIF_DEBUT_DATE.test(e.texte.trim())),
};

/**
 * Origine des bornes : « traits » (exactes, lues dans le PDF) ou « donnees » (mode dégradé,
 * déduites de l'alignement des valeurs ; la lecture ajoute alors des contrôles de découpage).
 */
export type ModeBornes = 'traits' | 'donnees';

export interface EnteteTableau {
  /** Ligne de base de la ligne d'intitulés. */
  y: number;
  colonnes: Colonne[];
  mode: ModeBornes;
}

function nomColonne(element: ElementTexte, profil: ProfilTableau): NomColonne | null {
  return profil.libelles[normaliserLibelle(element.texte)] ?? null;
}

/**
 * La ligne d'intitulés est la bande qui contient tous les repères du profil (état d'écarts :
 * « Fournisseur » et « Référence » ; liste de comptage : « Fournis. » et « Référence »).
 */
function trouverBandeEntete(bandes: readonly Bande[], profil: ProfilTableau): Bande | null {
  return (
    bandes.find((bande) => {
      const noms = new Set(bande.elements.map((e) => nomColonne(e, profil)));
      return profil.reperesEntete.every((nom) => noms.has(nom));
    }) ?? null
  );
}

/** Abscisses distinctes des traits verticaux qui traversent la ligne d'intitulés. */
function bordsTraversant(traits: readonly TraitVertical[], bande: Bande): number[] {
  const hauteur = Math.max(...bande.elements.map((e) => e.hauteur));
  const milieu = bande.y - hauteur / 2;
  const xs = traits
    .filter((t) => t.yHaut < milieu && t.yBas > milieu)
    .map((t) => t.x)
    .sort((a, b) => a - b);
  const bords: number[] = [];
  for (const x of xs) {
    const dernier = bords.at(-1);
    if (dernier === undefined || x - dernier > FUSION_TRAITS) bords.push(x);
  }
  return bords;
}

interface Intitule {
  nom: NomColonne;
  debut: number;
  fin: number;
}

/** Bornes exactes par les traits : chaque intitulé doit être seul dans sa cellule. */
function bornesParTraits(intitules: readonly Intitule[], bords: readonly number[]) {
  const bornes: Array<{ xDebut: number; xFin: number }> = [];
  for (const intitule of intitules) {
    const gauche = bords.filter((x) => x <= intitule.debut + MARGE_INTITULE).at(-1);
    const droite = bords.find((x) => x >= intitule.fin - MARGE_INTITULE);
    if (gauche === undefined || droite === undefined) return null;
    const precedente = bornes.at(-1);
    if (precedente !== undefined && gauche < precedente.xFin) return null; // cellule partagée
    bornes.push({ xDebut: gauche, xFin: droite });
  }
  return bornes;
}

interface Groupe {
  min: number;
  max: number;
  effectif: number;
}

/** Regroupe des abscisses voisines (à FUSION_ALIGNEMENTS près) en alignements. */
function grouperAbscisses(valeurs: readonly number[]): Groupe[] {
  const groupes: Groupe[] = [];
  for (const x of [...valeurs].sort((a, b) => a - b)) {
    const dernier = groupes.at(-1);
    if (dernier !== undefined && x - dernier.max <= FUSION_ALIGNEMENTS) {
      dernier.max = x;
      dernier.effectif++;
    } else {
      groupes.push({ min: x, max: x, effectif: 1 });
    }
  }
  return groupes;
}

/**
 * Alignement le plus récurrent parmi les abscisses comprises dans ]min, max] : c'est le bord
 * commun des valeurs d'une colonne. Les quelques valeurs décalées (espaces de tête DBS) ou
 * morceaux voisins ne l'emportent pas. À effectif égal : le plus à gauche pour un bord
 * gauche, le plus à droite pour un bord droit.
 */
function alignementRecurrent(
  valeurs: readonly number[],
  min: number,
  max: number,
  cote: 'gauche' | 'droite',
): number | null {
  let meilleur: Groupe | null = null;
  for (const groupe of grouperAbscisses(valeurs.filter((x) => x > min && x <= max))) {
    const plusFrequent = meilleur === null || groupe.effectif > meilleur.effectif;
    const egalADroite = meilleur !== null && groupe.effectif === meilleur.effectif;
    if (plusFrequent || (cote === 'droite' && egalADroite)) meilleur = groupe;
  }
  if (meilleur === null) return null;
  return cote === 'gauche' ? meilleur.min : meilleur.max;
}

function milieu(intitule: Intitule): number {
  return (intitule.debut + intitule.fin) / 2;
}

/**
 * Mode dégradé, quand pdf.js ne livre pas les traits verticaux : bornes déduites des DONNÉES,
 * pas des intitulés (centrés, alors que les valeurs DBS sont collées au bord de leur cellule,
 * bien avant l'intitulé : « 330058 » commence 17 pt avant « Référence »).
 * - colonne texte : bord gauche récurrent des morceaux, entre l'intitulé précédent et le
 *   milieu de son intitulé ;
 * - colonne numérique : bord droit récurrent, entre le milieu de son intitulé et l'intitulé
 *   suivant.
 * Seules les lignes articles (bandes reconnues par `profil.estBandeArticle` : une date pour
 * l'état d'écarts) sont observées. Les bornes restent
 * une estimation : lireEcarts.ts vérifie chaque ligne lue dans ce mode et bloque (RG-15) au
 * moindre découpage suspect — il n'existe aucun contrôle de total en aval (décision du 26/11/2026).
 */
function bornesParDonnees(
  intitules: readonly Intitule[],
  corps: readonly ElementTexte[],
  largeurPage: number,
  profil: ProfilTableau,
) {
  const articles = regrouperParBande(corps)
    .filter(profil.estBandeArticle)
    .flatMap((bande) => bande.elements);
  const gauches = articles.map((e) => e.x);
  const droites = articles.map((e) => e.x + e.largeur);
  const numerique = (intitule: Intitule): boolean => profil.numeriques.has(intitule.nom);

  // 1. Bords droits des colonnes numériques (ils bornent la recherche des colonnes texte suivantes).
  const ancres = intitules.map((intitule, i) => {
    if (!numerique(intitule)) return null;
    const suivant = intitules[i + 1];
    const max = suivant === undefined ? largeurPage : suivant.debut;
    return alignementRecurrent(droites, milieu(intitule), max, 'droite') ?? intitule.fin;
  });
  // 2. Bords gauches des colonnes texte.
  intitules.forEach((intitule, i) => {
    if (numerique(intitule)) return;
    const precedent = intitules[i - 1];
    const ancrePrecedente = ancres[i - 1];
    const min = precedent === undefined ? 0 : Math.max(precedent.fin, ancrePrecedente ?? -Infinity);
    ancres[i] = alignementRecurrent(gauches, min, milieu(intitule), 'gauche') ?? intitule.debut;
  });

  /** Plus petit bord gauche des valeurs alignées sur le bord droit d'une colonne numérique. */
  const debutValeurs = (ancre: number): number =>
    Math.min(
      ...articles
        .filter((e) => Math.abs(e.x + e.largeur - ancre) <= FUSION_ALIGNEMENTS)
        .map((e) => e.x),
    );

  /**
   * Frontière entre la colonne i et la suivante. Une colonne texte commence toujours à
   * MARGE_DONNEES avant son alignement : la marge intérieure est la même pour toutes, ce
   * qui permet à lignes.ts de reconstituer les espaces de tête comme avec les traits.
   */
  const frontiere = (i: number): number => {
    const a = intitules[i] as Intitule;
    const b = intitules[i + 1] as Intitule;
    const ancreA = ancres[i] as number;
    const ancreB = ancres[i + 1] as number;
    if (!numerique(b)) return ancreB - MARGE_DONNEES;
    if (numerique(a)) return ancreA + MARGE_DONNEES;
    return Math.min(b.debut, debutValeurs(ancreB)) - MARGE_DONNEES;
  };

  return intitules.map((intitule, i) => {
    const premiere = numerique(intitule) ? 0 : (ancres[0] as number) - MARGE_DONNEES;
    return {
      xDebut: i === 0 ? premiere : frontiere(i - 1),
      xFin: i === intitules.length - 1 ? largeurPage : frontiere(i),
    };
  });
}

/**
 * Repère la ligne d'intitulés et les colonnes d'une page ; null si la page n'a pas de tableau.
 * Profil par défaut : l'état « Ecarts d'inventaire ».
 */
export function repererEntete(
  page: PageTexte,
  profil: ProfilTableau = PROFIL_ECARTS,
): EnteteTableau | null {
  const bande = trouverBandeEntete(regrouperParBande(page.elements), profil);
  if (bande === null) return null;

  const intitules: Intitule[] = [];
  for (const element of bande.elements) {
    const nom = nomColonne(element, profil);
    if (nom === null || intitules.some((i) => i.nom === nom)) continue;
    intitules.push({ nom, debut: element.x, fin: element.x + element.largeur });
  }
  intitules.sort((a, b) => a.debut - b.debut);

  const parTraits = bornesParTraits(intitules, bordsTraversant(page.traits, bande));
  const mode: ModeBornes = parTraits === null ? 'donnees' : 'traits';
  const corps = page.elements.filter((e) => e.y > bande.y + TOLERANCE_BANDE);
  const bornes = parTraits ?? bornesParDonnees(intitules, corps, page.largeur, profil);

  const colonnes = intitules.map((intitule, i): Colonne => {
    const borne = bornes[i] ?? { xDebut: intitule.debut, xFin: intitule.fin };
    return {
      nom: intitule.nom,
      xDebut: borne.xDebut,
      xFin: borne.xFin,
      alignement: profil.numeriques.has(intitule.nom) ? 'droite' : 'gauche',
    };
  });
  return { y: bande.y, colonnes, mode };
}

/** Repère les colonnes par leurs intitulés, bornes affinées par les traits ou, à défaut, par les données (§4). */
export function reperer(page: PageTexte): Colonne[] {
  return repererEntete(page)?.colonnes ?? [];
}

/** Colonnes obligatoires (du profil, par défaut l'état d'écarts) absentes des colonnes repérées. */
export function colonnesManquantes(
  colonnes: readonly Colonne[],
  obligatoires: readonly NomColonne[] = COLONNES_OBLIGATOIRES,
): NomColonne[] {
  const presentes = new Set(colonnes.map((c) => c.nom));
  return obligatoires.filter((nom) => !presentes.has(nom));
}
