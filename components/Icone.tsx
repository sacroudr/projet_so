import type { ReactNode } from 'react';

/**
 * Famille d'icônes unique du site (design-system.md §6) : SVG en ligne, style « outline »
 * (tracé 1,75 px, extrémités arrondies, grille 24 px, dessin dans l'esprit Lucide).
 * Décoratives par défaut (aria-hidden) : le texte voisin porte toujours le sens.
 */
const TRACES = {
  ecarts: (
    <>
      <path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1Z" />
      <path d="M16 5h1.5A1.5 1.5 0 0 1 19 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5v-12A1.5 1.5 0 0 1 6.5 5H8" />
      <path d="M9 11h6" />
      <path d="M12 8.5v5" />
      <path d="M9 16.5h6" />
    </>
  ),
  // Demande 3 : presse-papiers de la liste, lignes en entonnoir (liste filtrée).
  ecartsN2: (
    <>
      <path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1Z" />
      <path d="M16 5h1.5A1.5 1.5 0 0 1 19 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5v-12A1.5 1.5 0 0 1 6.5 5H8" />
      <path d="M8.5 10h7" />
      <path d="M10 13.5h4" />
      <path d="M11.25 17h1.5" />
    </>
  ),
  // Demande 4 : contrôle du stock (balance : stock initial + écarts = stock final).
  controle: (
    <>
      <path d="M12 4v16" />
      <path d="M8 20h8" />
      <path d="M5 7h14" />
      <path d="m5 7-2.5 6a2.5 2.5 0 0 0 5 0z" />
      <path d="m19 7-2.5 6a2.5 2.5 0 0 0 5 0z" />
    </>
  ),
  recherche: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </>
  ),
  fermer: (
    <>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </>
  ),
  inverser: (
    <>
      <path d="M7 4v16" />
      <path d="m3 8 4-4 4 4" />
      <path d="M17 20V4" />
      <path d="m21 16-4 4-4-4" />
    </>
  ),
  tableur: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="1.5" />
      <path d="M4 9.5h16" />
      <path d="M4 15h16" />
      <path d="M10 9.5V20" />
    </>
  ),
  chevron: <path d="m9 6 6 6-6 6" />,
  equation: (
    <>
      <path d="M5 8h5" />
      <path d="M7.5 5.5v5" />
      <path d="M14 8h5" />
      <path d="M5 16h5" />
      <path d="M14 14.5h5" />
      <path d="M14 17.5h5" />
    </>
  ),
  filtre: <path d="M4 5h16l-6.25 7.5V18l-3.5 1.75V12.5z" />,
  tri: (
    <>
      <path d="m3 16 4 4 4-4" />
      <path d="M7 20V4" />
      <path d="M11 4h10" />
      <path d="M11 8h7" />
      <path d="M11 12h4" />
    </>
  ),
  depot: (
    <>
      <path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z" />
      <path d="M14 3v4h4" />
      <path d="M12 17.5v-6" />
      <path d="m9.5 14 2.5-2.5 2.5 2.5" />
    </>
  ),
  fichier: (
    <>
      <path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z" />
      <path d="M14 3v4h4" />
      <path d="M9 13h6" />
      <path d="M9 17h4" />
    </>
  ),
  telecharger: (
    <>
      <path d="M12 4v11" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 20h14" />
    </>
  ),
  imprimer: (
    <>
      <path d="M7 9V4h10v5" />
      <rect x="4" y="9" width="16" height="7" rx="1.5" />
      <path d="M7 14h10v6H7z" />
    </>
  ),
  recommencer: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
    </>
  ),
  fleche: (
    <>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </>
  ),
  succes: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.5 2.5 2.5 4.5-5" />
    </>
  ),
  erreur: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5" />
      <path d="M12 16.5h.01" />
    </>
  ),
  avertissement: (
    <>
      <path d="M10.3 4.2 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9.5v4" />
      <path d="M12 17h.01" />
    </>
  ),
  cadenas: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  articles: (
    <>
      <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z" />
      <path d="m4 7.5 8 4.5 8-4.5" />
      <path d="M12 12v9" />
    </>
  ),
  casier: (
    <>
      <rect x="3.5" y="4" width="17" height="16" rx="1.5" />
      <path d="M3.5 12h17" />
      <path d="M10 8h4" />
      <path d="M10 16h4" />
    </>
  ),
  pages: (
    <>
      <path d="M8 7V4.5A1.5 1.5 0 0 1 9.5 3h9A1.5 1.5 0 0 1 20 4.5v12a1.5 1.5 0 0 1-1.5 1.5H16" />
      <rect x="4" y="7" width="12" height="14" rx="1.5" />
    </>
  ),
  valeur: (
    <>
      <path d="M17.5 6.5A7 7 0 1 0 17.5 17.5" />
      <path d="M4 10h9" />
      <path d="M4 14h9" />
    </>
  ),
  numero: (
    <>
      <path d="M5 9h14" />
      <path d="M5 15h14" />
      <path d="M10 4 8 20" />
      <path d="m16 4-2 16" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type NomIcone = keyof typeof TRACES;

export interface IconeProps {
  nom: NomIcone;
  /** Classes de taille/couleur, ex. « h-5 w-5 text-accent ». */
  className?: string;
}

export function Icone({ nom, className = 'h-5 w-5' }: IconeProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {TRACES[nom]}
    </svg>
  );
}

/** Indicateur de chargement (cercle ouvert qui tourne ; immobile si mouvement réduit). */
export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className={`shrink-0 animate-spin ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
    >
      <path d="M21 12a9 9 0 1 1-6.2-8.56" />
    </svg>
  );
}
