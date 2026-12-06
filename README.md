# Liste de comptage

> Génère une « LISTE DE COMPTAGE » au gabarit Dealer Business (DBS) à partir d'un état « Ecarts d'inventaire » exporté de DBS (page `/`), trie par casier une « Liste de comptage » DBS, sans la colonne « Qté théo. » (page `/tri-liste`, demande 2), prépare la liste de comptage N°3 à partir de l'état des écarts du 2ᵉ comptage, limitée aux gros écarts (page `/ecarts-n2`, demande 3), ou contrôle le stock après inventaire à partir des exports Excel DBS (page `/controle-stock`, demande 4).

## Overview

L'application lit le PDF « Ecarts d'inventaire », contrôle sa cohérence, trie les articles comme DBS (sans casier en tête, puis par casier et référence) et produit un PDF A4 au gabarit DBS, à télécharger ou à imprimer. Depuis le 03/12/2026, les trois listes sont paginées **une feuille par zone** (zone = 1re lettre du casier, « Sans casier » à part et en premier, « Zone X » imprimé sur chaque feuille, 40 lignes au plus par feuille) : `lib/domain/zone.ts`, `lib/generation/pagination.ts` (`paginerParZone`, source unique du PDF, du récapitulatif et des repères de l'aperçu).

- **Traitement 100 % navigateur** : le PDF est lu et la liste générée dans le navigateur de l'utilisateur. Il n'existe **aucune route API** qui reçoive le fichier.
- **Public** : auditeurs d'inventaire, sur ordinateur uniquement.
- **Quatre étapes**, reliées par une barre de navigation : « Contrôle du stock après inventaire » (`/controle-stock`, demande 4 : stock initial + écarts = stock final, en quantité et en valeur PMP, anomalies classées A à F, classeur Excel `controle_stock_<SITE>_<AAAA-MM-JJ>.xlsx` ; exports .xlsx lus par fflate + lecteur XML maison, voir `../docs/architecture.md` §14) et « Liste des écarts → Liste de comptage N°2 » (`/`), « Trier la liste des pièces non comptées » (`/tri-liste`) et « Liste des écarts N°2 → Liste de comptage N°3 » (`/ecarts-n2` : articles dont |Ecart| ≥ 5 ou |Mont. Ecart| ≥ 100 € (150 € jusqu'au 03/12/2026), seuils dans `lib/domain/filtreN3.ts`). Les textes de l'interface sont rédigés à l'infinitif (« Glisser-déposer ici… »), sans « vous ».
- **Périmètre fonctionnel** : `../docs/requirements.md` (demande 1), `../docs/demande2-requirements.md` (demande 2), `../docs/demande3-requirements.md` (demande 3), `../docs/demande4-requirements.md` (demande 4) · **Choix techniques** : `../docs/architecture.md` · **Guide utilisateur** : `../docs/guide-utilisateur.md` (PDF imprimable : `../docs/guide-utilisateur.pdf`).

## Tech Stack

| Rôle | Choix |
| --- | --- |
| Framework | Next.js 15 (App Router), React 19, TypeScript 5.9 |
| Style | Tailwind CSS 4, design system sombre Gueudet (`../docs/design-system.md`), police Inter auto-hébergée (`next/font`) |
| Lecture PDF | pdf.js (`pdfjs-dist`), chargé côté client, worker servi par le site |
| Génération PDF | pdf-lib 1.17 + `@pdf-lib/fontkit` (police Arimo, incluse dans `public/fonts/`) |
| Excel (demande 4) | fflate 0.8.3 (zip) + lecture/écriture XML maison, sans bibliothèque tableur |
| Tests | Vitest (unitaires et fichiers d'or), Playwright (bout en bout) |
| Qualité | ESLint (config Next.js), Prettier |
| Hébergement | Vercel |

## Prerequisites

- **Node.js ≥ 22.13** (champ `engines` de `package.json`).
- npm (livré avec Node.js).
- Pour les tests de bout en bout : un navigateur Chromium installé par Playwright (voir ci-dessous).

## Installation

```bash
npm ci                              # installe les dépendances et copie le worker pdf.js dans public/
npx playwright install chromium     # une seule fois, uniquement pour les tests de bout en bout
npm run dev                         # http://localhost:3000
```

`npm ci` exécute `scripts/copier-worker.mjs` (hook `postinstall`) : le fichier `public/pdf.worker.min.mjs` est copié depuis `pdfjs-dist`. Il est ignoré par git et recopié avant chaque `dev` et `build`.

## Configuration

Aucune variable d'environnement n'est requise : le traitement se fait dans le navigateur.

| Variable | Obligatoire | Rôle |
| --- | --- | --- |
| `PORT` | non (défaut `3107` pour Playwright) | port du serveur lancé par `npm run test:e2e`. Voir `.env.example`. |
| `E2E_REUTILISER_SERVEUR=1` | non | réutilise un serveur déjà lancé pour les tests de bout en bout. |
| `CI` | non | active les réessais et le reporter GitHub de Playwright. |

## Usage

1. Lancez `npm run dev` puis ouvrez `http://localhost:3000`.
2. Déposez le PDF « Ecarts d'inventaire » (un seul fichier, 10 Mo maximum, 200 pages maximum).
3. Vérifiez le récapitulatif et l'aperçu, puis téléchargez ou imprimez la liste (A4, taille réelle).

### Capacité (mesurée le 29/11/2026, sorties recomptées le 03/12/2026 avec une feuille par zone)

Un document de **100 pages** passe sans difficulté dans les deux outils (tests `tests/unit/robustesse-performance.test.ts` et `tests/e2e/capacite.spec.ts`, seuil 15 s) :

| Entrée (100 pages) | Taille | Node : lecture + contrôles + génération | Chromium : dépôt → récapitulatif → téléchargement | Sortie |
| --- | --- | --- | --- | --- |
| État « Ecarts d'inventaire », 3 700 articles | 1,10 Mo | ≈ 2,3 s | ≈ 1,5 s + 1,8 s | 102 pages (93 avant les zones), 3 700 articles |
| Liste de comptage non triée, 4 000 lignes | 1,13 Mo | ≈ 2,3 s | ≈ 1,5 s + 1,9 s | 105 pages (100 avant les zones), 4 000 articles |

Limites : 10 Mo, 200 pages, 250 000 morceaux de texte (≈ 280 pages d'un état DBS réel), 60 s de lecture. L'aperçu affiche toutes les lignes (rendu ≈ 0,1 s pour 4 000 lignes, défilement à 60 images/s) : pas de virtualisation nécessaire.

Les messages affichés à l'utilisateur sont centralisés dans `lib/messages.ts`. Les constats de la liste non générée (contrôles de cohérence) sont formulés dans `lib/validation/controles.ts` et `lib/extraction/lireEcarts.ts`.

## Scripts

| Script | Rôle |
| --- | --- |
| `npm run dev` | serveur de développement (copie le worker avant) |
| `npm run build` | build de production (copie le worker avant) |
| `npm start` | serveur de production (après `npm run build`) |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` (TypeScript strict) |
| `npm test` | tests unitaires Vitest (`tests/unit`) |
| `npm run test:e2e` | tests Playwright (`tests/e2e`) : lance son propre `npm run start` sur le port 3107 ; **build requis**. Écrit les captures dans `../sorties/apercus/ui-*.png`. |
| `npm run format` | Prettier |
| `npx tsx scripts/generer-attendus.ts` | régénère les fichiers d'or `tests/attendus/*.json` (à revérifier à la main) |
| `npx tsx scripts/generer-exemples.ts` | génère les listes des exemples dans `../sorties/` sous leur nom réel (`liste_de_comptage_<SITE>.pdf`, anciens PDF du script supprimés ; date fixe 26/11/2026 14:30) |
| `npx tsx scripts/generer-exemples-tri.ts` | demande 2 : fabrique les listes mélangées à partir de `modele.pdf` (fixtures `tests/fixtures/liste_melangee*.pdf`) et les listes triées dans `../sorties/demande2/` (date fixe 28/11/2026 14:30) |
| `npx tsx scripts/generer-exemples-n3.ts` | demande 3 : listes N°3 des exemples dans `../sorties/demande3/` (`liste_de_comptage_N3_<SITE>.pdf`, date fixe 30/11/2026 14:30) et aperçus PNG page 1 / dernière page dans `../sorties/demande3/apercus/` |
| `npx tsx scripts/generer-attendus-n3.ts` | demande 3 : régénère le fichier d'or `tests/attendus/n3.json` (à revérifier contre `demande3-requirements.md` §3) |
| `npx tsx scripts/generer-exemple-controle-stock.ts` | demande 4 : classeur `controle_stock_CAEN_VERSON_2026-09-14.xlsx` des exports réels (`tests/fixtures/stock/`) dans `../sorties/demande4/` (date fixe 06/12/2026 14:30) |
| `npx tsx scripts/rendre-apercus.ts` | rend des pages PDF en PNG : `<dossier> <pdf>:<page\|last>[:nom] …` |

## Structure

```
app/                  layout (barre de navigation, Inter, lang="fr", noindex), page « / », page « /tri-liste »,
                      page « /ecarts-n2 »,
                      icon.png (favicon Gueudet), globals.css (tokens du design system + utilitaires)
components/           Navbar, CadrePage, Parcours (générique) + ParcoursEcarts / ParcoursTri / ParcoursEcartsN3, Dropzone, Apercu,
                      Anomalies, Actions, Icone (famille d'icônes SVG unique)
lib/                  logique pure, testable sans navigateur
  app/                traiterFichier.ts (parcours commun + demande 1), traiterListe.ts (demande 2),
                      traiterEcartsN3.ts (demande 3),
                      outils.ts (liste des outils : libellé, chemin, icône, rubrique, description, entrée)
  domain/             types.ts, mapping.ts, tri.ts, site.ts, filtreN3.ts (seuils et filtre de la demande 3),
                      zone.ts (zone d'un casier : cleZone, libelleZone)
  extraction/         lecture pdf.js : chargerPdf, pages, colonnes (profils), lignes, nombres, lireEcarts, lireListeComptage
  validation/         controles.ts, controlesListe.ts : contrôles de cohérence
  generation/         gabarit.ts (coordonnées et jeux de colonnes DBS), dessinerPage.ts, documentDbs.ts,
                      pagination.ts (paginerParZone : une zone par feuille, sans pdf-lib),
                      genererListeComptage.ts, genererListeTriee.ts, genererListeComptageN3.ts
  messages.ts         textes d'erreur affichés (français)
  erreurs.ts          classes d'erreur (ErreurLecture, FormatInvalideError)
public/               brand/ (logo et emblème Gueudet), fonts/ (Arimo pour les PDF, licence OFL), robots.txt,
                      pdf.worker.min.mjs (généré)
scripts/              copier-worker.mjs, mesurer-gabarit.ts, generer-attendus.ts, generer-attendus-n3.ts,
                      generer-exemples.ts, generer-exemples-tri.ts, generer-exemples-n3.ts, rendre-apercus.ts,
                      mesures-modele.json
tests/
  fixtures/           exemple1-3.pdf (états d'écarts), modele.pdf (liste de comptage DBS),
                      liste_melangee.pdf / liste_melangee_2p.pdf (listes mélangées fabriquées)
  attendus/           fichiers d'or JSON (exemple1-3, liste_reelle, n3)
  unit/               *.test.ts (Vitest)
  e2e/                *.spec.ts (Playwright)
next.config.ts        en-têtes de sécurité (CSP, nosniff, no-referrer, noindex)
.vercelignore         fichiers exclus du déploiement Vercel (voir Déploiement)
```

Conventions :

- montants en **centimes** et quantités en **centièmes**, en entiers (`number`) ;
- tri des chaînes caractère par caractère (ordre DBS), jamais `localeCompare` ;
- versions de dépendances **figées** (`.npmrc` : `save-exact=true`) et `package-lock.json` commité.

## Interface et ajout d'un outil

L'interface suit `../docs/design-system.md` (thème sombre, cartes « verre », vert Gueudet `#007979` et menthe `#68C8B1`). Les couleurs ne sont définies que dans `app/globals.css` (tokens exposés à Tailwind : `bg-surface`, `text-fg-muted`, `text-accent`…) ; n'écrivez jamais de hex dans un composant.

Ajouter un outil :

1. `lib/messages.ts` : ajouter son identifiant au type `Outil` (et, pour un nouveau type de document d'entrée, une valeur `DocumentDbs` et sa phrase dans `RENVOIS`).
2. `lib/app/outils.ts` : ajouter son entrée dans `OUTILS` (`href`, `libelle`, `icone`, `rubrique`, `description`, `entree`) et sa place dans `ORDRE_OUTILS`. Les outils forment un **parcours en étapes** : la position dans `ORDRE_OUTILS` est le numéro d'étape (`numeroEtape`, `intituleEtape`), affiché dans la pastille ronde de la navbar (« stepper »), dans le nom accessible du lien (« Étape N : <libellé> ») et dans la pastille d'en-tête (« Étape N · <rubrique> ») ; aucun numéro n'est écrit en dur. Sous 1536 px, la navbar imprime chaque libellé sur deux lignes (coupé après « → ») : revérifier `tests/e2e/navigation.spec.ts` (mesures de 1024 px à 4K) et mettre à jour les attendus « Étape N ». L'étape de la barre de navigation et la pastille d'en-tête apparaissent automatiquement. Pour une nouvelle icône : ajouter son tracé dans `components/Icone.tsx` et son nom à `NomIconeOutil`.
3. `app/<chemin>/page.tsx` : `<CadrePage outil="…" titre="…" sousTitre="…">` contenant un `Parcours` configuré (voir `components/ParcoursTri.tsx`), avec `export const metadata = { title: … }`.
4. Réutiliser `Dropzone`, `Apercu`, `Actions`, `Anomalies` et les utilitaires `verre`, `bouton-*`, `encadre-*` ; ne pas recréer de style local.
5. Ajouter un spec e2e et, si l'écran est nouveau, une scène dans `tests/e2e/captures-design.spec.ts` ; ajouter le chemin à `tests/e2e/captures-etapes.spec.ts` (captures navbar + accueil de chaque étape dans `../sorties/apercus/etapes/`).

## Architecture

Le flux de bout en bout (dépôt, lecture, contrôles, tri, génération, téléchargement) est décrit par un diagramme Mermaid dans `../docs/architecture.md` (§3).

## Running Tests

```bash
npm test                  # unitaires : mapping, tri, contrôles, extraction, génération, robustesse
npm run build             # requis avant les tests de bout en bout
npm run test:e2e          # parcours, sécurité, robustesse, navigation, tri de liste, à 1280×800 et 2560×1440 ;
                          # captures du design system (1280×800, 1920×1080) dans ../sorties/apercus/design/
npm run typecheck && npm run lint
```

Les tests de bout en bout vérifient notamment qu'aucune requête n'est envoyée vers un tiers pendant le traitement.

## Deployment

Hébergement prévu sur **Vercel** (offre Hobby, outil gratuit et non commercialisé, décision du 26/11/2026 : `../docs/architecture.md` §1).

Prérequis : Node.js ≥ 22.13, connexion à un compte Vercel (`npx vercel login` la première fois).

Depuis le dossier `liste-comptage/` :

```bash
npx vercel          # déploiement de prévisualisation (répondre aux questions pour lier le projet)
npx vercel --prod   # mise en production
```

Points à connaître :

- Le build exécuté par Vercel est `npm run build` (le worker pdf.js est copié par le hook `prebuild`). Next.js est détecté automatiquement.
- **`.vercelignore` exclut `tests/`** : les PDF de test (données réelles de l'entreprise, dans `tests/fixtures/`), `test-results/`, `playwright-report/`, `scripts/mesures-modele.json` et les fichiers `.env*` (sauf `.env.example`) ne sont jamais envoyés. Le site n'en a pas besoin pour être construit. Ne retirez pas cette règle.
- Les en-têtes de sécurité (CSP, `X-Robots-Tag`, HSTS en production) sont posés par `next.config.ts`.
- Le dossier `.vercel/` est ignoré par git.

## Contributing

Lisez `../docs/requirements.md` et `../docs/architecture.md` avant de modifier le comportement. Avant une demande de fusion : `npm run typecheck`, `npm run lint`, `npm test`, puis `npm run test:e2e` si l'interface ou la génération change.

## License

<!-- TODO: verify : projet privé (package.json "private": true). Aucune licence n'est définie à ce jour. -->
Projet privé, non publié. Aucune licence n'est accordée à ce jour.
