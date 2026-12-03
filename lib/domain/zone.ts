/**
 * Zones d'impression (décision de la cliente du 03/12/2026, les 3 étapes) : chaque feuille de la
 * liste ne porte qu'une seule zone, pour distribuer les feuilles par zone du magasin.
 *
 * Zone = 1re lettre du Casier, après suppression des espaces de bord, en majuscule :
 * « B01A02 » → B, « Z14/X » → Z, « 0 » → 0, « VITRINE », « V1 », « V201A02 » → V.
 * Les articles sans casier (casier vide ou blanc) forment leur propre zone, « Sans casier ».
 */

/** Clé de la zone des articles sans casier (ils sont triés en tête, RG-09). */
export const ZONE_SANS_CASIER = '';
/** Libellé imprimé pour la zone des articles sans casier. */
export const LIBELLE_SANS_CASIER = 'Sans casier';
/** Préfixe du libellé imprimé des autres zones (« Zone B »). */
export const PREFIXE_ZONE = 'Zone ';

/** Clé de zone d'un casier : sa 1re lettre en majuscule, ou ZONE_SANS_CASIER. */
export function cleZone(casier: string): string {
  const [premier] = casier.trim(); // itération par point de code : jamais un demi-caractère
  return premier === undefined ? ZONE_SANS_CASIER : premier.toUpperCase();
}

/** Libellé imprimé d'une zone : « Zone B », ou « Sans casier ». */
export function libelleZone(zone: string): string {
  return zone === ZONE_SANS_CASIER ? LIBELLE_SANS_CASIER : `${PREFIXE_ZONE}${zone}`;
}
