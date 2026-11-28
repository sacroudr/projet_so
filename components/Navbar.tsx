'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { OUTILS, ORDRE_OUTILS } from '@/lib/app/outils';

/** Une barre oblique finale éventuelle ne change pas la page (« /tri-liste/ » = « /tri-liste »). */
function normaliserChemin(chemin: string): string {
  return chemin.length > 1 ? chemin.replace(/\/+$/, '') : chemin;
}

/**
 * Barre de navigation entre les deux outils, en haut de toutes les pages. Liens natifs
 * (accessibles au clavier) ; le lien de la page courante porte aria-current="page".
 */
export function Navbar() {
  const chemin = normaliserChemin(usePathname() ?? '/');
  return (
    <nav aria-label="Outils" className="border-b border-slate-200 bg-white">
      {/* Retrait négatif : le texte du premier onglet s'aligne sur le titre de la page. */}
      <div className="conteneur">
        <ul className="-mx-3 flex gap-1">
          {ORDRE_OUTILS.map((outil) => {
            const { href, libelle } = OUTILS[outil];
            const actif = chemin === href;
            return (
              <li key={outil}>
                <Link
                  href={href}
                  aria-current={actif ? 'page' : undefined}
                  className={[
                    '-mb-px inline-flex items-center border-b-2 px-3 py-3 text-sm font-medium transition-colors',
                    actif
                      ? 'border-blue-700 text-blue-800'
                      : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900',
                  ].join(' ')}
                >
                  {libelle}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
