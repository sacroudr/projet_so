import type { Metadata } from 'next';
import { CadrePage } from '@/components/CadrePage';
import { ParcoursTri } from '@/components/ParcoursTri';

export const metadata: Metadata = { title: 'Trier une liste de comptage' };

export default function TriListe() {
  return (
    <CadrePage
      outil="triListe"
      titre="Trier une liste de comptage"
      sousTitre="À partir d’une « Liste de comptage » exportée de Dealer Business, obtenez la même liste triée par casier, sans la colonne « Qté théo. »."
    >
      <ParcoursTri />
    </CadrePage>
  );
}
