import type { Metadata } from 'next';
import { CadrePage } from '@/components/CadrePage';
import { ParcoursControleStock } from '@/components/ParcoursControleStock';
import { OUTILS } from '@/lib/app/outils';

export const metadata: Metadata = { title: OUTILS.controleStock.libelle };

export default function ControleStock() {
  return (
    <CadrePage
      outil="controleStock"
      titre={OUTILS.controleStock.libelle}
      sousTitre="À partir des exports Excel de Dealer Business (stock initial, écarts d’inventaire, stock final), vérifier que stock initial + écarts = stock final, en quantité et en valeur PMP, et détailler chaque anomalie."
    >
      <ParcoursControleStock />
    </CadrePage>
  );
}
