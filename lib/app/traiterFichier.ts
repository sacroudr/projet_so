import { versLigneComptage } from '../domain/mapping';
import { extraireSite } from '../domain/site';
import { trierLignes } from '../domain/tri';
import type { Anomalie, LigneComptage, ResultatLecture } from '../domain/types';
import { ErreurLecture } from '../erreurs';
import { chargerPdf, TAILLE_MAX_OCTETS } from '../extraction/chargerPdf';
import type { PageTexte } from '../extraction/elementsTexte';
import { lireEcarts } from '../extraction/lireEcarts';
import type { ChargeurPdfjs } from '../extraction/pdfjs';
import { FICHIERS_POLICE, TABLEAU } from '../generation/gabarit';
import type { ListeComptage, PolicesListe } from '../generation/genererListeComptage';
import { MESSAGES, type CodeMessage, type DocumentDbs } from '../messages';
import { controler, estBloquant, verifierArticlesPresents } from '../validation/controles';

/**
 * Orchestration du parcours d'un écran (lot L3), sans dépendance à React ni au DOM :
 * sélection → contrôles fichier → lecture pdf.js → contrôles → mapping + tri → récapitulatif.
 * La génération du PDF (pdf-lib, lourd) est chargée à la demande, au clic.
 * Aucune donnée n'est envoyée : seules les polices sont lues sur le site (même origine).
 */

/** Ce dont l'orchestration a besoin d'un fichier (File du navigateur, ou double de test). */
export interface FichierDepose {
  readonly name: string;
  readonly size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface Recapitulatif {
  nbArticles: number;
  nbSansCasier: number;
  nbPages: number;
  dateInventaire: string;
  /** Site extrait du pied de page gauche (« AMIENS - DURY »), voir extraireSite. */
  site: string;
  /** « Valeur des écarts » lue dans l'état (imprimée en bas de la liste) ; null si absente. */
  valeurEcartsCentimes: number | null;
}

/**
 * Issue d'un traitement, commune à tous les outils : succès (données propres à l'outil, `T`),
 * lignes illisibles (génération bloquée) ou fichier refusé. `renvoi` : nature du fichier, qui
 * relève d'un ou plusieurs autres onglets (D2-10).
 */
export type ResultatTraitementDe<T extends object> =
  | ({ statut: 'succes'; avertissements: Anomalie[] } & T)
  | { statut: 'anomalies'; message: string; anomalies: Anomalie[] }
  | { statut: 'erreur'; code: CodeMessage; message: string; renvoi?: DocumentDbs };

export type ResultatTraitement = ResultatTraitementDe<{
  lecture: ResultatLecture;
  /** Lignes triées, telles qu'imprimées (RG-09). */
  lignes: LigneComptage[];
  recapitulatif: Recapitulatif;
}>;

/** Échec d'un traitement (sans données de succès). */
export type EchecTraitement = Extract<ResultatTraitementDe<object>, { statut: 'erreur' }>;

export interface OptionsTraitement {
  /** Chargeur pdf.js ; par défaut celui du navigateur (import dynamique). */
  chargeur?: ChargeurPdfjs;
  surProgression?: (pageLue: number, totalPages: number) => void;
}

export function echec(code: CodeMessage, renvoi?: DocumentDbs): EchecTraitement {
  const resultat: EchecTraitement = { statut: 'erreur', code, message: MESSAGES[code] };
  return renvoi === undefined ? resultat : { ...resultat, renvoi };
}

/** Une erreur inattendue (bug, mémoire…) ne doit jamais laisser l'écran sans message. */
export function versEchec(
  cause: unknown,
  adapterCode: (code: CodeMessage) => CodeMessage = (code) => code,
): EchecTraitement {
  if (cause instanceof ErreurLecture) return echec(adapterCode(cause.code), cause.renvoi);
  console.error(cause);
  return echec('videOuCorrompu');
}

/** Contrôle « un seul fichier » du dépôt ; renvoie le fichier ou un code d'erreur. */
export function choisirFichier<T>(
  fichiers: ArrayLike<T>,
): { fichier: T } | { erreur: CodeMessage } {
  const premier = fichiers[0];
  if (fichiers.length !== 1 || premier === undefined) {
    return { erreur: fichiers.length === 0 ? 'pasUnPdf' : 'unSeulFichier' };
  }
  return { fichier: premier };
}

/**
 * Nombre de pages de la liste, identique à `paginer` (génération) : 40 lignes par page, et
 * une page de plus si la rangée « Valeur des écarts » ne tient pas sur une dernière page pleine.
 */
export function nbPagesSortie(nbLignes: number, rangeeTotal = false): number {
  const parPage = TABLEAU.lignes.nombre;
  const pagesLignes = Math.max(1, Math.ceil(nbLignes / parPage));
  const pageSupplementaire = rangeeTotal && nbLignes > 0 && nbLignes % parPage === 0;
  return pagesLignes + (pageSupplementaire ? 1 : 0);
}

/**
 * Après lecture : contrôles de cohérence (RG-15, RG-16), mapping (RG-05 à RG-08) et tri (RG-09).
 * Fonction pure, testable sans pdf.js.
 */
export function analyserLecture(lecture: ResultatLecture): ResultatTraitement {
  const anomalies = [...lecture.anomalies, ...controler(lecture)];
  if (estBloquant(anomalies)) {
    return {
      statut: 'anomalies',
      message: MESSAGES.lignesIllisibles,
      anomalies: anomalies.filter((a) => a.bloquante),
    };
  }
  try {
    verifierArticlesPresents(lecture, anomalies);
  } catch (cause) {
    return versEchec(cause);
  }

  const lignes = trierLignes(lecture.lignes.map(versLigneComptage));
  return {
    statut: 'succes',
    lecture,
    lignes,
    avertissements: anomalies,
    recapitulatif: {
      nbArticles: lignes.length,
      nbSansCasier: lignes.filter((l) => l.casier.trim() === '').length,
      nbPages: nbPagesSortie(lignes.length, lecture.valeurEcartsCentimes !== null),
      dateInventaire: lecture.entete.dateInventaire,
      site: extraireSite(lecture.entete.piedGauche),
      valeurEcartsCentimes: lecture.valeurEcartsCentimes,
    },
  };
}

/**
 * Parcours commun aux deux outils : un seul fichier, taille, lecture pdf.js (garde-fous), puis
 * `analyser` (lecture propre à l'outil, contrôles, tri). Ne lève jamais ; `adapterCode` permet
 * à un outil de reformuler un refus générique (ex. « plus de 200 pages » pour la liste).
 */
export async function traiterAvec<T extends object>(
  fichiers: ArrayLike<FichierDepose>,
  options: OptionsTraitement,
  analyser: (pages: PageTexte[]) => ResultatTraitementDe<T>,
  adapterCode?: (code: CodeMessage) => CodeMessage,
): Promise<ResultatTraitementDe<T>> {
  const choix = choisirFichier(fichiers);
  if ('erreur' in choix) return echec(choix.erreur);
  const { fichier } = choix;

  // Taille contrôlée avant de lire le contenu en mémoire.
  if (fichier.size === 0) return echec('videOuCorrompu');
  if (fichier.size > TAILLE_MAX_OCTETS) return echec('tropVolumineux');

  try {
    const donnees = new Uint8Array(await fichier.arrayBuffer());
    const pages = await chargerPdf(donnees, {
      chargeur: options.chargeur,
      surPageLue: options.surProgression,
    });
    return analyser(pages);
  } catch (cause) {
    return versEchec(cause, adapterCode);
  }
}

/** Traite le(s) fichier(s) déposé(s) (état d'écarts) ; ne lève jamais, renvoie un résultat typé. */
export function traiterFichiers(
  fichiers: ArrayLike<FichierDepose>,
  options: OptionsTraitement = {},
): Promise<ResultatTraitement> {
  return traiterAvec(fichiers, options, (pages) => analyserLecture(lireEcarts(pages)));
}

// ---------------------------------------------------------------------------
// Polices et génération (à la demande)
// ---------------------------------------------------------------------------

/** Polices servies par le site (public/fonts/), même origine (CSP connect-src 'self'). */
export const URLS_POLICES = {
  regular: FICHIERS_POLICE.normale,
  bold: FICHIERS_POLICE.grasse,
} as const;

export type Telecharger = (url: string) => Promise<Uint8Array>;

const telechargerMemeOrigine: Telecharger = async (url) => {
  const reponse = await fetch(url, { credentials: 'same-origin', cache: 'force-cache' });
  if (!reponse.ok) throw new Error(`${url} : HTTP ${reponse.status}`);
  return new Uint8Array(await reponse.arrayBuffer());
};

let policesEnCache: Promise<PolicesListe> | null = null;

/** Polices Arimo lues une seule fois par session (cache mémoire) ; un échec n'est pas mis en cache. */
export function chargerPolices(
  telecharger: Telecharger = telechargerMemeOrigine,
): Promise<PolicesListe> {
  policesEnCache ??= Promise.all([
    telecharger(URLS_POLICES.regular),
    telecharger(URLS_POLICES.bold),
  ])
    .then(([regular, bold]) => ({ regular, bold }))
    .catch((cause: unknown) => {
      policesEnCache = null;
      throw cause;
    });
  return policesEnCache;
}

/** Réservé aux tests. */
export function viderCachePolices(): void {
  policesEnCache = null;
}

export interface OptionsGeneration {
  /** Date imprimée « Le jj/mm/aaaa à hh:mm » ; par défaut l'instant du clic. */
  dateGeneration?: Date;
  telecharger?: Telecharger;
}

/** Génère la liste de comptage (pdf-lib chargé dynamiquement pour alléger le premier affichage). */
export async function genererListe(
  lecture: ResultatLecture,
  options: OptionsGeneration = {},
): Promise<ListeComptage> {
  const [{ construireListeComptage }, polices] = await Promise.all([
    import('../generation/genererListeComptage'),
    chargerPolices(options.telecharger),
  ]);
  return construireListeComptage(lecture, {
    dateGeneration: options.dateGeneration ?? new Date(),
    polices,
  });
}

/** Texte du récapitulatif : « 646 articles · 202 sans casier · 17 pages ». */
export function formaterRecapitulatif(
  recap: Pick<Recapitulatif, 'nbArticles' | 'nbSansCasier' | 'nbPages'>,
): string {
  const pluriel = (n: number, mot: string): string => `${n} ${mot}${n > 1 ? 's' : ''}`;
  return [
    pluriel(recap.nbArticles, 'article'),
    `${recap.nbSansCasier} sans casier`,
    pluriel(recap.nbPages, 'page'),
  ].join(' · ');
}
