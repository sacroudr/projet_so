import { ErreurLecture } from '../erreurs';
import { MESSAGES } from '../messages';
import type { Anomalie, LigneEcart, ResultatLecture } from '../domain/types';
import { MOTIF_DATE_LIGNE } from '../extraction/lireEcarts';

function bloquante(page: number, texteBrut: string, raison: string): Anomalie {
  return { page, texteBrut, raison, bloquante: true, portee: 'ligne' };
}

function bloquanteEtat(page: number, texteBrut: string, raison: string): Anomalie {
  return { page, texteBrut, raison, bloquante: true, portee: 'etat' };
}

function avertissement(page: number, texteBrut: string, raison: string): Anomalie {
  return { page, texteBrut, raison, bloquante: false, portee: 'ligne' };
}

/** « 1 ligne du tableau n’a pas pu être lue » / « 3 lignes du tableau n’ont pas pu être lues ». */
function phraseComptage(lues: number, dates: number): string {
  const ecart = Math.abs(dates - lues);
  const pluriel = ecart > 1;
  if (dates > lues) {
    return pluriel
      ? `${ecart} lignes du tableau n’ont pas pu être lues`
      : `1 ligne du tableau n’a pas pu être lue`;
  }
  return pluriel
    ? `${ecart} lignes lues n’ont pas de date valide dans la colonne Date`
    : `1 ligne lue n’a pas de date valide dans la colonne Date`;
}

/** Σ Mont. Ecart (cellules vides comptées 0). */
export function sommeMontants(lignes: readonly LigneEcart[]): number {
  return lignes.reduce((somme, ligne) => somme + (ligne.montantEcartCentimes ?? 0), 0);
}

function controlerLigne(ligne: LigneEcart): Anomalie | null {
  const raisons: string[] = [];
  if (ligne.reference.trim() === '') raisons.push('référence absente');
  // Fournisseur vide accepté : DBS exporte des articles sans fournisseur (Sonia, 07/12/2026).
  if (!MOTIF_DATE_LIGNE.test(ligne.date)) raisons.push('date absente ou invalide');
  if (ligne.ecartCentiemes !== ligne.qteComptCentiemes - ligne.qteTheoCentiemes) {
    raisons.push('Ecart ≠ Qté compt − Qté théo.');
  }
  if (raisons.length === 0) return null;
  return bloquante(ligne.page, ligne.texteBrut, `Ligne incohérente : ${raisons.join(' ; ')}`);
}

/** Avertissement sur chaque répétition exacte (même fournisseur + référence + casier). */
function controlerDoublons(lignes: readonly LigneEcart[]): Anomalie[] {
  const premieres = new Map<string, LigneEcart>();
  const anomalies: Anomalie[] = [];
  for (const ligne of lignes) {
    const cle = [ligne.fournisseur, ligne.reference, ligne.localisation].join('\u0000');
    const premiere = premieres.get(cle);
    if (premiere === undefined) {
      premieres.set(cle, ligne);
    } else {
      anomalies.push(
        avertissement(
          ligne.page,
          ligne.texteBrut,
          `Doublon exact (même fournisseur, référence et casier qu'une ligne de la page ${premiere.page})`,
        ),
      );
    }
  }
  return anomalies;
}

/**
 * Contrôles de cohérence (architecture.md §5) ; renvoie les anomalies détectées
 * (bloquantes ou avertissements), en plus de celles déjà produites par la lecture.
 * Seuls des contrôles de bonne lecture sont faits (décision de Sonia, 26/11/2026) :
 * aucun rapprochement avec les totaux DBS (« Valeur des écarts », Ecart × PMP).
 */
export function controler(resultat: ResultatLecture): Anomalie[] {
  const { diagnostic, lignes } = resultat;
  const anomalies: Anomalie[] = [];

  if (diagnostic.pagesEcarts.length === 0) {
    anomalies.push(bloquanteEtat(0, '', "Aucune page « Ecarts d'inventaire »"));
  }
  if (diagnostic.datesInventaire.length > 1) {
    anomalies.push(
      bloquanteEtat(
        diagnostic.pagesEcarts[0] ?? 0,
        diagnostic.datesInventaire.join(' / '),
        "Plusieurs dates d'inventaire différentes dans le même état",
      ),
    );
  }
  if (lignes.length !== diagnostic.nbDatesTrouvees) {
    // Contrôle global (§5) : nb de lignes lues = nb de dates de la colonne Date.
    // Constat sur tout l'état (page 0 : aucune page précise).
    anomalies.push(bloquanteEtat(0, '', phraseComptage(lignes.length, diagnostic.nbDatesTrouvees)));
  }
  for (const ligne of lignes) {
    const probleme = controlerLigne(ligne);
    if (probleme !== null) anomalies.push(probleme);
  }
  anomalies.push(...controlerDoublons(lignes));
  return anomalies;
}

/** true si au moins une anomalie bloque la génération (RG-15). */
export function estBloquant(anomalies: readonly Anomalie[]): boolean {
  return anomalies.some((a) => a.bloquante);
}

/**
 * RG-16 : état lu sans erreur mais sans aucun article → ErreurLecture « aucunArticle ».
 * Si des lignes ont été rejetées (anomalies bloquantes), ce sont elles qu'il faut afficher.
 */
export function verifierArticlesPresents(
  resultat: ResultatLecture,
  anomalies: readonly Anomalie[],
): void {
  if (resultat.lignes.length === 0 && !estBloquant(anomalies)) {
    throw new ErreurLecture('aucunArticle', MESSAGES.aucunArticle);
  }
}
