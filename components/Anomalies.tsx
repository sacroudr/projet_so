'use client';

import type { Anomalie } from '@/lib/domain/types';

export interface AnomaliesProps {
  anomalies: readonly Anomalie[];
  /** Légende du tableau (lue par les lecteurs d'écran). */
  legende: string;
}

/** Tableau des lignes en cause : page, texte brut, raison (RG-15, §6). */
export function Anomalies({ anomalies, legende }: AnomaliesProps) {
  return (
    <div className="max-h-[50vh] overflow-auto rounded-md border border-slate-300 bg-white">
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">{legende}</caption>
        <thead className="sticky top-0 bg-slate-100 text-slate-700">
          <tr>
            <th scope="col" className="w-20 border-b border-slate-300 px-3 py-2 font-semibold">
              Page
            </th>
            <th scope="col" className="border-b border-slate-300 px-3 py-2 font-semibold">
              Texte de la ligne
            </th>
            <th scope="col" className="w-2/5 border-b border-slate-300 px-3 py-2 font-semibold">
              Raison
            </th>
          </tr>
        </thead>
        <tbody>
          {anomalies.map((anomalie, index) => (
            <tr key={index} className="align-top odd:bg-white even:bg-slate-50">
              <td className="border-b border-slate-200 px-3 py-2 tabular-nums">
                {anomalie.page > 0 ? anomalie.page : '–'}
              </td>
              <td className="border-b border-slate-200 px-3 py-2 font-mono text-xs break-all whitespace-pre-wrap text-slate-800">
                {anomalie.texteBrut === '' ? (
                  <span className="text-slate-500">(aucun texte)</span>
                ) : (
                  anomalie.texteBrut
                )}
              </td>
              <td className="border-b border-slate-200 px-3 py-2 text-slate-800">
                {anomalie.raison}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
