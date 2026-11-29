'use client';

import type { Anomalie } from '@/lib/domain/types';

export interface AnomaliesProps {
  anomalies: readonly Anomalie[];
  /** Légende du tableau (lue par les lecteurs d'écran). */
  legende: string;
}

const ENTETE =
  'entete-tableau border-b border-border-strong px-4 py-2.5 text-xs font-semibold tracking-[0.02em] whitespace-nowrap';
const CELLULE = 'border-b border-border px-4 py-2.5';

/** Tableau des lignes en cause : page, texte brut, raison (RG-15, §6). */
export function Anomalies({ anomalies, legende }: AnomaliesProps) {
  return (
    <div className="verre max-h-[50vh] overflow-auto">
      <table className="w-full border-separate border-spacing-0 text-left text-sm">
        <caption className="sr-only">{legende}</caption>
        <thead className="sticky top-0 z-10 text-fg-muted">
          <tr>
            <th scope="col" className={`${ENTETE} w-20 text-right`}>
              Page
            </th>
            <th scope="col" className={ENTETE}>
              Texte de la ligne
            </th>
            <th scope="col" className={`${ENTETE} w-2/5`}>
              Raison
            </th>
          </tr>
        </thead>
        <tbody>
          {anomalies.map((anomalie, index) => (
            <tr key={index} className="align-top transition-colors hover:bg-surface">
              <td className={`${CELLULE} text-right text-fg-muted tabular-nums`}>
                {anomalie.page > 0 ? anomalie.page : '–'}
              </td>
              <td className={`${CELLULE} font-mono text-xs break-all whitespace-pre-wrap text-fg`}>
                {anomalie.texteBrut === '' ? (
                  <span className="text-fg-subtle">(aucun texte)</span>
                ) : (
                  anomalie.texteBrut
                )}
              </td>
              <td className={`${CELLULE} text-fg`}>{anomalie.raison}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
