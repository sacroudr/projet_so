/**
 * Seuils de mise en page par taille d'écran (design-system.md §7), pour le code qui doit les
 * connaître en JS. Ils DOIVENT rester identiques aux variantes CSS déclarées dans
 * app/globals.css (`etroit`, `ecran-haut`, `ecran-bas`).
 */

/** Écran étroit (< 1104 px de large) : l'aperçu masque ses colonnes secondaires. */
export const REQUETE_ECRAN_ETROIT = '(width < 69rem)';
