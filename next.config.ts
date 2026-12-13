import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

/**
 * En-têtes de sécurité (architecture.md §8).
 *
 * CSP de référence : default-src 'self'; script-src 'self'; worker-src 'self';
 * connect-src 'self'; object-src 'none'; frame-ancestors 'none'.
 *
 * Assouplissements nécessaires à Next.js, documentés :
 * - script-src 'unsafe-inline' (production) — DÉCISION securi-bot L4 (28/11/2026), conservé.
 *   La page est pré-rendue statiquement et contient des scripts en ligne d'hydratation
 *   (self.__next_f.push). Options écartées :
 *   · nonce par middleware : impose un rendu dynamique à chaque requête (fonction Vercel, fin du
 *     cache CDN statique), contraire à la décision « aucune exécution serveur » (§1), pour un
 *     gain nul ici : il n'existe aucune entrée serveur à injecter dans le HTML ;
 *   · hachages SHA-256 : Next 15 ne sait pas les produire pour ses scripts en ligne ; il faudrait
 *     post-traiter le HTML généré (.next/server/app/*.html) après le build, mécanisme interne non
 *     documenté, fragile à chaque montée de version de Next et dont l'échec serait silencieux.
 *   Risque résiduel jugé faible : HTML 100 % statique, aucun contenu tiers, aucune donnée serveur ;
 *   les textes du PDF ne sont rendus que comme nœuds texte React (échappés). Contre-mesures :
 *   pas de 'unsafe-eval' en production, connect-src/default-src 'self' (exfiltration par fetch
 *   bloquée), object-src 'none', base-uri/form-action 'self', et règles ESLint qui interdisent
 *   tout puits HTML (dangerouslySetInnerHTML, innerHTML, outerHTML, insertAdjacentHTML,
 *   document.write, eval, new Function) — voir eslint.config.mjs.
 * - style-src 'unsafe-inline' : Next.js (et React pour l'attribut style) injecte des styles
 *   en ligne ; risque limité : aucune donnée utilisateur n'est rendue en CSS.
 * - script-src 'unsafe-eval' (développement uniquement) : requis par React Refresh / HMR.
 * - connect-src ws: (développement uniquement) : WebSocket du rechargement à chaud.
 * - img-src data: blob: : aperçus éventuels générés côté client.
 * - frame-src 'self' blob: : visionneuse PDF du navigateur pour le PDF généré (URL blob:) : cadre
 *   d'impression caché (Chromium) ou onglet « Imprimer » (Firefox, Safari), lib/app/impression.ts ;
 *   object-src reste 'none'. Inchangé par le correctif du nom de fichier à l'impression (29/11).
 * - worker-src 'self' : le worker pdf.js est servi par le site (/pdf.worker.min.mjs) ; blob:
 *   retiré lors de l'audit L4 (inutile, pdf.js n'instancie pas de worker blob).
 * HSTS : production uniquement (Vercel le pose aussi ; explicite ici pour un domaine personnalisé).
 * Permissions-Policy : « interest-cohort » (FLoC, abandonné) retiré, Chrome le signalait en console.
 */
export function construireCsp(estDev: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${estDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "worker-src 'self'",
    `connect-src 'self'${estDev ? ' ws:' : ''}`,
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function construireEnTetes(estDev: boolean): Array<{ key: string; value: string }> {
  return [
    { key: 'Content-Security-Policy', value: construireCsp(estDev) },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'no-referrer' },
    { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
    { key: 'X-Frame-Options', value: 'DENY' },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
    },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
    ...(estDev
      ? []
      : [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]),
  ];
}

const estDev = process.env.NODE_ENV !== 'production';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  async headers() {
    return [{ source: '/:path*', headers: construireEnTetes(estDev) }];
  },
  // Étape 1 = tri de la liste, servie à l'accueil depuis le 13/12/2026 (demande de Sonia) :
  // les anciens favoris « /tri-liste » y mènent.
  async redirects() {
    return [{ source: '/tri-liste', destination: '/', permanent: false }];
  },
};

/**
 * Le serveur de développement (`next dev`) écrit dans `.next-dev`, le build (`next build`,
 * tests e2e, Vercel) dans `.next` : lancer un build pendant que `next dev` tourne ne casse
 * plus le serveur de développement (« Cannot find module './897.js' »).
 */
export default function configuration(phase: string): NextConfig {
  return { ...nextConfig, distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next' };
}
