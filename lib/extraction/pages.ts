import { ErreurLecture } from '../erreurs';
import { MESSAGES } from '../messages';
import type { Edition, EnTeteInventaire } from '../domain/types';
import type { ElementTexte, PageTexte } from './elementsTexte';
import { regrouperParBande, type Bande } from './lignes';
import { normaliserLibelle } from './texte';

/** Fraction haute de la page où se trouvent les titres (DBS : ~8 % de la hauteur). */
export const ZONE_TITRE = 0.2;
/** Fraction basse de la page où se trouve le pied de page. */
export const ZONE_PIED = 0.8;

const TITRE_ECARTS = "ecarts d'inventaire";
const TITRE_LISTE_COMPTAGE = 'liste de comptage';
const DEBUT_PIED_DROIT = 'dealer business';
const MOTIF_INVENTAIRE = /^Inventaire du \d{2}\/\d{2}\/\d{4}/;
const MOTIF_EDITION = /\bedition (partielle|definitive)\b/;

function elementsTitre(page: PageTexte): ElementTexte[] {
  return page.elements.filter((e) => e.y <= page.hauteur * ZONE_TITRE);
}

/** Page titrée « Ecarts d'inventaire » (les « Réajustement valeur stock » sont exclues). */
export function estPageEcarts(page: PageTexte): boolean {
  return elementsTitre(page).some((e) => normaliserLibelle(e.texte).startsWith(TITRE_ECARTS));
}

/** Page d'une « LISTE DE COMPTAGE » DBS (le modèle de sortie), à refuser explicitement. */
export function estPageListeComptage(page: PageTexte): boolean {
  return elementsTitre(page).some((e) => normaliserLibelle(e.texte) === TITRE_LISTE_COMPTAGE);
}

/** Garde uniquement les pages titrées « Ecarts d'inventaire » (RG-03). */
export function filtrerPagesEcarts(pages: readonly PageTexte[]): PageTexte[] {
  return pages.filter(estPageEcarts);
}

/** Texte « Inventaire du jj/mm/aaaa à hh:mm » de la page, tel qu'affiché (blancs extérieurs retirés). */
export function lireDateInventaire(page: PageTexte): string | null {
  const element = elementsTitre(page).find((e) => MOTIF_INVENTAIRE.test(e.texte.trim()));
  return element === undefined ? null : element.texte.trim();
}

function lireEdition(page: PageTexte): Edition | null {
  for (const element of elementsTitre(page)) {
    const trouve = MOTIF_EDITION.exec(normaliserLibelle(element.texte));
    if (trouve !== null) return trouve[1] === 'partielle' ? 'partielle' : 'definitive';
  }
  return null;
}

/** Bande du pied de page : celle qui contient « Dealer Business … » en bas de page. */
export function bandePiedDePage(page: PageTexte): Bande | null {
  const bas = page.elements.filter((e) => e.y >= page.hauteur * ZONE_PIED);
  return (
    regrouperParBande(bas).find((bande) =>
      bande.elements.some((e) => normaliserLibelle(e.texte).startsWith(DEBUT_PIED_DROIT)),
    ) ?? null
  );
}

export interface PiedDePage {
  gauche: string;
  droit: string;
}

/** Textes gauche et droit d'une bande de pied de page (séparés au milieu de la page). */
export function lirePiedDeBande(page: PageTexte, bande: Bande): PiedDePage {
  const milieu = page.largeur / 2;
  const joindre = (elements: readonly ElementTexte[]): string =>
    elements
      .map((e) => e.texte)
      .join(' ')
      .trim();
  return {
    gauche: joindre(bande.elements.filter((e) => e.x < milieu)),
    droit: joindre(bande.elements.filter((e) => e.x >= milieu)),
  };
}

function lirePiedDePage(page: PageTexte): PiedDePage | null {
  const bande = bandePiedDePage(page);
  return bande === null ? null : lirePiedDeBande(page, bande);
}

/** Textes « Inventaire du … » distincts des pages (contrôle « une seule date d'inventaire »). */
export function datesInventaireDistinctes(pages: readonly PageTexte[]): string[] {
  const dates = pages
    .map(lireDateInventaire)
    .filter((d): d is string => d !== null)
    .map((d) => d.replace(/\s+/g, ' '));
  return [...new Set(dates)];
}

/**
 * Lit « Inventaire du … », l'édition et le pied de page (RG-10, RG-12) sur les pages
 * d'écarts : première valeur trouvée. Sans date ni édition, le PDF n'est pas un état
 * d'écarts DBS exploitable. Un pied absent donne des chaînes vides.
 */
export function lireEnTete(pages: readonly PageTexte[]): EnTeteInventaire {
  const premiere = <T>(lecture: (page: PageTexte) => T | null): T | null => {
    for (const page of pages) {
      const valeur = lecture(page);
      if (valeur !== null) return valeur;
    }
    return null;
  };

  const dateInventaire = premiere(lireDateInventaire);
  const edition = premiere(lireEdition);
  if (dateInventaire === null || edition === null) {
    throw new ErreurLecture('pasEtatEcarts', MESSAGES.pasEtatEcarts);
  }
  const pied = premiere(lirePiedDePage);
  return {
    dateInventaire,
    edition,
    piedGauche: pied?.gauche ?? '',
    piedDroit: pied?.droit ?? '',
  };
}
