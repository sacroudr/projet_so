import { unzipSync, type UnzipFileInfo } from 'fflate';
import { ErreurLecture } from '../erreurs';
import { MESSAGES, type CodeMessage } from '../messages';
import { parcourirXml, XmlInvalideError } from './xml';

/**
 * Lecture d'un classeur Excel .xlsx dans le navigateur (demande 4), sans aucun envoi :
 * dézippage par fflate (maintenu, sans dépendance, sans eval), puis lecture XML maison
 * (`xml.ts`) de la première feuille, des chaînes partagées (sharedStrings), des chaînes en
 * ligne (inlineStr) et des nombres.
 *
 * Garde-fous (architecture.md §14) : 20 Mo par fichier, signature ZIP exigée, seules les
 * parties utiles sont décompressées, taille décompressée plafonnée partie par partie (la taille
 * annoncée par l'archive borne aussi le tampon de sortie de fflate : une « bombe » ne peut pas
 * dépasser ce plafond), 200 000 lignes et 16 384 colonnes au plus.
 */

/** Valeur d'une cellule : texte, nombre, ou vide. */
export type Cellule = string | number | null;

export interface LigneXlsx {
  /** Numéro de ligne Excel (à partir de 1). */
  numero: number;
  /** Cellules par indice de colonne (A = 0) ; trous = null. */
  cellules: Cellule[];
}

export interface FeuilleXlsx {
  nom: string;
  /** Lignes non vides, dans l'ordre du classeur. */
  lignes: LigneXlsx[];
}

/** Taille maximale d'un classeur déposé (les exports DBS mesurés font ≈ 0,3 Mo). */
export const TAILLE_MAX_XLSX_OCTETS = 20 * 1024 * 1024;
/** Taille décompressée maximale d'une partie XML (feuille DBS mesurée : ≈ 2 Mo pour 4 200 lignes). */
export const TAILLE_MAX_PARTIE_OCTETS = 150 * 1024 * 1024;
/** Nombre maximal de lignes de la feuille (export DBS mesuré : 4 237 lignes). */
export const LIGNES_MAX_XLSX = 200_000;
/** Dernière colonne d'Excel (XFD). */
const COLONNES_MAX = 16_384;
/** Nombre maximal de chaînes partagées. */
const CHAINES_MAX = 2_000_000;

const SIGNATURE_ZIP = [0x50, 0x4b, 0x03, 0x04];
/** Conteneur OLE (CFB) : ancien format .xls, ou .xlsx chiffré par mot de passe. */
const SIGNATURE_OLE = [0xd0, 0xcf, 0x11, 0xe0];
const SIGNATURE_PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];

const PARTIE_CLASSEUR = 'xl/workbook.xml';
const PARTIE_RELATIONS = 'xl/_rels/workbook.xml.rels';
const PARTIE_CHAINES = 'xl/sharedStrings.xml';
const PARTIE_STYLES = 'xl/styles.xml';
const TYPE_RELATION_FEUILLE = /\/worksheet$/;
/** Format numérique fait uniquement de zéros (« 000000 ») : code à zéros de tête. */
const FORMAT_ZEROS = /^0+$/;

function erreur(code: CodeMessage): ErreurLecture {
  return new ErreurLecture(code, MESSAGES[code]);
}

function commencePar(donnees: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((octet, i) => donnees[i] === octet);
}

/** Contrôles avant décompression : taille et nature du fichier. */
export function verifierClasseur(donnees: Uint8Array): void {
  if (donnees.length === 0) throw erreur('xlsxCorrompu');
  if (donnees.length > TAILLE_MAX_XLSX_OCTETS) throw erreur('xlsxTropVolumineux');
  if (commencePar(donnees, SIGNATURE_ZIP)) return;
  if (commencePar(donnees, SIGNATURE_OLE)) throw erreur('xlsxAncienFormat');
  if (commencePar(donnees, SIGNATURE_PDF)) throw erreur('xlsxPdf');
  throw erreur('xlsxPasUnClasseur');
}

/** Décompresse les seules parties demandées, chacune plafonnée en taille. */
function extraireParties(donnees: Uint8Array, noms: ReadonlySet<string>): Map<string, string> {
  let fichiers: Record<string, Uint8Array>;
  try {
    fichiers = unzipSync(donnees, {
      filter: (info: UnzipFileInfo) => {
        if (!noms.has(info.name)) return false;
        if (info.originalSize > TAILLE_MAX_PARTIE_OCTETS) throw erreur('xlsxTropDeLignes');
        return true;
      },
    });
  } catch (cause) {
    if (cause instanceof ErreurLecture) throw cause;
    throw erreur('xlsxCorrompu');
  }
  const decodeur = new TextDecoder('utf-8');
  const parties = new Map<string, string>();
  for (const [nom, octets] of Object.entries(fichiers)) parties.set(nom, decodeur.decode(octets));
  return parties;
}

/** Chemin d'une cible de relation, relatif au dossier xl/ (ou absolu « /xl/… »). */
function resoudreCible(cible: string): string {
  if (cible.startsWith('/')) return cible.slice(1);
  const segments = ['xl'];
  for (const segment of cible.split('/')) {
    if (segment === '..') segments.pop();
    else if (segment !== '.' && segment !== '') segments.push(segment);
  }
  return segments.join('/');
}

/** Nom et chemin de la première feuille de calcul du classeur. */
function listerFeuilles(
  classeur: string,
  relations: string,
): Array<{ nom: string; chemin: string }> {
  const feuilles: Array<{ nom: string; id: string }> = [];
  parcourirXml(classeur, {
    ouverture: ({ nom, attributs }) => {
      if (nom === 'sheet')
        feuilles.push({ nom: attributs.name ?? '', id: attributs['r:id'] ?? '' });
    },
  });
  const cibles = new Map<string, string>();
  parcourirXml(relations, {
    ouverture: ({ nom, attributs }) => {
      if (nom === 'Relationship' && TYPE_RELATION_FEUILLE.test(attributs.Type ?? '')) {
        cibles.set(attributs.Id ?? '', attributs.Target ?? '');
      }
    },
  });
  const resultat = feuilles.flatMap((feuille) => {
    const cible = cibles.get(feuille.id);
    return cible === undefined || cible === ''
      ? []
      : [{ nom: feuille.nom, chemin: resoudreCible(cible) }];
  });
  if (resultat.length === 0) throw erreur('xlsxCorrompu');
  return resultat;
}

/**
 * Chaînes partagées : texte de chaque `<si>` (concaténation des `<t>`, hors indications
 * phonétiques `<rPh>`), échappements OOXML `_xHHHH_` décodés.
 */
function lireChainesPartagees(xml: string): string[] {
  const chaines: string[] = [];
  let courante: string[] | null = null;
  let dansTexte = false;
  let dansPhonetique = false;
  parcourirXml(xml, {
    ouverture: ({ nom, autoFermante }) => {
      if (nom === 'si') courante = [];
      else if (nom === 'rPh') dansPhonetique = !autoFermante;
      else if (nom === 't' && !autoFermante) dansTexte = true;
    },
    fermeture: (nom) => {
      if (nom === 'si' && courante !== null) {
        if (chaines.length >= CHAINES_MAX) throw erreur('xlsxTropDeLignes');
        chaines.push(decoderEchappementsOoxml(courante.join('')));
        courante = null;
      } else if (nom === 'rPh') dansPhonetique = false;
      else if (nom === 't') dansTexte = false;
    },
    texte: (texte) => {
      if (dansTexte && !dansPhonetique && courante !== null) courante.push(texte);
    },
  });
  return chaines;
}

/** « _x000D_ » → retour chariot (type ST_Xstring d'OOXML). */
function decoderEchappementsOoxml(texte: string): string {
  if (!texte.includes('_x')) return texte;
  return texte.replace(/_x([0-9A-Fa-f]{4})_/g, (_, hexa: string) =>
    String.fromCharCode(parseInt(hexa, 16)),
  );
}

/** Indices de style (cellXfs) dont le format est fait de zéros : nombre de chiffres à afficher. */
function lireStylesAZeros(xml: string | undefined): Map<number, number> {
  const resultat = new Map<number, number>();
  if (xml === undefined) return resultat;
  const formats = new Map<number, string>();
  const formatsDesStyles: number[] = [];
  let dansCellXfs = false;
  parcourirXml(xml, {
    ouverture: ({ nom, attributs, autoFermante }) => {
      if (nom === 'numFmt') formats.set(Number(attributs.numFmtId), attributs.formatCode ?? '');
      else if (nom === 'cellXfs') dansCellXfs = !autoFermante;
      else if (nom === 'xf' && dansCellXfs) formatsDesStyles.push(Number(attributs.numFmtId ?? 0));
    },
    fermeture: (nom) => {
      if (nom === 'cellXfs') dansCellXfs = false;
    },
  });
  formatsDesStyles.forEach((idFormat, indexStyle) => {
    const code = formats.get(idFormat);
    if (code !== undefined && FORMAT_ZEROS.test(code)) resultat.set(indexStyle, code.length);
  });
  return resultat;
}

/** « AB12 » → 27 (indice de colonne à partir de 0) ; -1 si la référence est illisible. */
export function indiceColonne(reference: string): number {
  let indice = 0;
  let lettres = 0;
  for (const caractere of reference) {
    const code = caractere.charCodeAt(0);
    if (code < 65 || code > 90) break;
    indice = indice * 26 + (code - 64);
    lettres++;
  }
  return lettres === 0 ? -1 : indice - 1;
}

/** Contenu d'une cellule en cours de lecture. */
interface CelluleEnCours {
  colonne: number;
  type: string;
  style: number;
  valeur: string[];
  texteEnLigne: string[];
}

/**
 * Valeur d'une cellule selon son type : chaîne partagée (s), en ligne (inlineStr), résultat de
 * formule texte (str), erreur (e), date ISO (d), booléen (b) ou nombre (n, par défaut). Un nombre
 * affiché avec un format à zéros (« 000000 ») est rendu en texte complété de zéros de tête.
 */
function resoudreCellule(
  cellule: CelluleEnCours,
  chaines: readonly string[],
  stylesAZeros: ReadonlyMap<number, number>,
): Cellule {
  const brut = cellule.valeur.join('');
  switch (cellule.type) {
    case 's': {
      const chaine = chaines[Number(brut)];
      if (chaine === undefined) throw erreur('xlsxCorrompu');
      return chaine;
    }
    case 'inlineStr':
      return decoderEchappementsOoxml(cellule.texteEnLigne.join(''));
    case 'str':
    case 'e':
    case 'd':
      return brut;
    default: {
      if (brut.trim() === '') return null;
      const nombre = Number(brut);
      if (!Number.isFinite(nombre)) return brut;
      const chiffres = stylesAZeros.get(cellule.style);
      if (chiffres !== undefined && Number.isInteger(nombre) && nombre >= 0) {
        return String(nombre).padStart(chiffres, '0');
      }
      return nombre;
    }
  }
}

function lireFeuille(
  xml: string,
  chaines: readonly string[],
  stylesAZeros: ReadonlyMap<number, number>,
): LigneXlsx[] {
  const lignes: LigneXlsx[] = [];
  let ligne: LigneXlsx | null = null;
  let numeroPrecedent = 0;
  let colonneSuivante = 0;
  let cellule: CelluleEnCours | null = null;
  let dans: 'v' | 't' | null = null;
  let dansEnLigne = false;
  let dansPhonetique = false;

  const terminerLigne = () => {
    if (ligne !== null && ligne.cellules.some((c) => c !== null)) {
      if (lignes.length >= LIGNES_MAX_XLSX) throw erreur('xlsxTropDeLignes');
      lignes.push(ligne);
    }
    ligne = null;
  };

  parcourirXml(xml, {
    ouverture: ({ nom, attributs, autoFermante }) => {
      switch (nom) {
        case 'row': {
          const numero = attributs.r === undefined ? numeroPrecedent + 1 : Number(attributs.r);
          if (!Number.isInteger(numero) || numero < 1) throw erreur('xlsxCorrompu');
          if (numero > LIGNES_MAX_XLSX) throw erreur('xlsxTropDeLignes');
          numeroPrecedent = numero;
          colonneSuivante = 0;
          ligne = { numero, cellules: [] };
          if (autoFermante) terminerLigne();
          break;
        }
        case 'c': {
          const colonne = attributs.r === undefined ? colonneSuivante : indiceColonne(attributs.r);
          if (colonne < 0 || colonne >= COLONNES_MAX) throw erreur('xlsxCorrompu');
          colonneSuivante = colonne + 1;
          cellule = {
            colonne,
            type: attributs.t ?? 'n',
            style: Number(attributs.s ?? 0),
            valeur: [],
            texteEnLigne: [],
          };
          if (autoFermante) cellule = null;
          break;
        }
        case 'v':
          if (!autoFermante) dans = 'v';
          break;
        case 'is':
          dansEnLigne = !autoFermante;
          break;
        case 'rPh':
          dansPhonetique = !autoFermante;
          break;
        case 't':
          if (!autoFermante && dansEnLigne) dans = 't';
          break;
      }
    },
    fermeture: (nom) => {
      switch (nom) {
        case 'row':
          terminerLigne();
          break;
        case 'c':
          if (cellule !== null && ligne !== null) {
            const valeur = resoudreCellule(cellule, chaines, stylesAZeros);
            const cellules = ligne.cellules;
            while (cellules.length < cellule.colonne) cellules.push(null);
            cellules[cellule.colonne] = valeur;
          }
          cellule = null;
          break;
        case 'v':
        case 't':
          dans = null;
          break;
        case 'is':
          dansEnLigne = false;
          break;
        case 'rPh':
          dansPhonetique = false;
          break;
      }
    },
    texte: (texte) => {
      if (cellule === null || dans === null) return;
      if (dans === 'v') cellule.valeur.push(texte);
      else if (!dansPhonetique) cellule.texteEnLigne.push(texte);
    },
  });
  return lignes;
}

/**
 * Lit les feuilles d'un classeur .xlsx (`toutes` : sinon la première seulement, cas des exports
 * DBS). Lève une ErreurLecture (message clair) si le fichier n'est pas un classeur, s'il est trop
 * gros, corrompu, ou s'il a trop de lignes.
 */
export function lireFeuilles(donnees: Uint8Array, toutes = true): FeuilleXlsx[] {
  verifierClasseur(donnees);
  try {
    const meta = extraireParties(
      donnees,
      new Set([PARTIE_CLASSEUR, PARTIE_RELATIONS, PARTIE_CHAINES, PARTIE_STYLES]),
    );
    const classeur = meta.get(PARTIE_CLASSEUR);
    const relations = meta.get(PARTIE_RELATIONS);
    if (classeur === undefined || relations === undefined) throw erreur('xlsxCorrompu');
    const feuilles = listerFeuilles(classeur, relations).slice(0, toutes ? undefined : 1);
    const xmls = extraireParties(donnees, new Set(feuilles.map((f) => f.chemin)));
    const chainesXml = meta.get(PARTIE_CHAINES);
    const chaines = chainesXml === undefined ? [] : lireChainesPartagees(chainesXml);
    const styles = lireStylesAZeros(meta.get(PARTIE_STYLES));
    return feuilles.map((feuille) => {
      const xml = xmls.get(feuille.chemin);
      if (xml === undefined) throw erreur('xlsxCorrompu');
      return { nom: feuille.nom, lignes: lireFeuille(xml, chaines, styles) };
    });
  } catch (cause) {
    if (cause instanceof ErreurLecture) throw cause;
    if (cause instanceof XmlInvalideError || cause instanceof RangeError) {
      throw erreur('xlsxCorrompu');
    }
    throw cause;
  }
}

/** Première feuille d'un classeur (un export DBS n'en a qu'une). */
export function lirePremiereFeuille(donnees: Uint8Array): FeuilleXlsx {
  const [premiere] = lireFeuilles(donnees, false);
  if (premiere === undefined) throw erreur('xlsxCorrompu');
  return premiere;
}
