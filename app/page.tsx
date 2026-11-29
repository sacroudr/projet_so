import { CadrePage } from '@/components/CadrePage';
import { ParcoursEcarts } from '@/components/ParcoursEcarts';

export default function Accueil() {
  return (
    <CadrePage
      outil="ecarts"
      titre="Liste de comptage"
      sousTitre="À partir de l’état « Ecarts d’inventaire » exporté de Dealer Business, préparez la liste des articles à recompter."
    >
      <ParcoursEcarts />
    </CadrePage>
  );
}
