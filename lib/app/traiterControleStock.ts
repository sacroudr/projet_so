import { controlerStock, type ResultatControleStock } from '../domain/controleStock';
import { nomFichierControleStock } from '../domain/site';
import type {
  ExportDbs,
  ExportEcarts,
  ExportStock,
  ExportStockNegatif,
  Valorisation,
} from '../domain/stock';
import { ErreurLecture } from '../erreurs';
import { MESSAGES } from '../messages';
import type { FichierDepose } from './traiterFichier';

/**
 * Demande 4 — orchestration du contrôle du stock, sans React ni DOM : lecture et reconnaissance
 * de chaque classeur déposé (en une fois ou un par un), affectation aux 6 emplacements,
 * contrôles de cohérence entre fichiers, puis calcul (lib/domain/controleStock.ts).
 * Rien n'est envoyé : les classeurs sont lus dans le navigateur.
 */

export type Emplacement =
  'initialPmp' | 'ecartsPmp' | 'finalPmp' | 'negatifPmp' | 'initialPa' | 'finalPa';

export interface DescriptionEmplacement {
  id: Emplacement;
  libelle: string;
  obligatoire: boolean;
}

/**
 * Les 6 emplacements, dans l'ordre de l'écran (§2) : 3 obligatoires puis 3 facultatifs (stock
 * négatif PMP, retranché du stock initial dans l'équation ; stocks au PA).
 */
export const EMPLACEMENTS: readonly DescriptionEmplacement[] = [
  { id: 'initialPmp', libelle: 'Stock initial PMP', obligatoire: true },
  { id: 'ecartsPmp', libelle: 'Écarts PMP', obligatoire: true },
  { id: 'finalPmp', libelle: 'Stock final PMP', obligatoire: true },
  { id: 'negatifPmp', libelle: 'Stock négatif PMP', obligatoire: false },
  { id: 'initialPa', libelle: 'Stock initial PA', obligatoire: false },
  { id: 'finalPa', libelle: 'Stock final PA', obligatoire: false },
];

export const LIBELLES_EMPLACEMENTS = Object.fromEntries(
  EMPLACEMENTS.map((e) => [e.id, e.libelle]),
) as Readonly<Record<Emplacement, string>>;

/** Classeur lu et reconnu. */
export interface FichierReconnu {
  /** Identifiant unique dans la session (retrait d'un fichier). */
  id: string;
  nom: string;
  taille: number;
  export: ExportDbs;
}

/** Classeur refusé, avec la raison (texte à l'infinitif). */
export interface FichierRefuse {
  nom: string;
  message: string;
}

export type LectureFichier =
  { statut: 'reconnu'; fichier: FichierReconnu } | { statut: 'refuse'; refus: FichierRefuse };

/** Taille maximale d'un classeur (même valeur que TAILLE_MAX_XLSX_OCTETS du lecteur, chargé à la demande). */
export const TAILLE_MAX_FICHIER_OCTETS = 20 * 1024 * 1024;

let compteurFichiers = 0;

/** Lit et reconnaît un classeur ; ne lève jamais. */
export async function lireFichierExport(fichier: FichierDepose): Promise<LectureFichier> {
  const refuser = (message: string): LectureFichier => ({
    statut: 'refuse',
    refus: { nom: fichier.name, message },
  });
  // Taille contrôlée avant de lire le contenu en mémoire.
  if (fichier.size === 0) return refuser(MESSAGES.xlsxCorrompu);
  if (fichier.size > TAILLE_MAX_FICHIER_OCTETS) return refuser(MESSAGES.xlsxTropVolumineux);
  try {
    // Lecteur xlsx (fflate) chargé au premier dépôt seulement : premier affichage plus léger.
    const [{ lirePremiereFeuille }, { lireExportDbs }] = await Promise.all([
      import('../extraction/xlsx'),
      import('../extraction/lireExportsStock'),
    ]);
    const donnees = new Uint8Array(await fichier.arrayBuffer());
    const lu = lireExportDbs(lirePremiereFeuille(donnees));
    compteurFichiers++;
    return {
      statut: 'reconnu',
      fichier: { id: `f${compteurFichiers}`, nom: fichier.name, taille: fichier.size, export: lu },
    };
  } catch (cause) {
    if (cause instanceof ErreurLecture) return refuser(cause.message);
    console.error(cause);
    return refuser(MESSAGES.xlsxCorrompu);
  }
}

/** Fichiers reconnus déposés, et ordre initial/final choisi par l'utilisateur. */
export interface DepotStock {
  fichiers: readonly FichierReconnu[];
  /** Inverser initial et final pour cette valorisation (proposé à l'utilisateur). */
  inversions: Readonly<Record<Valorisation, boolean>>;
}

export const DEPOT_VIDE: DepotStock = { fichiers: [], inversions: { PMP: false, PA: false } };

const estStock = (f: FichierReconnu): f is FichierReconnu & { export: ExportStock } =>
  f.export.nature === 'stock';
const estEcarts = (f: FichierReconnu): f is FichierReconnu & { export: ExportEcarts } =>
  f.export.nature === 'ecarts';
const estNegatif = (f: FichierReconnu): f is FichierReconnu & { export: ExportStockNegatif } =>
  f.export.nature === 'stockNegatif';

const NOM_VALORISATION: Readonly<Record<Valorisation, string>> = {
  PMP: 'au PMP',
  PA: 'au prix d’achat (PA)',
};

/**
 * Ajoute des fichiers reconnus au dépôt. Refus (doublon) : une 2ᵉ liste d'écarts, un 3ᵉ stock
 * d'une même valorisation, ou un stock identique à un stock déjà déposé (même date d'édition).
 */
export function ajouterFichiers(
  depot: DepotStock,
  nouveaux: readonly FichierReconnu[],
): { depot: DepotStock; refus: FichierRefuse[] } {
  const fichiers = [...depot.fichiers];
  const inversions: Record<Valorisation, boolean> = { ...depot.inversions };
  const refus: FichierRefuse[] = [];
  for (const fichier of nouveaux) {
    const lu = fichier.export;
    if (lu.nature === 'stockNegatif') {
      if (lu.valorisation !== 'PMP') {
        refus.push({
          nom: fichier.nom,
          message:
            'Ce stock négatif est valorisé au prix d’achat (PA) : déposer le stock négatif valorisé par le PMP.',
        });
        continue;
      }
      const deja = fichiers.find(estNegatif);
      if (deja !== undefined) {
        refus.push({
          nom: fichier.nom,
          message: `Un « Stock négatif » est déjà déposé (${deja.nom}) : retirer l’un des deux fichiers.`,
        });
        continue;
      }
    } else if (lu.nature === 'ecarts') {
      const deja = fichiers.find(estEcarts);
      if (deja !== undefined) {
        refus.push({
          nom: fichier.nom,
          message: `Une liste « Écarts d’inventaire » est déjà déposée (${deja.nom}) : retirer l’un des deux fichiers.`,
        });
        continue;
      }
    } else {
      const memes = fichiers
        .filter(estStock)
        .filter((f) => f.export.valorisation === lu.valorisation);
      const identique = memes.find((f) => f.export.editeLe.tri === lu.editeLe.tri);
      if (identique !== undefined) {
        refus.push({
          nom: fichier.nom,
          message: `Ce stock valorisé ${NOM_VALORISATION[lu.valorisation]} est déjà déposé (${identique.nom}, édité le ${lu.editeLe.texte}).`,
        });
        continue;
      }
      if (memes.length >= 2) {
        refus.push({
          nom: fichier.nom,
          message: `Les stocks initial et final valorisés ${NOM_VALORISATION[lu.valorisation]} sont déjà déposés : retirer d’abord celui à remplacer.`,
        });
        continue;
      }
    }
    fichiers.push(fichier);
    if (lu.nature === 'stock') inversions[lu.valorisation] = false;
  }
  return { depot: { fichiers, inversions }, refus };
}

/**
 * Retire un fichier. Ajouter ou retirer un stock annule l'inversion manuelle de sa valorisation :
 * le nouvel ensemble est réaffecté d'après les dates.
 */
export function retirerFichier(depot: DepotStock, id: string): DepotStock {
  const retire = depot.fichiers.find((f) => f.id === id);
  const inversions = { ...depot.inversions };
  if (retire !== undefined && retire.export.nature === 'stock') {
    inversions[retire.export.valorisation] = false;
  }
  return { fichiers: depot.fichiers.filter((f) => f.id !== id), inversions };
}

export function inverser(depot: DepotStock, valorisation: Valorisation): DepotStock {
  return {
    ...depot,
    inversions: { ...depot.inversions, [valorisation]: !depot.inversions[valorisation] },
  };
}

type FichierStock = FichierReconnu & { export: ExportStock };

export interface Affectation {
  emplacements: Readonly<Record<Emplacement, FichierReconnu | null>>;
  /** Valorisations dont l'ordre initial/final peut être inversé (au moins un stock déposé). */
  inversables: readonly Valorisation[];
}

/**
 * Initial ou final pour une valorisation. Deux stocks : le plus ancien (« Le jj/mm/aaaa à
 * hh:mm ») est l'initial. Un seul : comparé à l'inventaire (« Inventaire du … à … » des écarts) —
 * édité avant ou à l'heure de l'inventaire = initial, après = final ; sans liste d'écarts,
 * comparé au stock final de l'autre valorisation, sinon nom du fichier puis jour d'édition
 * (`estStockFinalSeul`). L'utilisateur peut inverser.
 */
/** Nom de fichier : « final » / « après » → final, « initial » / « avant » → initial. */
function indiceNom(nom: string): 'initial' | 'final' | null {
  const mots = nom
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/);
  const final = mots.some((m) => m === 'final' || m === 'apres');
  const initial = mots.some((m) => m === 'initial' || m === 'avant');
  if (final === initial) return null;
  return final ? 'final' : 'initial';
}

/** « jj/mm/aaaa » → aaaammjj (comparable à la partie date de `editeLe.tri`). */
function jourTri(date: string): number | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date);
  return m === null ? null : Number(`${m[3]}${m[2]}${m[1]}`);
}

/**
 * Un stock déposé seul est-il le stock final ? Avec la liste d'écarts : édité après l'heure de
 * l'inventaire. Sans elle : le nom du fichier (« final », « après » / « initial », « avant »),
 * sinon édité un jour postérieur à la date du stock (« EDITION DU STOCK au »).
 */
function estStockFinalSeul(stock: FichierStock, reference: number | null): boolean {
  if (reference !== null) return stock.export.editeLe.tri > reference;
  const indice = indiceNom(stock.nom);
  if (indice !== null) return indice === 'final';
  const jour = jourTri(stock.export.dateStock);
  return jour !== null && Math.floor(stock.export.editeLe.tri / 10000) > jour;
}

function affecterValorisation(
  stocks: readonly FichierStock[],
  inverse: boolean,
  reference: number | null,
): { initial: FichierStock | null; final: FichierStock | null } {
  const tries = [...stocks].sort((a, b) => a.export.editeLe.tri - b.export.editeLe.tri);
  let initial: FichierStock | null = null;
  let final: FichierStock | null = null;
  const [premier, second] = tries;
  if (second !== undefined && premier !== undefined) {
    initial = premier;
    final = second;
  } else if (premier !== undefined) {
    if (estStockFinalSeul(premier, reference)) final = premier;
    else initial = premier;
  }
  return inverse ? { initial: final, final: initial } : { initial, final };
}

export function affecter(depot: DepotStock): Affectation {
  const stocks = depot.fichiers.filter(estStock);
  const ecarts = depot.fichiers.find(estEcarts) ?? null;
  const pmp = stocks.filter((f) => f.export.valorisation === 'PMP');
  const pa = stocks.filter((f) => f.export.valorisation === 'PA');
  const inventaire = ecarts?.export.inventaireDu.tri ?? null;
  const finalAutre = (autres: readonly FichierStock[]): number | null =>
    autres.length === 2 ? Math.max(...autres.map((f) => f.export.editeLe.tri)) - 1 : null;
  const affPmp = affecterValorisation(pmp, depot.inversions.PMP, inventaire ?? finalAutre(pa));
  const affPa = affecterValorisation(pa, depot.inversions.PA, inventaire ?? finalAutre(pmp));
  return {
    emplacements: {
      initialPmp: affPmp.initial,
      ecartsPmp: ecarts,
      finalPmp: affPmp.final,
      negatifPmp: depot.fichiers.find(estNegatif) ?? null,
      initialPa: affPa.initial,
      finalPa: affPa.final,
    },
    inversables: [
      ...(pmp.length > 0 ? ['PMP' as const] : []),
      ...(pa.length > 0 ? ['PA' as const] : []),
    ],
  };
}

export interface Probleme {
  niveau: 'bloquant' | 'avertissement';
  message: string;
}

/**
 * Cohérence entre fichiers : même site dans le pied de chaque fichier et même « EDITION DU
 * STOCK au » pour tous les stocks (bloquant) ; date d'inventaire des écarts différente de celle
 * des stocks, ou stock initial édité après le stock final (avertissements).
 */
export function verifierCoherence(
  emplacements: Readonly<Record<Emplacement, FichierReconnu | null>>,
): Probleme[] {
  const problemes: Probleme[] = [];
  const presents = EMPLACEMENTS.flatMap(({ id, libelle }) => {
    const fichier = emplacements[id];
    return fichier === null ? [] : [{ id, libelle, fichier }];
  });

  const sites = new Set(presents.map((p) => p.fichier.export.site).filter((s) => s !== ''));
  if (sites.size > 1) {
    const detail = presents
      .filter((p) => p.fichier.export.site !== '')
      .map((p) => `${p.fichier.export.site} (${p.libelle})`)
      .join(', ');
    problemes.push({
      niveau: 'bloquant',
      message: `Les fichiers ne concernent pas le même site : ${detail}. Déposer les exports d’un seul site.`,
    });
  }

  const stocks = presents.flatMap((p) =>
    p.fichier.export.nature === 'stock' ? [{ ...p, lu: p.fichier.export }] : [],
  );
  const dates = new Set(stocks.map((s) => s.lu.dateStock));
  if (dates.size > 1) {
    const detail = stocks.map((s) => `${s.lu.dateStock} (${s.libelle})`).join(', ');
    problemes.push({
      niveau: 'bloquant',
      message: `Les stocks ne portent pas la même date d’inventaire (« EDITION DU STOCK au ») : ${detail}. Déposer les stocks d’un même inventaire.`,
    });
  }

  const ecarts = emplacements.ecartsPmp?.export;
  const [dateStock] = dates;
  if (ecarts?.nature === 'ecarts' && dates.size === 1 && dateStock !== ecarts.dateInventaire) {
    problemes.push({
      niveau: 'avertissement',
      message: `La liste des écarts est celle de l’inventaire du ${ecarts.dateInventaire}, les stocks sont édités au ${dateStock} : vérifier qu’il s’agit du même inventaire.`,
    });
  }

  // Stock négatif : à éditer au même moment que le stock initial, avant l'inventaire.
  const negatif = emplacements.negatifPmp?.export;
  const initialPmp = emplacements.initialPmp?.export;
  if (negatif?.nature === 'stockNegatif') {
    const reference =
      initialPmp?.nature === 'stock'
        ? { date: initialPmp.dateStock, quoi: 'le stock initial PMP' }
        : ecarts?.nature === 'ecarts'
          ? { date: ecarts.dateInventaire, quoi: 'l’inventaire' }
          : null;
    if (reference !== null && negatif.dateStock !== reference.date) {
      problemes.push({
        niveau: 'avertissement',
        message: `Le stock négatif est au ${negatif.dateStock}, ${reference.quoi} au ${reference.date} : le stock négatif doit être édité au même moment que le stock initial, avant l’inventaire. Vérifier le fichier.`,
      });
    }
  }

  for (const [initial, final, nom] of [
    ['initialPmp', 'finalPmp', 'PMP'],
    ['initialPa', 'finalPa', 'PA'],
  ] as const) {
    const ini = emplacements[initial]?.export;
    const fin = emplacements[final]?.export;
    if (ini?.nature === 'stock' && fin?.nature === 'stock' && ini.editeLe.tri > fin.editeLe.tri) {
      problemes.push({
        niveau: 'avertissement',
        message: `Le stock initial ${nom} (édité le ${ini.editeLe.texte}) est plus récent que le stock final ${nom} (édité le ${fin.editeLe.texte}) : vérifier l’ordre, ou les inverser.`,
      });
    }
  }
  return problemes;
}

/** Le contrôle peut-il être lancé ? Les 3 fichiers obligatoires, et aucun problème bloquant. */
export function estPret(
  emplacements: Readonly<Record<Emplacement, FichierReconnu | null>>,
  problemes: readonly Probleme[],
): boolean {
  return (
    EMPLACEMENTS.every((e) => !e.obligatoire || emplacements[e.id] !== null) &&
    !problemes.some((p) => p.niveau === 'bloquant')
  );
}

/** Fichier source cité dans la synthèse (écran et Excel). */
export interface SourceControle {
  emplacement: Emplacement;
  libelle: string;
  nom: string;
  /** « Édité le 14/09/2026 à 07:44 », « Inventaire du … ». */
  detail: string;
}

export interface ControleStockTermine {
  resultat: ResultatControleStock;
  site: string;
  /** « EDITION DU STOCK au » : jj/mm/aaaa. */
  dateStock: string;
  nomFichier: string;
  sources: SourceControle[];
  avertissements: string[];
}

function detailSource(lu: ExportDbs): string {
  if (lu.nature === 'stock') {
    return `Stock au ${lu.dateStock}, édité le ${lu.editeLe.texte}`;
  }
  if (lu.nature === 'stockNegatif') {
    return `Stock négatif au ${lu.dateStock}, édité le ${lu.editeLe.texte}`;
  }
  return `Inventaire du ${lu.inventaireDu.texte}${lu.editeLe === null ? '' : `, édité le ${lu.editeLe.texte}`}`;
}

/** Lance le calcul. Lève une erreur si les fichiers obligatoires manquent (bouton désactivé). */
export function lancerControle(
  emplacements: Readonly<Record<Emplacement, FichierReconnu | null>>,
  problemes: readonly Probleme[] = verifierCoherence(emplacements),
): ControleStockTermine {
  const initial = emplacements.initialPmp?.export;
  const ecarts = emplacements.ecartsPmp?.export;
  const final = emplacements.finalPmp?.export;
  if (initial?.nature !== 'stock' || ecarts?.nature !== 'ecarts' || final?.nature !== 'stock') {
    throw new Error('Fichiers obligatoires manquants');
  }
  const pa = (id: 'initialPa' | 'finalPa') => {
    const lu = emplacements[id]?.export;
    return lu?.nature === 'stock' ? lu : null;
  };
  const resultat = controlerStock({
    initial,
    ecarts,
    final,
    stockNegatif:
      emplacements.negatifPmp?.export.nature === 'stockNegatif'
        ? emplacements.negatifPmp.export
        : null,
    initialPa: pa('initialPa'),
    finalPa: pa('finalPa'),
  });
  const sources = EMPLACEMENTS.flatMap(({ id, libelle }) => {
    const fichier = emplacements[id];
    return fichier === null
      ? []
      : [{ emplacement: id, libelle, nom: fichier.nom, detail: detailSource(fichier.export) }];
  });
  const avertissements = [
    ...problemes.filter((p) => p.niveau === 'avertissement').map((p) => p.message),
    ...EMPLACEMENTS.flatMap(({ id, libelle }) =>
      (emplacements[id]?.export.avertissements ?? []).map((a) => `${libelle} : ${a}`),
    ),
  ];
  return {
    resultat,
    site: initial.site,
    dateStock: initial.dateStock,
    nomFichier: nomFichierControleStock(initial.piedGauche, initial.dateStock),
    sources,
    avertissements,
  };
}
