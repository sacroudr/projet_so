import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { ErreurLecture } from '@/lib/erreurs';
import { chargerPdf, TAILLE_MAX_OCTETS, verifierFichier } from '@/lib/extraction/chargerPdf';
import { lireEcarts } from '@/lib/extraction/lireEcarts';
import type { ChargeurPdfjs, ModulePdfjs } from '@/lib/extraction/pdfjs';
import {
  OUTILS,
  ORDRE_OUTILS,
  intituleEtape,
  libelleBarre,
  numeroEtape,
  outilsPour,
} from '@/lib/app/outils';
import { MESSAGES, RENVOIS, type CodeMessage } from '@/lib/messages';
import { chargerDonnees, chargerFixture } from './outils/fixtures';

const encodeur = new TextEncoder();

/** Attend une ErreurLecture portant le code et le message français attendus. */
async function attendreErreur(action: () => unknown, code: CodeMessage): Promise<void> {
  let erreur: unknown;
  try {
    await action();
  } catch (e) {
    erreur = e;
  }
  expect(erreur).toBeInstanceOf(ErreurLecture);
  expect((erreur as ErreurLecture).code).toBe(code);
  expect((erreur as ErreurLecture).message).toBe(MESSAGES[code]);
}

/** PDF A4 paysage avec des lignes de texte (x, y depuis le haut). */
async function pdfAvecTextes(
  textes: ReadonlyArray<{ texte: string; x: number; y: number; taille?: number }>,
) {
  const doc = await PDFDocument.create();
  const police = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([842, 595]);
  for (const { texte, x, y, taille = 10 } of textes) {
    page.drawText(texte, { x, y: 595 - y, size: taille, font: police });
  }
  return doc.save();
}

describe('verifierFichier', () => {
  it('fichier vide → vide ou corrompu', () =>
    attendreErreur(() => verifierFichier(new Uint8Array()), 'videOuCorrompu'));

  it('pas un PDF (même renommé .pdf) → pasUnPdf', () =>
    attendreErreur(
      () => verifierFichier(encodeur.encode('PK\u0003\u0004 contenu zip')),
      'pasUnPdf',
    ));

  it('texte qui contient %PDF- plus loin → pasUnPdf (signature en tête exigée)', () =>
    attendreErreur(() => verifierFichier(encodeur.encode('xx%PDF-1.7')), 'pasUnPdf'));

  it('plus de 10 Mo → tropVolumineux', () =>
    attendreErreur(() => verifierFichier(new Uint8Array(TAILLE_MAX_OCTETS + 1)), 'tropVolumineux'));

  it('signature %PDF- acceptée', () => {
    expect(() => verifierFichier(encodeur.encode('%PDF-1.4\n'))).not.toThrow();
  });
});

describe('chargerPdf', () => {
  it('non-PDF → pasUnPdf, sans charger pdf.js', async () => {
    let charge = false;
    const espion: ChargeurPdfjs = async () => {
      charge = true;
      throw new Error('ne doit pas être appelé');
    };
    await attendreErreur(
      () => chargerPdf(encodeur.encode('bonjour'), { chargeur: espion }),
      'pasUnPdf',
    );
    expect(charge).toBe(false);
  });

  it('PDF vide (0 octet) → vide ou corrompu', () =>
    attendreErreur(() => chargerDonnees(new Uint8Array()), 'videOuCorrompu'));

  it('PDF corrompu (signature seule) → vide ou corrompu', () =>
    attendreErreur(() => chargerDonnees(encodeur.encode('%PDF-1.4\n%%EOF\n')), 'videOuCorrompu'));

  it('PDF tronqué → vide ou corrompu', async () => {
    const complet = await pdfAvecTextes([{ texte: 'Bonjour', x: 50, y: 50 }]);
    await attendreErreur(() => chargerDonnees(complet.subarray(0, 40)), 'videOuCorrompu');
  });

  it('PDF sans texte (scanné) → pdfScanne', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([842, 595]).drawRectangle({ x: 50, y: 50, width: 300, height: 200 });
    await attendreErreur(async () => chargerDonnees(await doc.save()), 'pdfScanne');
  });

  it('PDF protégé par mot de passe → protege', async () => {
    // pdf-lib ne sait pas chiffrer : on simule le refus de pdf.js (PasswordException).
    const chargeurProtege: ChargeurPdfjs = async () =>
      ({
        getDocument: () => {
          const erreur = new Error('No password given');
          erreur.name = 'PasswordException';
          return { promise: Promise.reject(erreur), destroy: async () => undefined };
        },
        OPS: { save: 0, restore: 0, transform: 0, constructPath: 0 },
      }) satisfies ModulePdfjs;
    await attendreErreur(
      () => chargerPdf(encodeur.encode('%PDF-1.7 chiffré'), { chargeur: chargeurProtege }),
      'protege',
    );
  });

  it('ne détache pas le tampon de l’appelant', async () => {
    const donnees = await pdfAvecTextes([{ texte: 'Bonjour', x: 50, y: 50 }]);
    const taille = donnees.length;
    await chargerDonnees(donnees);
    expect(donnees.length).toBe(taille);
  });
});

describe('lireEcarts — refus des PDF qui ne sont pas un état d’écarts', () => {
  it('liste de comptage DBS (modèle de sortie) → pasEtatEcarts', async () => {
    const pages = await chargerFixture('modele.pdf');
    await attendreErreur(() => lireEcarts(pages), 'pasEtatEcarts');
  });

  it('PDF texte quelconque → pasEtatEcarts', async () => {
    const pages = await chargerDonnees(
      await pdfAvecTextes([{ texte: 'Facture n° 42', x: 50, y: 50, taille: 22 }]),
    );
    await attendreErreur(() => lireEcarts(pages), 'pasEtatEcarts');
  });

  it('uniquement des pages « Réajustement valeur stock » → pasEtatEcarts', async () => {
    const pages = await chargerDonnees(
      await pdfAvecTextes([
        { texte: 'Réajustement valeur stock - Edition définitive', x: 180, y: 50, taille: 22 },
      ]),
    );
    await attendreErreur(() => lireEcarts(pages), 'pasEtatEcarts');
  });

  it('titre « Ecarts d’inventaire » sans date ni édition → pasEtatEcarts', async () => {
    const pages = await chargerDonnees(
      await pdfAvecTextes([{ texte: "Ecarts d'inventaire", x: 120, y: 50, taille: 22 }]),
    );
    await attendreErreur(() => lireEcarts(pages), 'pasEtatEcarts');
  });

  it('aucune page → pdfScanne (aucun texte)', () =>
    attendreErreur(() => lireEcarts([]), 'pdfScanne'));
});

describe('lireEcarts — état minimal sans tableau', () => {
  it('en-tête valide, aucun article : lecture vide, Valeur des écarts lue', async () => {
    const pages = await chargerDonnees(
      await pdfAvecTextes([
        { texte: "Ecarts d'inventaire", x: 120, y: 50, taille: 22 },
        { texte: 'Edition définitive', x: 520, y: 50, taille: 22 },
        { texte: 'Inventaire du 14/09/2026 à 07:38', x: 360, y: 64, taille: 8 },
        { texte: 'Valeur des écarts', x: 628, y: 104, taille: 8 },
        { texte: '0,00', x: 790, y: 104, taille: 8 },
        { texte: 'SOCIETE - 11 - SITE - UTILISATEUR', x: 31, y: 562, taille: 8 },
        { texte: 'Dealer Business DBS 17 17.01n', x: 695, y: 562, taille: 8 },
      ]),
    );
    const resultat = lireEcarts(pages);
    expect(resultat.lignes).toEqual([]);
    expect(resultat.anomalies).toEqual([]);
    expect(resultat.valeurEcartsCentimes).toBe(0);
    expect(resultat.entete).toEqual({
      dateInventaire: 'Inventaire du 14/09/2026 à 07:38',
      edition: 'definitive',
      piedGauche: 'SOCIETE - 11 - SITE - UTILISATEUR',
      piedDroit: 'Dealer Business DBS 17 17.01n',
    });
  });
});

describe('rédaction des messages (infinitif, sans « vous »)', () => {
  /** Verbe conjugué à la 2e personne du pluriel (« Vérifiez », « Exportez-le »), ou « vous / votre / vos ». */
  const DEUXIEME_PERSONNE = /\p{L}{2,}ez\b|\b(?:vous|votre|vos)\b/iu;
  const textes = [...Object.values(MESSAGES), ...Object.values(RENVOIS)];

  it.each(textes)('« %s »', (texte) => {
    expect(texte).not.toMatch(DEUXIEME_PERSONNE);
  });

  it('chaque renvoi cite le libellé exact de chaque onglet visé (et seulement ceux-là)', () => {
    for (const document of ['etatEcarts', 'listeComptage', 'exportsStock'] as const) {
      const cibles = outilsPour(document);
      expect(cibles.length).toBeGreaterThan(0);
      for (const outil of ORDRE_OUTILS) {
        const cite = RENVOIS[document].includes(`« ${OUTILS[outil].libelle} »`);
        expect(cite, `${document} → ${outil}`).toBe(cibles.includes(outil));
      }
    }
  });

  it('un état d’écarts renvoie vers les onglets 1 et 3, une liste de comptage vers le 2', () => {
    expect(outilsPour('etatEcarts')).toEqual(['ecarts', 'ecartsN2']);
    expect(outilsPour('listeComptage')).toEqual(['triListe']);
    expect(outilsPour('exportsStock')).toEqual(['controleStock']);
  });

  it('libellés des onglets', () => {
    expect(OUTILS.ecarts.libelle).toBe('Liste des écarts → Liste de comptage N°2');
    expect(OUTILS.triListe.libelle).toBe('Trier la liste des pièces non comptées');
    expect(OUTILS.triListe.href).toBe('/tri-liste');
    expect(OUTILS.ecartsN2.libelle).toBe('Liste des écarts N°2 → Liste de comptage N°3');
    expect(OUTILS.ecartsN2.href).toBe('/ecarts-n2');
    expect(OUTILS.controleStock.libelle).toBe('Contrôle du stock après inventaire');
    expect(OUTILS.controleStock.href).toBe('/controle-stock');
    expect(ORDRE_OUTILS).toEqual(['ecarts', 'triListe', 'ecartsN2', 'controleStock']);
  });

  it('libellés courts de la barre (sous 1536 px) : extraits du titre complet (WCAG 2.5.3)', () => {
    expect(ORDRE_OUTILS.map(libelleBarre)).toEqual([
      'Écarts → Liste de comptage N°2',
      'Trier la liste des pièces non comptées',
      'Écarts N°2 → Liste de comptage N°3',
      'Contrôle du stock',
    ]);
    for (const outil of ORDRE_OUTILS) {
      expect(OUTILS[outil].libelle.toLowerCase()).toContain(libelleBarre(outil).toLowerCase());
    }
  });

  it('parcours en 4 étapes : numéro = position dans ORDRE_OUTILS, intitulé « Étape N »', () => {
    expect(ORDRE_OUTILS.map(numeroEtape)).toEqual([1, 2, 3, 4]);
    expect(ORDRE_OUTILS.map(intituleEtape)).toEqual(['Étape 1', 'Étape 2', 'Étape 3', 'Étape 4']);
    expect(ORDRE_OUTILS.map((outil) => OUTILS[outil].rubrique)).toEqual([
      'Écarts d’inventaire',
      'Tri par casier',
      'Écarts N°2',
      'Contrôle du stock',
    ]);
  });
});
