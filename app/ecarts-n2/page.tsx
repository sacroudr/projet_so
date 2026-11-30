import type { Metadata } from 'next';
import { CadrePage } from '@/components/CadrePage';
import { ParcoursEcartsN3 } from '@/components/ParcoursEcartsN3';
import { OUTILS } from '@/lib/app/outils';

export const metadata: Metadata = { title: OUTILS.ecartsN2.libelle };

export default function EcartsN2() {
  return (
    <CadrePage
      outil="ecartsN2"
      titre={OUTILS.ecartsN2.libelle}
      sousTitre="À partir de l’état « Ecarts d’inventaire » du 2ᵉ comptage exporté de Dealer Business, préparer la liste de comptage N°3 des articles dont l’écart est important, en quantité ou en valeur."
    >
      <ParcoursEcartsN3 />
    </CadrePage>
  );
}
