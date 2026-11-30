import { readFileSync } from 'node:fs';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, type PDFFont } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  BORNES_COLONNES,
  CADRE_COMPTAGE_SIGNATURE,
  COLONNES,
  ENTETE,
  FILTRES,
  PAGE,
  PIED,
  TABLEAU,
  TAILLES_POLICE,
  couperALaLargeur,
  yBasLigne,
  type CleColonne,
  type MesureTexte,
} from '@/lib/generation/gabarit';

const TOLERANCE = 0.05;
const largeurTableau = TABLEAU.xDroite - TABLEAU.xGauche;

describe('gabarit — cohérence géométrique', () => {
  it('grille DBS à 8 colonnes (base de la N°3 et du modèle), la dernière intitulée « PMP »', () => {
    expect(COLONNES.map((c) => c.intitule)).toEqual([
      'Fournis.',
      'Constr.',
      'Référence',
      'Désignation',
      'Casier',
      'Qté compt',
      'Comptag',
      'PMP',
    ]);
    expect(BORNES_COLONNES).toHaveLength(COLONNES.length + 1);
  });

  it('bornes strictement croissantes et contiguës', () => {
    for (let i = 1; i < BORNES_COLONNES.length; i++) {
      expect(BORNES_COLONNES[i]).toBeGreaterThan(BORNES_COLONNES[i - 1] ?? Infinity);
    }
    COLONNES.forEach((colonne, i) => {
      expect(colonne.xGauche).toBe(BORNES_COLONNES[i]);
      expect(colonne.xDroite).toBe(BORNES_COLONNES[i + 1]);
    });
  });

  it('somme des largeurs = largeur du tableau (190 mm)', () => {
    const somme = COLONNES.reduce((total, c) => total + c.largeur, 0);
    expect(somme).toBeCloseTo(largeurTableau, 1);
    expect(largeurTableau).toBeCloseTo((190 * 72) / 25.4, 1);
  });

  it('tableau, cadres et textes dans la page', () => {
    expect(TABLEAU.xGauche).toBeGreaterThan(0);
    expect(TABLEAU.xDroite).toBeLessThan(PAGE.largeur);
    const hautTableau = TABLEAU.enTete.yBas + TABLEAU.enTete.hauteur;
    expect(hautTableau).toBeLessThan(FILTRES.cadre.y);
    expect(hautTableau).toBeLessThan(CADRE_COMPTAGE_SIGNATURE.cadre.y);
    expect(ENTETE.dealer.position.y).toBeLessThan(PAGE.hauteur);
    expect(ENTETE.cadreTitre.y + ENTETE.cadreTitre.hauteur).toBeLessThan(ENTETE.dealer.position.y);
    expect(FILTRES.cadre.x + FILTRES.cadre.largeur).toBeLessThan(CADRE_COMPTAGE_SIGNATURE.cadre.x);
  });

  it('les 40 lignes tiennent au-dessus du trait de pied de page', () => {
    expect(TABLEAU.lignes.nombre).toBe(40);
    const basDerniereLigne = yBasLigne(TABLEAU.lignes.nombre - 1);
    expect(basDerniereLigne).toBeCloseTo(53.08, 1); // mesuré sur le modèle
    expect(basDerniereLigne).toBeGreaterThan(PIED.trait.y);
    expect(PIED.gauche.y).toBeLessThan(PIED.trait.y);
    expect(PIED.gauche.y).toBeGreaterThan(0);
  });

  it('la ligne d’intitulés est la « ligne −1 » du pas régulier', () => {
    expect(TABLEAU.enTete.yBas - TABLEAU.lignes.yBasPremiere).toBeCloseTo(TABLEAU.lignes.pas, 1);
    expect(TABLEAU.lignes.hauteurCellule).toBeLessThan(TABLEAU.lignes.pas);
    expect(TABLEAU.lignes.decalageTexte + TAILLES_POLICE.corps).toBeLessThan(
      TABLEAU.lignes.hauteurCellule,
    );
  });

  it('chaque texte de colonne et sa largeur utile restent dans la cellule', () => {
    for (const c of COLONNES) {
      expect(c.largeurUtile).toBeGreaterThan(0);
      if (c.alignement === 'gauche') {
        expect(c.xTexte).toBeGreaterThan(c.xGauche);
        expect(c.xTexte + c.largeurUtile).toBeLessThanOrEqual(c.xDroite + TOLERANCE);
      } else {
        expect(c.xTexte).toBeLessThan(c.xDroite);
        expect(c.xTexte - c.largeurUtile).toBeGreaterThanOrEqual(c.xGauche - TOLERANCE);
      }
    }
  });

  it('PMP et Qté compt alignés à droite, colonnes texte à gauche', () => {
    const alignement = (cle: CleColonne) => COLONNES.find((c) => c.cle === cle)?.alignement;
    expect(alignement('qteCompt')).toBe('droite');
    expect(alignement('pmp')).toBe('droite');
    for (const cle of [
      'fournisseur',
      'constructeur',
      'reference',
      'designation',
      'casier',
    ] as const) {
      expect(alignement(cle)).toBe('gauche');
    }
  });

  it('7 filtres, de haut en bas, dans leur cadre', () => {
    expect(FILTRES.lignes).toHaveLength(7);
    for (let i = 1; i < FILTRES.lignes.length; i++) {
      expect(FILTRES.lignes[i]?.y).toBeLessThan(FILTRES.lignes[i - 1]?.y ?? -Infinity);
    }
    for (const ligne of FILTRES.lignes) {
      expect(ligne.y).toBeGreaterThan(FILTRES.cadre.y);
      expect(ligne.y).toBeLessThan(FILTRES.cadre.y + FILTRES.cadre.hauteur);
    }
  });
});

describe('gabarit — troncature à la DBS', () => {
  let arimo: PDFFont;
  let mesurer: MesureTexte;
  const largeur = (cle: CleColonne): number =>
    COLONNES.find((c) => c.cle === cle)?.largeurUtile ?? 0;

  beforeAll(async () => {
    const document = await PDFDocument.create();
    document.registerFontkit(fontkit);
    arimo = await document.embedFont(readFileSync('public/fonts/Arimo-Regular.ttf'), {
      subset: true,
    });
    mesurer = (texte) => arimo.widthOfTextAtSize(texte, TAILLES_POLICE.corps);
  });

  it.each([
    ['TRIGANO SERVICES', 'TRIGANO S'],
    ['CMC DISTRIBUTION', 'CMC DISTR'],
    ['ANTARES DIFFUSION', 'ANTARES D'],
    ['EURO ACCESSOIRES', 'EURO ACC'],
    ['CMC FULL SERVICES', 'CMC FULL'],
    ['SUNROAD EQUIPEMENT', 'SUNROAD'],
    ['THETFORD SARL', 'THETFORD'],
    ['AUTRES MARQUES', 'AUTRES M'],
    ['ACCESTORE', 'ACCESTOR'],
    ['DELESTREZ', 'DELESTRE'],
    ['TRIGANO MDC', 'TRIGANO M'],
    ['BURSTNER', 'BURSTNER'],
  ])('16 mm : « %s » → « %s »', (source, attendu) => {
    expect(couperALaLargeur(source, largeur('fournisseur'), mesurer)).toBe(attendu);
    expect(couperALaLargeur(source, largeur('constructeur'), mesurer)).toBe(attendu);
  });

  it.each([
    ['1 CARTOUCHE CERAMIQUE Ø40 POUR MITIGEUR', '1 CARTOUCHE CERAMIQUE Ø40 POUR MIT'],
    ['ENTRETOISE DE MONTAGE POUR INSTALLATION', 'ENTRETOISE DE MONTAGE POUR INSTALL'],
    ['2 PATINS POLYAMIDE POUR PROFIL DE PORTE', '2 PATINS POLYAMIDE POUR PROFIL DE PO'],
    ['AUTORADIO 2DIN CD MP3 USB PILOTE IPOD', 'AUTORADIO 2DIN CD MP3 USB PILOTE IPO'],
    ['LYRE HAUTE PRESSION 70 CM', 'LYRE HAUTE PRESSION 70 CM'],
  ])('Désignation : « %s » → « %s »', (source, attendu) => {
    expect(couperALaLargeur(source, largeur('designation'), mesurer)).toBe(attendu);
  });

  it('pas de « … », espaces finaux retirés, chaîne vide inchangée', () => {
    expect(couperALaLargeur('', 10, mesurer)).toBe('');
    expect(couperALaLargeur('ABC   ', 100, mesurer)).toBe('ABC');
    expect(couperALaLargeur('W'.repeat(50), 20, mesurer)).not.toContain('…');
  });

  it('les valeurs déjà coupées par DBS dans le modèle sont stables', () => {
    const mesures = JSON.parse(readFileSync('scripts/mesures-modele.json', 'utf8')) as {
      pages: { textes: { texte: string; x: number; y: number; taille: number }[] }[];
    };
    const colonnesTexte = COLONNES.filter((c) => c.alignement === 'gauche');
    let verifiees = 0;
    for (const page of mesures.pages) {
      for (const t of page.textes) {
        if (
          t.taille !== TAILLES_POLICE.corps ||
          t.y > TABLEAU.lignes.yBasPremiere + TABLEAU.lignes.pas
        )
          continue;
        const colonne = colonnesTexte.find((c) => Math.abs(c.xTexte - t.x) < 0.5);
        if (!colonne) continue;
        expect(couperALaLargeur(t.texte, colonne.largeurUtile, mesurer)).toBe(t.texte.trimEnd());
        verifiees++;
      }
    }
    expect(verifiees).toBeGreaterThan(500);
  });
});
