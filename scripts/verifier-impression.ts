/**
 * Vérification FENÊTRÉE du bouton « Imprimer » dans un vrai Chromium (celui de Playwright), là où
 * les tests e2e headless ne peuvent pas aller : la boîte d'impression ne s'ouvre pas en headless,
 * et print() sur un cadre PDF y fait planter la page sous Playwright.
 *
 * Chromium est lancé en `--kiosk-printing` : l'impression part sans boîte de dialogue vers la
 * destination par défaut d'un profil neuf, « Enregistrer au format PDF », dans un dossier
 * temporaire, sous le nom que Chromium aurait proposé. Le script vérifie ce nom pour les deux
 * outils. Pilotage par le protocole DevTools seul (pas de Playwright : voir plus haut).
 *
 * Usage (une fenêtre Chromium s'ouvre quelques secondes par outil) :
 *   npm run build && npm run start -- --port 3107   # dans un autre terminal
 *   npx tsx scripts/verifier-impression.ts [http://localhost:3107]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://localhost:3107';
const PORT_DEVTOOLS = 9336;
const DOSSIER_FIXTURES = fileURLToPath(new URL('../tests/fixtures/', import.meta.url));
/** Génération du PDF + chargement dans le cadre + impression : large marge. */
const ATTENTE_IMPRESSION_MS = 10_000;

const CAS = [
  { chemin: '/', fixture: 'exemple3.pdf', attendu: 'liste_de_comptage_CAMPING_CAR_DE_L_ODON.pdf' },
  {
    chemin: '/tri-liste',
    fixture: 'liste_melangee_2p.pdf',
    attendu: 'liste_de_comptage_triee_CAMPING_CAR_DE_L_ODON.pdf',
  },
] as const;

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Cible {
  type: string;
  url: string;
  webSocketDebuggerUrl: string;
}

async function connecter(url: string) {
  const ws = new WebSocket(url);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0;
  const appel = (method: string, params: object = {}) =>
    new Promise<{ result?: Record<string, unknown> }>((resoudre) => {
      const numero = ++id;
      const surMessage = (e: MessageEvent) => {
        const message = JSON.parse(String(e.data)) as {
          id?: number;
          result?: Record<string, unknown>;
        };
        if (message.id !== numero) return;
        ws.removeEventListener('message', surMessage);
        resoudre(message);
      };
      ws.addEventListener('message', surMessage);
      ws.send(JSON.stringify({ id: numero, method, params }));
    });
  return { appel, fermer: () => ws.close() };
}

async function verifier(cas: (typeof CAS)[number]): Promise<boolean> {
  const profil = mkdtempSync(join(tmpdir(), 'impression-profil-'));
  const sortie = mkdtempSync(join(tmpdir(), 'impression-sortie-'));
  mkdirSync(join(profil, 'Default'));
  writeFileSync(
    join(profil, 'Default', 'Preferences'),
    JSON.stringify({
      savefile: { default_directory: sortie },
      download: { default_directory: sortie },
    }),
  );
  const navigateur = spawn(
    chromium.executablePath(),
    [
      '--kiosk-printing',
      `--remote-debugging-port=${PORT_DEVTOOLS}`,
      `--user-data-dir=${profil}`,
      '--no-first-run',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  try {
    await attendre(2_000);
    const cibles = (await (
      await fetch(`http://localhost:${PORT_DEVTOOLS}/json/list`)
    ).json()) as Cible[];
    const onglet = cibles.find((c) => c.type === 'page');
    if (onglet === undefined) throw new Error('Onglet Chromium introuvable.');
    const { appel, fermer } = await connecter(onglet.webSocketDebuggerUrl);
    const evaluer = async (expression: string) =>
      (
        (await appel('Runtime.evaluate', { expression, returnByValue: true })).result?.result as {
          value?: unknown;
        }
      )?.value;

    await appel('Page.navigate', { url: BASE + cas.chemin });
    await attendre(2_500);
    const { root } = (await appel('DOM.getDocument')).result as { root: { nodeId: number } };
    const { nodeId } = (
      await appel('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file]' })
    ).result as { nodeId: number };
    await appel('DOM.setFileInputFiles', { nodeId, files: [join(DOSSIER_FIXTURES, cas.fixture)] });
    await attendre(4_000);
    // Vrai clic souris (pas de clic synthétique) sur « Imprimer ».
    const centre = (await evaluer(`(() => {
      const bouton = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Imprimer');
      bouton.scrollIntoView();
      const r = bouton.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`)) as { x: number; y: number };
    for (const type of ['mousePressed', 'mouseReleased'])
      await appel('Input.dispatchMouseEvent', { type, ...centre, button: 'left', clickCount: 1 });
    await attendre(ATTENTE_IMPRESSION_MS);
    fermer();

    const fichiers = readdirSync(sortie);
    const ok = fichiers.length === 1 && fichiers[0] === cas.attendu;
    console.log(
      `${ok ? 'OK  ' : 'ÉCHEC'} ${cas.chemin} : enregistré sous ${JSON.stringify(fichiers)}, attendu « ${cas.attendu} »`,
    );
    return ok;
  } finally {
    navigateur.kill();
    await attendre(500);
    rmSync(profil, { recursive: true, force: true });
    rmSync(sortie, { recursive: true, force: true });
  }
}

let toutOk = true;
for (const cas of CAS) toutOk = (await verifier(cas)) && toutOk;
process.exit(toutOk ? 0 : 1);
