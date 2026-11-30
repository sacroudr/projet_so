import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { MentionConfidentialite } from '@/components/CadrePage';
import { Navbar } from '@/components/Navbar';
import './globals.css';

/**
 * Inter (design-system.md §4), police variable. next/font la télécharge AU BUILD et la sert
 * depuis /_next/static/media : aucune requête vers Google à l'exécution, CSP font-src 'self'.
 */
const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: 'Liste de comptage',
  description:
    "Génère une liste de comptage DBS à partir d'un état « Ecarts d'inventaire » (1er ou 2e comptage), ou trie une liste de comptage DBS par casier. Traitement local, aucun envoi.",
  robots: { index: false, follow: false },
};

/** Thème sombre unique : contrôles natifs (barres de défilement, sélecteurs) en sombre. */
export const viewport: Viewport = { colorScheme: 'dark' };

/**
 * Coque commune : barre de navigation collante en haut, en-tête et zone centrale propres à chaque
 * page, mention de confidentialité en bas (design-system.md §7).
 *  - Écran haut (≥ 900 px) : coque à la hauteur de l'écran, seule la zone centrale défile et la
 *    mention reste visible.
 *  - Écran bas : la page entière défile (la navbar reste collée en haut), pour ne pas réduire
 *    l'aperçu à quelques lignes ; la mention suit le contenu.
 */
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="fr" className={inter.variable}>
      <body className="min-h-screen font-sans">
        <div className="flex min-h-dvh flex-col ecran-haut:h-dvh">
          <Navbar />
          {children}
          <MentionConfidentialite />
        </div>
      </body>
    </html>
  );
}
