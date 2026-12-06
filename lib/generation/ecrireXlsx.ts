import { strToU8, zipSync, type Zippable } from 'fflate';
import { echapperXml } from '../extraction/xml';

/**
 * Écriture d'un classeur Excel .xlsx (Office Open XML, SpreadsheetML) dans le navigateur, sans
 * bibliothèque tableur : XML écrit ici, zip par fflate. Produit le strict nécessaire, valide
 * pour Excel, LibreOffice et Numbers : chaînes partagées, styles (formats numériques français
 * « # ##0,00 »), largeurs de colonnes, volets figés, filtre automatique, cellules fusionnées.
 * Métadonnées neutres (titre, date), ni auteur ni nom d'utilisateur.
 */

/** Styles disponibles (index dans cellXfs, voir STYLES). */
export type StyleCellule =
  | 'normal'
  | 'entete'
  | 'titre'
  | 'sousTitre'
  | 'gras'
  | 'montant'
  | 'montantGras'
  | 'montantSigne'
  | 'montantSigneGras'
  | 'quantite'
  | 'quantiteGras'
  | 'quantiteSigne'
  | 'quantiteSigneGras'
  | 'prix'
  | 'entier'
  | 'conforme'
  | 'nonConforme'
  | 'note';

export interface CelluleEcrite {
  valeur: string | number | null;
  style?: StyleCellule;
}

export interface FeuilleEcrite {
  nom: string;
  /** Largeur de chaque colonne (en caractères, unité Excel). */
  largeurs: readonly number[];
  lignes: ReadonlyArray<ReadonlyArray<CelluleEcrite>>;
  /** Nombre de lignes figées en haut (volet). */
  lignesFigees?: number;
  /** Filtre automatique : ligne d'intitulés (1 = première) jusqu'à la dernière ligne. */
  filtreDepuisLigne?: number;
  /** Plages fusionnées, ex. « A1:F1 ». */
  fusions?: readonly string[];
}

export interface OptionsClasseur {
  titre: string;
  /** Date de création (métadonnée). */
  date: Date;
}

/**
 * Formats numériques. Le code est stocké en notation anglaise (« , » milliers, « . »
 * décimales) : Excel l'affiche selon les réglages du poste, « # ##0,00 » en français.
 */
const FORMATS = {
  montant: { id: 164, code: '#,##0.00' },
  montantSigne: { id: 165, code: '+#,##0.00;-#,##0.00;0.00' },
  quantite: { id: 166, code: '#,##0.0#' },
  quantiteSigne: { id: 167, code: '+#,##0.0#;-#,##0.0#;0.0' },
  prix: { id: 168, code: '#,##0.00##' },
  entier: { id: 169, code: '#,##0' },
} as const;

/** Polices : 0 normale, 1 grasse, 2 titre, 3 grasse verte, 4 grasse rouge, 5 italique grise, 6 sous-titre. */
const POLICES = [
  '<font><sz val="10"/><name val="Arial"/><family val="2"/></font>',
  '<font><b/><sz val="10"/><name val="Arial"/><family val="2"/></font>',
  '<font><b/><sz val="14"/><color rgb="FF007979"/><name val="Arial"/><family val="2"/></font>',
  '<font><b/><sz val="11"/><color rgb="FF00703C"/><name val="Arial"/><family val="2"/></font>',
  '<font><b/><sz val="11"/><color rgb="FFC00000"/><name val="Arial"/><family val="2"/></font>',
  '<font><i/><sz val="9"/><color rgb="FF595959"/><name val="Arial"/><family val="2"/></font>',
  '<font><b/><sz val="11"/><name val="Arial"/><family val="2"/></font>',
];

/** Style → [police, format numérique, remplissage (2 = en-tête gris), alignement]. */
const STYLES: Readonly<
  Record<StyleCellule, { police: number; format: number; fond?: boolean; retour?: boolean }>
> = {
  normal: { police: 0, format: 0 },
  entete: { police: 1, format: 0, fond: true, retour: true },
  titre: { police: 2, format: 0 },
  sousTitre: { police: 6, format: 0 },
  gras: { police: 1, format: 0 },
  montant: { police: 0, format: FORMATS.montant.id },
  montantGras: { police: 1, format: FORMATS.montant.id },
  montantSigne: { police: 0, format: FORMATS.montantSigne.id },
  montantSigneGras: { police: 1, format: FORMATS.montantSigne.id },
  quantite: { police: 0, format: FORMATS.quantite.id },
  quantiteGras: { police: 1, format: FORMATS.quantite.id },
  quantiteSigne: { police: 0, format: FORMATS.quantiteSigne.id },
  quantiteSigneGras: { police: 1, format: FORMATS.quantiteSigne.id },
  prix: { police: 0, format: FORMATS.prix.id },
  entier: { police: 0, format: FORMATS.entier.id },
  conforme: { police: 3, format: 0 },
  nonConforme: { police: 4, format: 0 },
  note: { police: 5, format: 0, retour: true },
};
const ORDRE_STYLES = Object.keys(STYLES) as StyleCellule[];

const ENTETE_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const TYPE_DOC = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
/** Nom de feuille Excel : 31 caractères au plus, sans : \ / ? * [ ]. */
const CARACTERES_INTERDITS_FEUILLE = /[:\\/?*[\]]/g;
const LONGUEUR_NOM_FEUILLE_MAX = 31;

/** Indice de colonne (0 = A) → lettres. */
export function lettresColonne(indice: number): string {
  let n = indice + 1;
  let lettres = '';
  while (n > 0) {
    const reste = (n - 1) % 26;
    lettres = String.fromCharCode(65 + reste) + lettres;
    n = Math.floor((n - 1) / 26);
  }
  return lettres;
}

function stylesXml(): string {
  const formats = Object.values(FORMATS)
    .map((f) => `<numFmt numFmtId="${f.id}" formatCode="${echapperXml(f.code)}"/>`)
    .join('');
  const xfs = ORDRE_STYLES.map((nom) => {
    const s = STYLES[nom];
    const attributs = [
      `numFmtId="${s.format}"`,
      `fontId="${s.police}"`,
      `fillId="${s.fond === true ? 2 : 0}"`,
      `borderId="${s.fond === true ? 1 : 0}"`,
      'xfId="0"',
      s.format !== 0 ? 'applyNumberFormat="1"' : '',
      s.police !== 0 ? 'applyFont="1"' : '',
      s.fond === true ? 'applyFill="1" applyBorder="1"' : '',
      s.retour === true ? 'applyAlignment="1"' : '',
    ]
      .filter((a) => a !== '')
      .join(' ');
    return s.retour === true
      ? `<xf ${attributs}><alignment vertical="center" wrapText="1"/></xf>`
      : `<xf ${attributs}/>`;
  }).join('');
  return (
    `${ENTETE_XML}<styleSheet xmlns="${NS_MAIN}">` +
    `<numFmts count="${Object.keys(FORMATS).length}">${formats}</numFmts>` +
    `<fonts count="${POLICES.length}">${POLICES.join('')}</fonts>` +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE6F2F2"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left/><right/><top/><bottom style="thin"><color rgb="FF007979"/></bottom><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${ORDRE_STYLES.length}">${xfs}</cellXfs>` +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '</styleSheet>'
  );
}

/** Table des chaînes partagées (dédoublonnées). */
class ChainesPartagees {
  private readonly index = new Map<string, number>();
  private readonly liste: string[] = [];
  compte = 0;

  ajouter(texte: string): number {
    this.compte++;
    const existant = this.index.get(texte);
    if (existant !== undefined) return existant;
    const nouvel = this.liste.length;
    this.index.set(texte, nouvel);
    this.liste.push(texte);
    return nouvel;
  }

  xml(): string {
    const elements = this.liste
      .map((t) => {
        // Espaces en tête ou en fin conservés (références DBS telles quelles).
        const preserver = /^\s|\s$/.test(t) ? ' xml:space="preserve"' : '';
        return `<si><t${preserver}>${echapperXml(t)}</t></si>`;
      })
      .join('');
    return `${ENTETE_XML}<sst xmlns="${NS_MAIN}" count="${this.compte}" uniqueCount="${this.liste.length}">${elements}</sst>`;
  }
}

function celluleXml(cellule: CelluleEcrite, reference: string, chaines: ChainesPartagees): string {
  const style = ORDRE_STYLES.indexOf(cellule.style ?? 'normal');
  const attributStyle = style > 0 ? ` s="${style}"` : '';
  const { valeur } = cellule;
  if (valeur === null || valeur === '') {
    return style > 0 ? `<c r="${reference}"${attributStyle}/>` : '';
  }
  if (typeof valeur === 'number') {
    if (!Number.isFinite(valeur)) return '';
    return `<c r="${reference}"${attributStyle}><v>${valeur}</v></c>`;
  }
  return `<c r="${reference}"${attributStyle} t="s"><v>${chaines.ajouter(valeur)}</v></c>`;
}

function feuilleXml(feuille: FeuilleEcrite, chaines: ChainesPartagees, active: boolean): string {
  const nbColonnes = Math.max(feuille.largeurs.length, ...feuille.lignes.map((l) => l.length), 1);
  const derniere = `${lettresColonne(nbColonnes - 1)}${Math.max(feuille.lignes.length, 1)}`;
  const figees = feuille.lignesFigees ?? 0;
  const volet =
    figees > 0
      ? `<pane ySplit="${figees}" topLeftCell="A${figees + 1}" activePane="bottomLeft" state="frozen"/>` +
        `<selection pane="bottomLeft" activeCell="A${figees + 1}" sqref="A${figees + 1}"/>`
      : '';
  const colonnes = feuille.largeurs
    .map((largeur, i) => `<col min="${i + 1}" max="${i + 1}" width="${largeur}" customWidth="1"/>`)
    .join('');
  const lignes = feuille.lignes
    .map((ligne, i) => {
      const numero = i + 1;
      const cellules = ligne
        .map((cellule, j) => celluleXml(cellule, `${lettresColonne(j)}${numero}`, chaines))
        .join('');
      return `<row r="${numero}">${cellules}</row>`;
    })
    .join('');
  const filtre =
    feuille.filtreDepuisLigne === undefined
      ? ''
      : `<autoFilter ref="A${feuille.filtreDepuisLigne}:${derniere}"/>`;
  const fusions =
    feuille.fusions === undefined || feuille.fusions.length === 0
      ? ''
      : `<mergeCells count="${feuille.fusions.length}">${feuille.fusions
          .map((f) => `<mergeCell ref="${f}"/>`)
          .join('')}</mergeCells>`;
  return (
    `${ENTETE_XML}<worksheet xmlns="${NS_MAIN}" xmlns:r="${NS_REL}">` +
    `<dimension ref="A1:${derniere}"/>` +
    `<sheetViews><sheetView workbookViewId="0"${active ? ' tabSelected="1"' : ''}>${volet}</sheetView></sheetViews>` +
    '<sheetFormatPr defaultRowHeight="13.2"/>' +
    (colonnes === '' ? '' : `<cols>${colonnes}</cols>`) +
    `<sheetData>${lignes}</sheetData>` +
    filtre +
    fusions +
    '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>' +
    '<pageSetup paperSize="9" orientation="landscape"/>' +
    '</worksheet>'
  );
}

/** Nom de feuille valide pour Excel. */
export function nomFeuilleValide(nom: string): string {
  const propre = nom
    .replace(CARACTERES_INTERDITS_FEUILLE, ' ')
    .trim()
    .slice(0, LONGUEUR_NOM_FEUILLE_MAX);
  return propre === '' ? 'Feuille' : propre;
}

/** Date ISO 8601 sans millisecondes (métadonnées OPC). */
function dateW3c(date: Date): string {
  return `${date.toISOString().slice(0, 19)}Z`;
}

/** Le format zip ne date ses entrées qu'entre 1980 et 2099 : date ramenée dans cet intervalle. */
function dateZip(date: Date): Date {
  const min = new Date(1980, 0, 1, 12);
  const max = new Date(2099, 11, 31, 12);
  return date < min ? min : date > max ? max : date;
}

/** Construit le classeur et renvoie les octets du fichier .xlsx. */
export function ecrireClasseur(
  feuilles: readonly FeuilleEcrite[],
  options: OptionsClasseur,
): Uint8Array {
  if (feuilles.length === 0) throw new Error('Un classeur contient au moins une feuille');
  const chaines = new ChainesPartagees();
  const noms = feuilles.map((f) => nomFeuilleValide(f.nom));
  const xmlFeuilles = feuilles.map((f, i) => feuilleXml(f, chaines, i === 0));

  const definitions = feuilles
    .map((f, i) => {
      if (f.filtreDepuisLigne === undefined) return '';
      const nbColonnes = Math.max(f.largeurs.length, ...f.lignes.map((l) => l.length), 1);
      const nom = (noms[i] ?? '').replace(/'/g, "''");
      const plage = `'${nom}'!$A$${f.filtreDepuisLigne}:$${lettresColonne(nbColonnes - 1)}$${Math.max(f.lignes.length, 1)}`;
      return `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${echapperXml(plage)}</definedName>`;
    })
    .join('');

  const classeur =
    `${ENTETE_XML}<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_REL}">` +
    '<bookViews><workbookView activeTab="0"/></bookViews><sheets>' +
    noms
      .map((nom, i) => `<sheet name="${echapperXml(nom)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('') +
    '</sheets>' +
    (definitions === '' ? '' : `<definedNames>${definitions}</definedNames>`) +
    '<calcPr calcId="0"/></workbook>';

  const relationsClasseur =
    `${ENTETE_XML}<Relationships xmlns="${NS_PKG_REL}">` +
    noms
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="${TYPE_DOC}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join('') +
    `<Relationship Id="rId${noms.length + 1}" Type="${TYPE_DOC}/styles" Target="styles.xml"/>` +
    `<Relationship Id="rId${noms.length + 2}" Type="${TYPE_DOC}/sharedStrings" Target="sharedStrings.xml"/>` +
    '</Relationships>';

  const types =
    `${ENTETE_XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    noms
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join('') +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    '</Types>';

  const relationsRacine =
    `${ENTETE_XML}<Relationships xmlns="${NS_PKG_REL}">` +
    `<Relationship Id="rId1" Type="${TYPE_DOC}/officeDocument" Target="xl/workbook.xml"/>` +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
    '</Relationships>';

  const date = dateW3c(options.date);
  const proprietes =
    `${ENTETE_XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${echapperXml(options.titre)}</dc:title>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${date}</dcterms:created>` +
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${date}</dcterms:modified>` +
    '</cp:coreProperties>';

  const contenu: Zippable = {
    '[Content_Types].xml': strToU8(types),
    '_rels/.rels': strToU8(relationsRacine),
    'docProps/core.xml': strToU8(proprietes),
    'xl/workbook.xml': strToU8(classeur),
    'xl/_rels/workbook.xml.rels': strToU8(relationsClasseur),
    'xl/styles.xml': strToU8(stylesXml()),
    'xl/sharedStrings.xml': strToU8(chaines.xml()),
  };
  xmlFeuilles.forEach((xml, i) => {
    contenu[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(xml);
  });
  // Date des entrées du zip = date de création : deux générations identiques donnent les mêmes octets.
  return zipSync(contenu, { level: 6, mtime: dateZip(options.date) });
}
