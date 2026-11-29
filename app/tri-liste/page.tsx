import type { Metadata } from 'next';
import { CadrePage } from '@/components/CadrePage';
import { ParcoursTri } from '@/components/ParcoursTri';
import { OUTILS } from '@/lib/app/outils';

export const metadata: Metadata = { title: OUTILS.triListe.libelle };

export default function TriListe() {
  return (
    <CadrePage
      outil="triListe"
      titre={OUTILS.triListe.libelle}
      sousTitre="À partir d’une « Liste de comptage » exportée de Dealer Business, obtenir la même liste triée par casier, sans la colonne « Qté théo. »."
    >
      <ParcoursTri />
    </CadrePage>
  );
}
