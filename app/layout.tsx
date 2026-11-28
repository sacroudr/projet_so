import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { MentionConfidentialite } from '@/components/CadrePage';
import { Navbar } from '@/components/Navbar';
import './globals.css';

export const metadata: Metadata = {
  title: 'Liste de comptage',
  description:
    "Génère une liste de comptage DBS à partir d'un état « Ecarts d'inventaire », ou trie une liste de comptage DBS par casier. Traitement local, aucun envoi.",
  robots: { index: false, follow: false },
};

/**
 * Coque commune : barre de navigation en haut, en-tête et zone centrale propres à chaque page
 * (seule la zone centrale défile), mention de confidentialité toujours visible en bas.
 */
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="fr">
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
