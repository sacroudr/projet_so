/**
 * Fabrique d'états « Ecarts d'inventaire » SYNTHÉTIQUES (pdf-lib), reproduisant la structure
 * DBS mesurée sur les exemples : A4 paysage, titre en corps 22, « Inventaire du … » en zone de
 * titre, ligne d'intitulés en corps 7 bordée de traits verticaux, lignes articles (textes
 * alignés à gauche, nombres à droite, Famille en corps 6), « Valeur des écarts », pied de page
 * « société - site - utilisateur » / « Dealer Business DBS … ».
 *
 * Partagé par tests/unit/robustesse*.test.ts et tests/e2e/robustesse*.spec.ts (Node uniquement). Aucune I/O.
 */
import { createHash } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

export const LARGEUR_PAGE = 841.8898;
export const HAUTEUR_PAGE = 595.2756;

export type CleColonne =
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
  | 'montantEcart';

export interface ColonneSynth {
  cle: CleColonne;
  libelle: string;
  xDebut: number;
  xFin: number;
}

const NUMERIQUES: ReadonlySet<CleColonne> = new Set<CleColonne>([
  'page',
  'qteTheo',
  'qteCompt',
  'qteStock',
  'ecart',
  'pmp',
  'montantEcart',
]);

/** Bornes relevées sur exemple2 (édition définitive : pas de colonne Page, « Date » seule). */
export const COLONNES_DEFINITIVE: readonly ColonneSynth[] = [
  { cle: 'fournisseur', libelle: 'Fournisseur', xDebut: 28.5, xFin: 90.9 },
  { cle: 'constructeur', libelle: 'Constructeur', xDebut: 90.9, xFin: 150.4 },
  { cle: 'reference', libelle: 'Référence', xDebut: 150.4, xFin: 224.1 },
  { cle: 'designation', libelle: 'Désignation', xDebut: 224.1, xFin: 362.0 },
  { cle: 'localisation', libelle: 'Localisation', xDebut: 362.0, xFin: 425.4 },
  { cle: 'famille', libelle: 'Famille', xDebut: 425.4, xFin: 509.1 },
  { cle: 'date', libelle: 'Date', xDebut: 509.1, xFin: 568.3 },
  { cle: 'qteTheo', libelle: 'Qté théo.', xDebut: 568.3, xFin: 606.8 },
  { cle: 'qteCompt', libelle: 'Qté compt', xDebut: 606.8, xFin: 646.9 },
  { cle: 'qteStock', libelle: 'Qté stock', xDebut: 646.9, xFin: 687.3 },
  { cle: 'ecart', libelle: 'Ecart', xDebut: 687.3, xFin: 725.5 },
  { cle: 'pmp', libelle: 'PMP', xDebut: 725.5, xFin: 765.1 },
  { cle: 'montantEcart', libelle: 'Mont. Ecart', xDebut: 765.1, xFin: 813.5 },
];

/** Bornes relevées sur exemple3 (édition partielle : colonne Page, « Date / heure »). */
export const COLONNES_PARTIELLE: readonly ColonneSynth[] = COLONNES_DEFINITIVE.flatMap(
  (c): ColonneSynth[] => {
    if (c.cle === 'designation') {
      return [
        { ...c, xFin: 346.0 },
        { cle: 'page', libelle: 'Page', xDebut: 346.0, xFin: 372.4 },
      ];
    }
    if (c.cle === 'localisation') return [{ ...c, xDebut: 372.4 }];
    if (c.cle === 'date') return [{ ...c, libelle: 'Date / heure' }];
    return [c];
  },
);

export type ArticleSynth = Partial<Record<CleColonne, string>>;

/** Article cohérent (Ecart = Qté compt − Qté théo.), surchargeable champ par champ. */
export function article(n: number, surcharge: ArticleSynth = {}): ArticleSynth {
  return {
    page: '0',
    fournisseur: 'SUNROADEQUIP',
    constructeur: 'ACCESTORE',
    reference: `R${n.toString().padStart(5, '0')}`,
    designation: `ARTICLE NUMERO ${n}`,
    localisation: 'A02B00',
    famille: 'ACCESSOIRES',
    date: '14/09/2026',
    qteTheo: '4,00',
    qteCompt: '3,00',
    qteStock: '4,00',
    ecart: '-1,00',
    pmp: '10,60',
    montantEcart: '-10,60',
    ...surcharge,
  };
}

export interface TexteLibre {
  texte: string;
  x: number;
  /** Ligne de base, depuis le haut de la page. */
  y: number;
  taille?: number;
}

export interface PageSynth {
  /** Titre (corps 22) ; défaut « Ecarts d'inventaire ». */
  titre?: string;
  /** Édition (corps 22) ; défaut « Edition définitive » ; null : absente. */
  edition?: string | null;
  /** Défaut « Inventaire du 14/09/2026 à 07:38 » ; null : absente. */
  dateInventaire?: string | null;
  /** Colonnes du tableau ; défaut COLONNES_DEFINITIVE ; null : pas de tableau. */
  colonnes?: readonly ColonneSynth[] | null;
  lignes?: readonly ArticleSynth[];
  /** Montant de « Valeur des écarts » après les lignes ; absent : pas de ligne de total. */
  valeurEcarts?: string;
  /** Dessine les traits verticaux du tableau (défaut true) ; false : mode dégradé. */
  traits?: boolean;
  textesLibres?: readonly TexteLibre[];
}

export interface OptionsEtat {
  piedGauche?: string;
  piedDroit?: string;
}

export const PIED_GAUCHE = 'SOCIETE TEST SAS - 11 - SECLIN - UTILISATEUR TEST';
export const PIED_DROIT = 'Dealer Business DBS 17 17.01n';

const Y_TITRE = 49.3;
const Y_INVENTAIRE = 63.7;
const Y_PAGE = 76.3;
const Y_INTITULES = 89.5;
const Y_PREMIERE_LIGNE = 102.5;
export const PAS_LIGNE = 11.35;
const Y_PIED = 562.5;
const HAUT_TABLEAU = 80.3;
const MARGE_CELLULE = 2.7;
/** Nombre maximal de lignes articles qui tiennent entre les intitulés et le pied. */
export const LIGNES_MAX_PAR_PAGE = 37;

function ecrire(
  page: PDFPage,
  police: PDFFont,
  texte: string,
  x: number,
  y: number,
  taille: number,
) {
  page.drawText(texte, { x, y: HAUTEUR_PAGE - y, size: taille, font: police, color: rgb(0, 0, 0) });
}

function dessinerPage(
  doc: PDFDocument,
  police: PDFFont,
  spec: PageSynth,
  numero: number,
  options: Required<OptionsEtat>,
) {
  const page = doc.addPage([LARGEUR_PAGE, HAUTEUR_PAGE]);
  ecrire(page, police, spec.titre ?? "Ecarts d'inventaire", 120.4, Y_TITRE, 22);
  const edition = spec.edition === undefined ? 'Edition définitive' : spec.edition;
  if (edition !== null) ecrire(page, police, edition, 522.3, Y_TITRE, 22);
  const date =
    spec.dateInventaire === undefined ? 'Inventaire du 14/09/2026 à 07:38' : spec.dateInventaire;
  if (date !== null) ecrire(page, police, date, 360, Y_INVENTAIRE, 8);
  ecrire(page, police, 'Edité le 14/09/2026 à 17:22', 712.5, Y_INVENTAIRE - 0.1, 8);
  ecrire(page, police, 'Page', 753, Y_PAGE, 8);
  ecrire(page, police, String(numero), 806.3, Y_PAGE + 0.2, 8);

  const colonnes = spec.colonnes === undefined ? COLONNES_DEFINITIVE : spec.colonnes;
  const lignes = spec.lignes ?? [];
  let yApres = Y_INTITULES + 13;
  if (colonnes !== null) {
    for (const c of colonnes) {
      const largeur = police.widthOfTextAtSize(c.libelle, 7);
      ecrire(page, police, c.libelle, (c.xDebut + c.xFin) / 2 - largeur / 2, Y_INTITULES, 7);
    }
    lignes.forEach((ligne, i) => {
      const y = Y_PREMIERE_LIGNE + i * PAS_LIGNE;
      for (const c of colonnes) {
        const texte = ligne[c.cle];
        if (texte === undefined || texte === '') continue;
        const taille = c.cle === 'famille' ? 6 : 7;
        const yTexte = c.cle === 'famille' ? y - 0.2 : y;
        const x = NUMERIQUES.has(c.cle)
          ? c.xFin - MARGE_CELLULE - police.widthOfTextAtSize(texte, taille)
          : c.xDebut + MARGE_CELLULE;
        ecrire(page, police, texte, x, yTexte, taille);
      }
    });
    yApres = Y_PREMIERE_LIGNE + lignes.length * PAS_LIGNE;
    if (spec.traits ?? true) {
      const bords = [...new Set(colonnes.flatMap((c) => [c.xDebut, c.xFin]))];
      const bas = yApres - PAS_LIGNE + 3.2;
      for (const x of bords) {
        page.drawLine({
          start: { x, y: HAUTEUR_PAGE - HAUT_TABLEAU },
          end: { x, y: HAUTEUR_PAGE - Math.max(bas, Y_INTITULES + 4.7) },
          thickness: 0.3,
          color: rgb(0, 0, 0),
        });
      }
    }
  }
  if (spec.valeurEcarts !== undefined) {
    ecrire(page, police, 'Valeur des écarts', 628.8, yApres + 0.4, 8);
    const largeur = police.widthOfTextAtSize(spec.valeurEcarts, 8);
    ecrire(page, police, spec.valeurEcarts, 810.7 - largeur, yApres + 0.4, 8);
  }
  for (const t of spec.textesLibres ?? []) ecrire(page, police, t.texte, t.x, t.y, t.taille ?? 7);

  ecrire(page, police, options.piedGauche, 31.2, Y_PIED, 8);
  const largeurPied = police.widthOfTextAtSize(options.piedDroit, 8);
  ecrire(page, police, options.piedDroit, 810.7 - largeurPied, Y_PIED, 8);
}

/** Construit le PDF ; une PageSynth par page. */
export async function etatSynthetique(
  pages: readonly PageSynth[],
  options: OptionsEtat = {},
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const police = await doc.embedFont(StandardFonts.Helvetica);
  const communs = {
    piedGauche: options.piedGauche ?? PIED_GAUCHE,
    piedDroit: options.piedDroit ?? PIED_DROIT,
  };
  pages.forEach((spec, i) => dessinerPage(doc, police, spec, i + 1, communs));
  return doc.save();
}

/** Découpe des articles en pages DBS (37 lignes max), « Valeur des écarts » sur la dernière. */
export function pagesPour(
  lignes: readonly ArticleSynth[],
  base: Omit<PageSynth, 'lignes' | 'valeurEcarts'> = {},
  valeurEcarts = '0,00',
): PageSynth[] {
  const pages: PageSynth[] = [];
  for (let debut = 0; debut < lignes.length || pages.length === 0; debut += LIGNES_MAX_PAR_PAGE) {
    pages.push({ ...base, lignes: lignes.slice(debut, debut + LIGNES_MAX_PAR_PAGE) });
  }
  const derniere = pages.at(-1);
  if (derniere !== undefined) derniere.valeurEcarts = valeurEcarts;
  return pages;
}

/** Nombre d'articles d'un état DBS de `nbPages` pages pleines (37 lignes par page). */
export const articlesPourPages = (nbPages: number): number => nbPages * LIGNES_MAX_PAR_PAGE;

const FOURNISSEURS = ['SUNROADEQUIP', 'TRIGANO', 'FIAMMA', 'THULE', 'DOMETIC', 'TRUMA', 'CBE'];
const CONSTRUCTEURS = ['ACCESTORE', 'FIAMMA', 'THULE', 'DOMETIC', 'TRUMA', 'CBE', 'REIMO'];
const DESIGNATIONS = [
  'LYRE HAUTE PRESSION 70 CM',
  'JOINT DE PORTE CELLULE',
  'SERRURE PORTILLON COFFRE',
  'AERATEUR DE TOIT 40X40',
  'CABLE RALLONGE 25 M',
  'POMPE A EAU 12V 10L',
  'STORE BANNE F45S 350',
  'KIT FIXATION PORTE-VELO',
];

/** « -1 234,56 » : montant DBS (espace des milliers, virgule décimale). */
function montantDbs(centimes: number): string {
  const signe = centimes < 0 ? '-' : '';
  const absolu = Math.abs(centimes);
  const entier = Math.floor(absolu / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${signe}${entier},${(absolu % 100).toString().padStart(2, '0')}`;
}

/**
 * Articles VARIÉS et cohérents pour les mesures de capacité (100 pages et plus) : fournisseurs,
 * casiers (1 sur 4 sans casier), désignations, quantités et PMP différents d'une ligne à
 * l'autre, Ecart = Qté compt − Qté théo. et Mont. Ecart = Ecart × PMP. Références uniques.
 * Renvoie aussi la « Valeur des écarts » (somme des Mont. Ecart) au format DBS.
 */
export function articlesVaries(nombre: number): { lignes: ArticleSynth[]; valeurEcarts: string } {
  let totalCentimes = 0;
  const lignes = Array.from({ length: nombre }, (_, i) => {
    const qteTheo = (i % 9) + 1;
    const qteCompt = qteTheo + ((i % 5) - 2 || 1);
    const ecart = qteCompt - qteTheo;
    const pmpCentimes = 199 + ((i * 7_919) % 250_000);
    const montant = ecart * pmpCentimes;
    totalCentimes += montant;
    const allee = String.fromCharCode(65 + (i % 26));
    return article(i + 1, {
      fournisseur: FOURNISSEURS[i % FOURNISSEURS.length] ?? 'SUNROADEQUIP',
      constructeur: CONSTRUCTEURS[(i * 3) % CONSTRUCTEURS.length] ?? 'ACCESTORE',
      reference: `R${((i * 7_727) % 1_000_000).toString().padStart(6, '0')}`,
      designation: DESIGNATIONS[i % DESIGNATIONS.length] ?? 'ARTICLE',
      localisation: i % 4 === 0 ? '' : `${allee}${String((i * 13) % 100).padStart(2, '0')}B00`,
      qteTheo: montantDbs(qteTheo * 100),
      qteCompt: montantDbs(qteCompt * 100),
      qteStock: montantDbs(qteTheo * 100),
      ecart: montantDbs(ecart * 100),
      pmp: montantDbs(pmpCentimes),
      montantEcart: montantDbs(montant),
    });
  });
  return { lignes, valeurEcarts: montantDbs(totalCentimes) };
}

/** État « Ecarts d'inventaire » réaliste de `nbPages` pages pleines (37 articles par page). */
export async function etatVolumineux(nbPages: number): Promise<{
  octets: Uint8Array;
  nbArticles: number;
  nbSansCasier: number;
}> {
  const nbArticles = articlesPourPages(nbPages);
  const { lignes, valeurEcarts } = articlesVaries(nbArticles);
  return {
    octets: await etatSynthetique(pagesPour(lignes, {}, valeurEcarts)),
    nbArticles,
    nbSansCasier: lignes.filter((l) => (l.localisation ?? '') === '').length,
  };
}

/** Signature PNG suivie de quelques octets : un « .pdf » qui n'en est pas un. */
export const OCTETS_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
]);

// ---------------------------------------------------------------------------
// PDF réellement chiffré (gestionnaire « Standard », RC4 40 bits, R2), fabriqué à la main :
// pdf-lib ne sait pas chiffrer et aucun outil (qpdf…) n'est requis.
// ---------------------------------------------------------------------------

const REMPLISSAGE_MDP = Uint8Array.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

function rc4(cle: Uint8Array, donnees: Uint8Array): Uint8Array {
  const s = Array.from({ length: 256 }, (_, i) => i);
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + (s[i] ?? 0) + (cle[i % cle.length] ?? 0)) & 0xff;
    [s[i], s[j]] = [s[j] ?? 0, s[i] ?? 0];
  }
  const sortie = new Uint8Array(donnees.length);
  let i = 0;
  j = 0;
  for (let k = 0; k < donnees.length; k++) {
    i = (i + 1) & 0xff;
    j = (j + (s[i] ?? 0)) & 0xff;
    [s[i], s[j]] = [s[j] ?? 0, s[i] ?? 0];
    sortie[k] = (donnees[k] ?? 0) ^ (s[((s[i] ?? 0) + (s[j] ?? 0)) & 0xff] ?? 0);
  }
  return sortie;
}

function md5(...parties: Uint8Array[]): Uint8Array {
  const hash = createHash('md5');
  for (const p of parties) hash.update(p);
  return new Uint8Array(hash.digest());
}

function completerMdp(mdp: string): Uint8Array {
  const octets = new Uint8Array(32);
  const brut = Uint8Array.from(Buffer.from(mdp, 'latin1')).subarray(0, 32);
  octets.set(brut);
  octets.set(REMPLISSAGE_MDP.subarray(0, 32 - brut.length), brut.length);
  return octets;
}

const hex = (o: Uint8Array): string => Buffer.from(o).toString('hex').toUpperCase();

/** PDF d'une page vide, chiffré, ouvrable seulement avec le mot de passe utilisateur donné. */
export function pdfProtege(motDePasse = 'secret'): Uint8Array {
  const identifiant = Uint8Array.from({ length: 16 }, (_, i) => i * 17);
  const permissions = -44;
  const p = new Uint8Array(4);
  new DataView(p.buffer).setInt32(0, permissions, true);
  const o = rc4(md5(completerMdp(motDePasse)).subarray(0, 5), completerMdp(motDePasse));
  const cle = md5(completerMdp(motDePasse), o, p, identifiant).subarray(0, 5);
  const u = rc4(cle, REMPLISSAGE_MDP);

  const objets = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>',
    `<< /Filter /Standard /V 1 /R 2 /O <${hex(o)}> /U <${hex(u)}> /P ${permissions} >>`,
  ];
  let texte = '%PDF-1.4\n';
  const positions: number[] = [];
  objets.forEach((corps, i) => {
    positions.push(texte.length);
    texte += `${i + 1} 0 obj\n${corps}\nendobj\n`;
  });
  const debutXref = texte.length;
  texte += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n`;
  for (const position of positions) texte += `${position.toString().padStart(10, '0')} 00000 n \n`;
  texte +=
    `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R /Encrypt 4 0 R ` +
    `/ID [<${hex(identifiant)}> <${hex(identifiant)}>] >>\nstartxref\n${debutXref}\n%%EOF\n`;
  return Uint8Array.from(Buffer.from(texte, 'latin1'));
}
