/**
 * Lecteur XML minimal pour les parties d'un classeur .xlsx (demande 4) : feuille, chaînes
 * partagées, styles, classeur et relations. Pas de DOMParser (indisponible en Node, donc dans
 * les tests unitaires) ni de bibliothèque : un simple parcours des balises, sans aucune
 * évaluation.
 *
 * Sûreté : une déclaration de type de document (`<!DOCTYPE`) est refusée, donc aucune entité
 * déclarée, aucune entité externe et aucune « bombe » d'entités n'est possible ; seules les 5
 * entités prédéfinies et les références numériques de caractères sont décodées.
 */

/** Balise ouvrante (ou auto-fermante) : nom local (préfixe d'espace de noms retiré) et attributs. */
export interface BaliseOuvrante {
  nom: string;
  attributs: Readonly<Record<string, string>>;
  autoFermante: boolean;
}

export interface GestionnaireXml {
  ouverture?: (balise: BaliseOuvrante) => void;
  fermeture?: (nom: string) => void;
  /** Texte entre deux balises, entités décodées (y compris les blancs entre balises). */
  texte?: (texte: string) => void;
}

/** XML mal formé, ou construction refusée (DOCTYPE). */
export class XmlInvalideError extends Error {
  constructor(raison: string) {
    super(`XML invalide : ${raison}`);
    this.name = 'XmlInvalideError';
  }
}

const ENTITES_PREDEFINIES: Readonly<Record<string, string>> = {
  lt: '<',
  gt: '>',
  amp: '&',
  quot: '"',
  apos: "'",
};
const MOTIF_ENTITE = /&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z]+);/g;
const MOTIF_ATTRIBUT = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
/** Plus grand point de code Unicode. */
const POINT_CODE_MAX = 0x10ffff;

/** Décode les entités prédéfinies et numériques ; une entité inconnue est laissée telle quelle. */
export function decoderEntites(texte: string): string {
  if (!texte.includes('&')) return texte;
  return texte.replace(MOTIF_ENTITE, (brut, corps: string) => {
    if (corps.startsWith('#')) {
      const code = corps[1] === 'x' ? parseInt(corps.slice(2), 16) : parseInt(corps.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= POINT_CODE_MAX
        ? String.fromCodePoint(code)
        : brut;
    }
    return ENTITES_PREDEFINIES[corps] ?? brut;
  });
}

/** Nom local d'une balise ou d'un attribut : « x:row » → « row », « r:id » reste « r:id » pour les attributs. */
function nomLocal(nom: string): string {
  const deuxPoints = nom.indexOf(':');
  return deuxPoints === -1 ? nom : nom.slice(deuxPoints + 1);
}

function lireAttributs(corps: string): Record<string, string> {
  const attributs: Record<string, string> = {};
  MOTIF_ATTRIBUT.lastIndex = 0;
  for (let m = MOTIF_ATTRIBUT.exec(corps); m !== null; m = MOTIF_ATTRIBUT.exec(corps)) {
    const [, nom = '', guillemets, apostrophes] = m;
    attributs[nom] = decoderEntites(guillemets ?? apostrophes ?? '');
  }
  return attributs;
}

/** Position du « > » qui ferme la balise, hors valeurs d'attribut entre guillemets (-1 si absent). */
function finDeBalise(xml: string, depuis: number): number {
  let guillemet = 0;
  for (let i = depuis; i < xml.length; i++) {
    const c = xml.charCodeAt(i);
    if (guillemet !== 0) {
      if (c === guillemet) guillemet = 0;
    } else if (c === 0x22 /* " */ || c === 0x27 /* ' */) {
      guillemet = c;
    } else if (c === 0x3e /* > */) {
      return i;
    }
  }
  return -1;
}

/**
 * Parcourt `xml` balise par balise et appelle le gestionnaire. Commentaires, instructions de
 * traitement et sections CDATA (rendues comme texte) sont gérés ; un DOCTYPE est refusé.
 */
export function parcourirXml(xml: string, gestionnaire: GestionnaireXml): void {
  const { ouverture, fermeture, texte } = gestionnaire;
  const longueur = xml.length;
  let position = 0;
  while (position < longueur) {
    const debut = xml.indexOf('<', position);
    if (debut === -1) {
      if (texte !== undefined) texte(decoderEntites(xml.slice(position)));
      return;
    }
    if (debut > position && texte !== undefined) texte(decoderEntites(xml.slice(position, debut)));

    if (xml.startsWith('<!--', debut)) {
      const fin = xml.indexOf('-->', debut + 4);
      if (fin === -1) throw new XmlInvalideError('commentaire non fermé');
      position = fin + 3;
    } else if (xml.startsWith('<![CDATA[', debut)) {
      const fin = xml.indexOf(']]>', debut + 9);
      if (fin === -1) throw new XmlInvalideError('section CDATA non fermée');
      if (texte !== undefined) texte(xml.slice(debut + 9, fin));
      position = fin + 3;
    } else if (xml.startsWith('<?', debut)) {
      const fin = xml.indexOf('?>', debut + 2);
      if (fin === -1) throw new XmlInvalideError('instruction de traitement non fermée');
      position = fin + 2;
    } else if (xml.startsWith('<!', debut)) {
      // <!DOCTYPE …> : déclarations d'entités possibles, jamais présentes dans un .xlsx.
      throw new XmlInvalideError('déclaration DOCTYPE refusée');
    } else {
      const fin = finDeBalise(xml, debut + 1);
      if (fin === -1) throw new XmlInvalideError('balise non fermée');
      if (xml.charCodeAt(debut + 1) === 0x2f /* / */) {
        if (fermeture !== undefined) fermeture(nomLocal(xml.slice(debut + 2, fin).trim()));
      } else {
        const autoFermante = xml.charCodeAt(fin - 1) === 0x2f;
        const corps = xml.slice(debut + 1, autoFermante ? fin - 1 : fin);
        const espace = corps.search(/\s/);
        const nom = nomLocal(espace === -1 ? corps : corps.slice(0, espace));
        if (ouverture !== undefined) {
          ouverture({
            nom,
            attributs: espace === -1 ? {} : lireAttributs(corps.slice(espace)),
            autoFermante,
          });
        }
        if (autoFermante && fermeture !== undefined) fermeture(nom);
      }
      position = fin + 1;
    }
  }
}

/** Échappe un texte pour un contenu ou une valeur d'attribut XML. */
export function echapperXml(texte: string): string {
  return (
    texte
      // Caractères interdits en XML 1.0 (contrôles C0 hors tabulation et sauts de ligne).
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  );
}
