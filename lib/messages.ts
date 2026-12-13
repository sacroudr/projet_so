/** Textes d'erreur affichés à l'utilisateur (requirements.md §6, RG-16 ; demande 2 : D2-10). */
export const MESSAGES = {
  pasUnPdf: 'Le fichier doit être un PDF exporté de Dealer Business.',
  pasEtatEcarts: "Ce PDF n'est pas un état « Ecarts d'inventaire » de Dealer Business.",
  pdfScanne:
    'Ce PDF ne contient pas de texte (document scanné). L’exporter directement depuis Dealer Business.',
  videOuCorrompu: 'Le fichier est vide ou corrompu.',
  protege: 'Le PDF est protégé par mot de passe.',
  aucunArticle: 'Aucun article en écart : rien à recompter',
  tropVolumineux: 'Le fichier dépasse la taille maximale de 10 Mo.',
  tropDePages:
    "Le PDF compte plus de 200 pages : ce n'est pas un état « Ecarts d'inventaire » exploitable.",
  tropComplexe:
    "Le PDF est trop complexe pour être lu : ce n'est pas un état « Ecarts d'inventaire » exporté de Dealer Business.",
  delaiDepasse:
    'La lecture du PDF a pris trop de temps et a été interrompue. Vérifier que le fichier est bien un état exporté de Dealer Business.',
  unSeulFichier: 'Déposer un seul fichier à la fois.',
  lignesIllisibles:
    'Certaines lignes n’ont pas pu être lues : la liste de comptage n’est pas générée.',
  generationImpossible: 'La liste de comptage n’a pas pu être préparée. Réessayer.',
  impressionImpossible:
    'La liste de comptage n’a pas pu être ouverte pour l’impression. La télécharger puis l’imprimer.',
  fenetreBloquee:
    'Le navigateur a bloqué l’ouverture d’un nouvel onglet. L’autoriser, ou télécharger la liste puis l’imprimer.',
  // Demande 2 : tri d'une « Liste de comptage »
  pasListeComptage: "Ce PDF n'est pas une « Liste de comptage » de Dealer Business.",
  etatEcartsSurTri: "Ce PDF est un état « Ecarts d'inventaire », pas une « Liste de comptage ».",
  listeVide: 'La liste de comptage ne contient aucun article : rien à trier.',
  lignesIllisiblesTri:
    'Certaines lignes n’ont pas pu être lues : la liste triée n’est pas générée.',
  tropDePagesListe:
    "Le PDF compte plus de 200 pages : ce n'est pas une « Liste de comptage » exploitable.",
  tropComplexeListe:
    "Le PDF est trop complexe pour être lu : ce n'est pas une « Liste de comptage » exportée de Dealer Business.",
  // Demande 3 : écarts du 2e comptage → liste de comptage N°3 (D3-11)
  aucunArticleRetenuN3: 'Aucun article ne respecte les conditions : rien à recompter.',
  // Demande 4 : contrôle du stock après inventaire (exports Excel .xlsx de DBS)
  xlsxPasUnClasseur: 'Le fichier doit être un classeur Excel (.xlsx) exporté de Dealer Business.',
  xlsxAncienFormat:
    'Ce classeur est au format Excel 97-2003 (.xls) ou protégé par mot de passe : l’enregistrer au format .xlsx, sans mot de passe, puis le déposer à nouveau.',
  xlsxPdf:
    'Ce fichier est un PDF : cette étape attend les exports Excel (.xlsx) du stock et des écarts d’inventaire.',
  xlsxTropVolumineux: 'Le fichier dépasse la taille maximale de 20 Mo.',
  xlsxTropDeLignes:
    'Le classeur compte plus de 200 000 lignes : ce n’est pas un export Dealer Business exploitable.',
  xlsxCorrompu: 'Le classeur Excel est vide ou corrompu.',
  exportNonReconnu:
    'Ce classeur n’est ni un « Stock » (EDITION DU STOCK valorisé par le PMP ou le Prix d’Achat), ni un « Stock négatif » (EDITION DU STOCK NEGATIF), ni une liste « Ecarts d’inventaire » exportés de Dealer Business.',
  exportIllisible:
    'Certaines lignes du classeur n’ont pas pu être lues : le contrôle n’est pas possible avec ce fichier.',
  exportSansArticle: 'Le classeur ne contient aucun article.',
  exportTotauxIncoherents:
    'Les lignes « Totaux » du classeur ne correspondent pas aux articles lus : vérifier l’export.',
} as const;

export type CodeMessage = keyof typeof MESSAGES;

/** Outils (onglets) du site (voir lib/app/outils.ts). */
export type Outil = 'ecarts' | 'triListe' | 'ecartsN2' | 'controleStock';

/**
 * Nature d'un document DBS déposé sur un onglet qui ne le traite pas : l'erreur porte cette
 * nature, et l'écran renvoie vers TOUS les onglets dont c'est l'entrée (D2-10, demande 3).
 */
export type DocumentDbs = 'etatEcarts' | 'listeComptage' | 'exportsStock';

/**
 * Phrase ajoutée sous le message quand le fichier déposé relève d'un autre onglet (un état
 * d'écarts sur la page de tri, une liste de comptage sur une page d'écarts). Elle cite le
 * libellé exact de chaque onglet visé (vérifié par tests/unit/erreurs.test.ts).
 */
export const RENVOIS: Readonly<Record<DocumentDbs, string>> = {
  etatEcarts:
    'C’est un état « Ecarts d’inventaire » : pour préparer la liste des articles à recompter, utiliser l’onglet « Liste des écarts → Liste de comptage N°2 » ou, après un 2ᵉ comptage, l’onglet « Liste des écarts N°2 → Liste de comptage N°3 ».',
  listeComptage:
    'C’est une « Liste de comptage » : pour la trier par casier, utiliser l’onglet « Trier la liste des pièces non comptées ».',
  exportsStock:
    'Ce sont des exports Excel du stock : pour contrôler le stock après inventaire, utiliser l’onglet « Contrôle du stock après inventaire ».',
};
