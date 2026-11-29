/**
 * Impression du PDF généré (US-08) sans perdre son nom de fichier (RG-18, D2 : nom de la liste
 * triée).
 *
 * Problème : un PDF ouvert dans un onglet par une URL blob (`blob:https://site/<uuid>`) est
 * enregistré par la visionneuse de Chrome / Edge (bouton de téléchargement) sous `<uuid>.pdf` :
 * Chromium tire le nom du dernier segment de l'URL, sans regarder la métadonnée Title ni le nom
 * d'un `File`. Une URL « nommée » servie par un Service Worker ne suffit pas non plus : la
 * visionneuse retélécharge alors l'URL hors du Service Worker (requête au serveur, nom du site
 * dans le chemin, téléchargement en échec). Mesures Chromium : tests/e2e/parcours.spec.ts.
 *
 * Solution, selon le navigateur (`choisirModeImpression`) :
 * - Chromium avec visionneuse (Chrome, Edge) : `cadre`. Le PDF est chargé dans un cadre caché et
 *   imprimé directement (`contentWindow.print()`) : aucune visionneuse visible, donc aucun bouton
 *   de téléchargement mal nommé. L'aperçu d'impression de Chromium intitule la tâche (et nomme le
 *   fichier « Enregistrer au format PDF ») d'après le titre de l'ONGLET, pas celui du PDF : la
 *   page prend le nom de la liste le temps que l'aperçu le mémorise (`imprimerDansCadre`).
 * - Autres navigateurs (Firefox, Safari) : `onglet`, comme avant. Le nom est ajouté en fragment
 *   de l'URL (`#nom=<fichier>.pdf`) : la visionneuse pdf.js de Firefox s'en sert pour nommer le
 *   téléchargement (getPdfFilenameFromUrl lit le fragment en dernier recours) ; les autres
 *   visionneuses ignorent un paramètre de fragment inconnu.
 * - Visionneuse PDF désactivée (`navigator.pdfViewerEnabled === false`) : le navigateur
 *   téléchargerait le PDF au lieu de l'afficher, sous le nom de l'URL blob ; `telechargement`
 *   l'enregistre directement sous le bon nom, à imprimer depuis le lecteur PDF du poste.
 */

export type ModeImpression = 'cadre' | 'onglet' | 'telechargement';

/** Ce que `choisirModeImpression` lit de `navigator` (injecté pour les tests). */
export interface CapacitesNavigateur {
  /** Visionneuse PDF intégrée active ; absent des navigateurs qui ne l'exposent pas. */
  readonly pdfViewerEnabled?: boolean;
  /**
   * User-Agent Client Hints : exposé par les seuls navigateurs Chromium. L'impression d'un PDF
   * dans un cadre n'est pas détectable autrement (Firefox refuse l'accès à la fenêtre de sa
   * visionneuse, Safari imprime la page parente) : c'est le seul critère de navigateur utilisé.
   */
  readonly userAgentData?: unknown;
}

export function choisirModeImpression(navigateur: CapacitesNavigateur): ModeImpression {
  if (navigateur.pdfViewerEnabled === false) return 'telechargement';
  const estChromium =
    typeof navigateur.userAgentData === 'object' && navigateur.userAgentData !== null;
  return estChromium && navigateur.pdfViewerEnabled === true ? 'cadre' : 'onglet';
}

/** Paramètre de fragment portant le nom du fichier (ignoré par les visionneuses Chromium). */
export const PARAMETRE_NOM_FICHIER = 'nom';

/** URL de l'onglet d'impression : URL blob + nom du fichier en fragment (lu par pdf.js). */
export function urlOngletImpression(urlBlob: string, nomFichier: string): string {
  return `${urlBlob}#${PARAMETRE_NOM_FICHIER}=${encodeURIComponent(nomFichier)}`;
}

/** Délai maximal de chargement du PDF dans le cadre d'impression. */
export const DELAI_CHARGEMENT_CADRE_MS = 30_000;

export class ErreurImpression extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ErreurImpression';
  }
}

/** Retire le cadre d'impression et rend son titre à la page (idempotent). */
export type LibererImpression = () => void;

function creerCadre(url: string): HTMLIFrameElement {
  const cadre = document.createElement('iframe');
  // Invisible, sans place dans la mise en page, hors de l'arbre d'accessibilité et hors d'atteinte
  // du clavier (inert : la barre de la visionneuse qu'il contient n'est pas focalisable) : rien
  // ne change à l'écran. Mesuré dans Chromium : l'aperçu d'impression reste complet ainsi.
  cadre.setAttribute('aria-hidden', 'true');
  cadre.inert = true;
  cadre.tabIndex = -1;
  cadre.dataset.testid = 'cadre-impression';
  Object.assign(cadre.style, {
    position: 'fixed',
    right: '0',
    bottom: '0',
    width: '0',
    height: '0',
    border: '0',
    visibility: 'hidden',
  });
  cadre.src = url;
  return cadre;
}

function attendreChargement(cadre: HTMLIFrameElement): Promise<void> {
  return new Promise((resoudre, rejeter) => {
    const minuterie = window.setTimeout(() => {
      cadre.removeEventListener('load', surChargement);
      rejeter(new ErreurImpression('Le PDF ne s’est pas chargé dans le cadre d’impression.'));
    }, DELAI_CHARGEMENT_CADRE_MS);
    function surChargement() {
      window.clearTimeout(minuterie);
      resoudre();
    }
    cadre.addEventListener('load', surChargement, { once: true });
  });
}

/**
 * Durée pendant laquelle la page porte le nom de la liste après `print()`. Chromium mémorise le
 * titre de l'onglet à la création de l'aperçu d'impression et en tire le nom proposé par
 * « Enregistrer au format PDF ». Mesuré (Chromium fenêtré) : titre rendu 20 ms après print(),
 * l'aperçu garde le nom de la liste ; rendu aussitôt (même tâche), il prend le titre du site.
 * 2 s laissent une large marge ; ni beforeprint/afterprint ni focus ne sont fiables ici
 * (print() d'un cadre PDF n'attend pas la fermeture de l'aperçu et ne les déclenche pas).
 */
export const DUREE_TITRE_IMPRESSION_MS = 2_000;

/**
 * Charge le PDF (URL blob) dans un cadre caché et ouvre la boîte d'impression du navigateur.
 *
 * La page prend le titre `titre` (= métadonnée Title du PDF) pendant DUREE_TITRE_IMPRESSION_MS.
 * Le cadre reste en place (invisible) jusqu'à l'appel de la fonction renvoyée : le retirer
 * pendant que l'aperçu est ouvert pourrait le fermer. L'aperçu étant modal pour l'onglet,
 * l'appelant le libère à l'impression suivante ou au démontage.
 */
export async function imprimerDansCadre(url: string, titre: string): Promise<LibererImpression> {
  const cadre = creerCadre(url);
  document.body.append(cadre);
  try {
    await attendreChargement(cadre);
  } catch (erreur) {
    cadre.remove();
    throw erreur;
  }

  const titreAvant = document.title;
  let minuterieTitre: number | undefined;
  const rendreTitre = () => {
    if (minuterieTitre === undefined) return;
    window.clearTimeout(minuterieTitre);
    minuterieTitre = undefined;
    document.title = titreAvant;
  };
  const liberer: LibererImpression = () => {
    rendreTitre();
    cadre.remove();
  };

  document.title = titre;
  minuterieTitre = window.setTimeout(rendreTitre, DUREE_TITRE_IMPRESSION_MS);
  try {
    const fenetre = cadre.contentWindow;
    if (fenetre === null) throw new ErreurImpression('Cadre d’impression sans fenêtre.');
    fenetre.print();
  } catch (erreur) {
    liberer();
    throw erreur instanceof ErreurImpression
      ? erreur
      : new ErreurImpression('Impression du cadre refusée.', { cause: erreur });
  }
  return liberer;
}
