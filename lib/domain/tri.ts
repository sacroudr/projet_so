/** Ce dont le tri a besoin d'une ligne (liste de comptage de la demande 1 ou ligne d'une liste DBS). */
export interface CleTri {
  casier: string;
  reference: string;
}

/**
 * Comparaison caractère par caractère sur les unités de code (ordre DBS), jamais
 * localeCompare : « Z10 » < « Z9 », « V1 » < « V101A00 » < « V2 », « 8020 7… » < « 80207… ».
 * Un préfixe est inférieur à la chaîne plus longue (« Z16 » < « Z16/V201A02 »).
 */
export function comparerDbs(a: string, b: string): number {
  const longueur = Math.min(a.length, b.length);
  for (let i = 0; i < longueur; i++) {
    const difference = a.charCodeAt(i) - b.charCodeAt(i);
    if (difference !== 0) return difference;
  }
  return a.length - b.length;
}

function sansCasier(ligne: CleTri): boolean {
  return ligne.casier.trim() === '';
}

/** Clé de casier comparée : un casier blanc (« », «   ») vaut le casier vide, pour que tous les sans-casier se départagent par référence. */
function cleCasier(ligne: CleTri): string {
  return sansCasier(ligne) ? '' : ligne.casier;
}

/**
 * Tri stable : sans casier en tête, puis casier, puis référence (RG-09, D2-05) ; à égalité,
 * ordre d'apparition (index d'origine comparé explicitement). Ne modifie pas l'entrée.
 */
export function trierLignes<T extends CleTri>(lignes: readonly T[]): T[] {
  return lignes
    .map((ligne, index) => ({ ligne, index }))
    .sort(
      (a, b) =>
        Number(sansCasier(b.ligne)) - Number(sansCasier(a.ligne)) ||
        comparerDbs(cleCasier(a.ligne), cleCasier(b.ligne)) ||
        comparerDbs(a.ligne.reference, b.ligne.reference) ||
        a.index - b.index,
    )
    .map(({ ligne }) => ligne);
}
