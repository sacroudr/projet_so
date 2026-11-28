import { ErreurLecture } from '../erreurs';
import { MESSAGES } from '../messages';
import type { Anomalie, LigneListe, ResultatLectureListe } from '../domain/types';
import { FILTRES } from '../generation/gabarit';

/*
 * Contrôles de bonne lecture d'une « Liste de comptage » (demande 2, D2-03, D2-10) : aucune
 * ligne perdue ni ajoutée. Une liste DBS n'a ni date par ligne ni total : la complétude est
 * vérifiée en comptant, indépendamment de la lecture des cellules, les rangées du tableau.
 */

function bloquanteEtat(page: number, texteBrut: string, raison: string): Anomalie {
  return { page, texteBrut, raison, bloquante: true, portee: 'etat' };
}

function avertissement(page: number, texteBrut: string, raison: string): Anomalie {
  return { page, texteBrut, raison, bloquante: false, portee: 'ligne' };
}

const pluriel = (n: number, mot: string): string => `${n} ${mot}${n > 1 ? 's' : ''}`;

/** « 1 rangée du tableau n’a pas pu être lue (40 rangées, 39 lignes lues) ». */
function phraseComptage(lues: number, rangees: number): string {
  const detail = `(${pluriel(rangees, 'rangée')}, ${pluriel(lues, 'ligne')} ${lues > 1 ? 'lues' : 'lue'})`;
  const ecart = rangees - lues;
  if (ecart > 1) return `${ecart} rangées du tableau n’ont pas pu être lues ${detail}`;
  if (ecart === 1) return `1 rangée du tableau n’a pas pu être lue ${detail}`;
  return `Plus de lignes lues que de rangées dans le tableau ${detail}`;
}

/** Avertissement sur chaque répétition exacte (même fournisseur + référence + casier). */
function controlerDoublons(lignes: readonly LigneListe[]): Anomalie[] {
  const premieres = new Map<string, LigneListe>();
  const anomalies: Anomalie[] = [];
  for (const ligne of lignes) {
    const cle = [ligne.fournisseur, ligne.reference, ligne.casier].join('\u0000');
    const premiere = premieres.get(cle);
    if (premiere === undefined) premieres.set(cle, ligne);
    else {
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

/** Contrôles de cohérence de la liste lue ; s'ajoutent aux anomalies de lecture. */
export function controlerListe(resultat: ResultatLectureListe): Anomalie[] {
  const { diagnostic, lignes, entete } = resultat;
  const anomalies: Anomalie[] = [];
  const premierePage = diagnostic.pagesListe[0] ?? 0;

  if (diagnostic.datesInventaire.length > 1) {
    anomalies.push(
      bloquanteEtat(
        premierePage,
        diagnostic.datesInventaire.join(' / '),
        "Plusieurs dates d'inventaire différentes dans la même liste",
      ),
    );
  }
  if (lignes.length !== diagnostic.nbRangeesTableau) {
    anomalies.push(
      bloquanteEtat(0, '', phraseComptage(lignes.length, diagnostic.nbRangeesTableau)),
    );
  }
  // Le bloc des filtres est repris (D2-06) : il doit être lu, et tenir dans le cadre du gabarit.
  if (entete.filtres.length === 0) {
    anomalies.push(bloquanteEtat(premierePage, '', 'Bloc des filtres introuvable'));
  } else if (entete.filtres.length > FILTRES.lignes.length) {
    anomalies.push(
      bloquanteEtat(
        premierePage,
        entete.filtres.join(' / '),
        `Bloc des filtres de ${entete.filtres.length} lignes (${FILTRES.lignes.length} au plus)`,
      ),
    );
  }
  anomalies.push(...controlerDoublons(lignes));
  return anomalies;
}

/** Liste lue sans erreur mais sans aucun article → ErreurLecture « listeVide ». */
export function verifierLignesPresentes(
  resultat: ResultatLectureListe,
  anomalies: readonly Anomalie[],
): void {
  if (resultat.lignes.length === 0 && !anomalies.some((a) => a.bloquante)) {
    throw new ErreurLecture('listeVide', MESSAGES.listeVide);
  }
}
