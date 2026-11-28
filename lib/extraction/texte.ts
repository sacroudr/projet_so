/**
 * Normalisation réservée à la RECONNAISSANCE de libellés (titres, intitulés de colonnes) :
 * minuscules, sans accents, apostrophes unifiées, points supprimés, blancs réduits.
 * Elle n'est jamais appliquée aux données extraites, conservées telles quelles.
 */
export function normaliserLibelle(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’‘ʼ`]/g, "'")
    .replace(/\./g, '')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
