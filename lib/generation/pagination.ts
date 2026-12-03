import { cleZone } from '../domain/zone';
import { TABLEAU } from './gabarit';

/*
 * Pagination des listes au gabarit DBS. Module léger (sans pdf-lib) : partagé par la génération
 * des PDF, le récapitulatif écran (nbPagesSortie) et les repères de page de l'aperçu, qui
 * comptent ainsi toujours les mêmes pages.
 */

export interface OptionsPagination {
  /** Lignes par page ; 40 par défaut (RG-14, D2-08). */
  parPage?: number;
  /**
   * true : une rangée de total (« Valeur des écarts », « Total valorisation ») suit la dernière
   * ligne. Si la dernière page est pleine, elle part sur une page supplémentaire sans ligne
   * article (comme DBS).
   */
  rangeeTotal?: boolean;
}

/**
 * Découpe en pages de 40 lignes, sans tenir compte des zones ; au moins une page (en-tête seul
 * si aucune ligne). Avec `rangeeTotal`, ajoute une page vide si la dernière page n'a plus de
 * place. Sert à reproduire une liste DBS telle qu'exportée (fabriques de test) ; les listes
 * générées par l'outil sont paginées par zone (paginerParZone).
 */
export function paginer<T>(lignes: readonly T[], options: OptionsPagination = {}): T[][] {
  const { parPage = TABLEAU.lignes.nombre, rangeeTotal = false } = options;
  if (lignes.length === 0) return [[]];
  const pages: T[][] = [];
  for (let debut = 0; debut < lignes.length; debut += parPage) {
    pages.push(lignes.slice(debut, debut + parPage));
  }
  if (rangeeTotal && lignes.length % parPage === 0) pages.push([]);
  return pages;
}

/** Une feuille de la liste : les lignes d'une seule zone. */
export interface PageZone<T> {
  /** Clé de zone (cleZone) ; null seulement pour la page unique d'une liste sans ligne. */
  zone: string | null;
  lignes: T[];
}

/**
 * Pagination par zone (décision du 03/12/2026, les 3 étapes) : les lignes, déjà triées, gardent
 * leur ordre ; un saut de page a lieu à chaque changement de zone, et une zone de plus de 40
 * lignes continue sur plusieurs feuilles de la même zone. Une feuille ne porte donc jamais
 * deux zones. (Avec le tri DBS, une zone n'apparaît qu'une fois ; si elle revenait plus loin,
 * elle repartirait simplement sur une nouvelle feuille.)
 *
 * Avec `rangeeTotal`, la rangée de total suit la dernière ligne de la dernière zone ; si cette
 * feuille est pleine, une feuille supplémentaire de la même zone porte la seule rangée.
 * Liste vide : une seule page, sans zone.
 */
export function paginerParZone<T extends { casier: string }>(
  lignes: readonly T[],
  options: OptionsPagination = {},
): PageZone<T>[] {
  const { parPage = TABLEAU.lignes.nombre, rangeeTotal = false } = options;
  const pages: PageZone<T>[] = [];
  for (const ligne of lignes) {
    const zone = cleZone(ligne.casier);
    const courante = pages.at(-1);
    if (courante !== undefined && courante.zone === zone && courante.lignes.length < parPage) {
      courante.lignes.push(ligne);
    } else {
      pages.push({ zone, lignes: [ligne] });
    }
  }
  const derniere = pages.at(-1);
  if (derniere === undefined) return [{ zone: null, lignes: [] }];
  if (rangeeTotal && derniere.lignes.length === parPage) {
    pages.push({ zone: derniere.zone, lignes: [] });
  }
  return pages;
}
