/** Textes d'erreur affichés à l'utilisateur (requirements.md §6, RG-16). */
export const MESSAGES = {
  pasUnPdf: 'Le fichier doit être un PDF exporté de Dealer Business.',
  pasEtatEcarts: "Ce PDF n'est pas un état « Ecarts d'inventaire » de Dealer Business.",
  pdfScanne:
    'Ce PDF ne contient pas de texte (document scanné). Exportez-le directement depuis Dealer Business.',
  videOuCorrompu: 'Le fichier est vide ou corrompu.',
  protege: 'Le PDF est protégé par mot de passe.',
  aucunArticle: 'Aucun article en écart : rien à recompter',
  tropVolumineux: 'Le fichier dépasse la taille maximale de 10 Mo.',
  tropDePages:
    "Le PDF compte plus de 200 pages : ce n'est pas un état « Ecarts d'inventaire » exploitable.",
  tropComplexe:
    "Le PDF est trop complexe pour être lu : ce n'est pas un état « Ecarts d'inventaire » exporté de Dealer Business.",
  delaiDepasse:
    'La lecture du PDF a pris trop de temps et a été interrompue. Vérifiez que le fichier est bien un état exporté de Dealer Business.',
  unSeulFichier: 'Déposez un seul fichier à la fois.',
  lignesIllisibles:
    'Certaines lignes n’ont pas pu être lues : la liste de comptage n’est pas générée.',
  generationImpossible: 'La liste de comptage n’a pas pu être préparée. Réessayez.',
  fenetreBloquee:
    'Le navigateur a bloqué l’ouverture d’un nouvel onglet. Autorisez-la, ou téléchargez la liste puis imprimez-la.',
} as const;

export type CodeMessage = keyof typeof MESSAGES;
