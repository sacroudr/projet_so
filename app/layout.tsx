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
    "Génère une liste de comptage DBS à partir d'un état « Ecarts d'inventaire », ou trie une liste de comptage DBS par casier. Traitement local, aucun envoi.",
  robots: { index: false, follow: false },
};

/** Thème sombre unique : contrôles natifs (barres de défilement, sélecteurs) en sombre. */
export const viewport: Viewport = { colorScheme: 'dark' };

/**
 * Coque commune : barre de navigation en haut, en-tête et zone centrale propres à chaque page
 * (seule la zone centrale défile), mention de confidentialité toujours visible en bas.
 */
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="fr" className={inter.variable}>
      <body className="min-h-screen font-sans">
        <div className="flex h-dvh flex-col">
          <Navbar />
          {children}
          <MentionConfidentialite />
        </div>
      </body>
    </html>
  );
}
