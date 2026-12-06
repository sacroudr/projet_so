'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  affecter,
  ajouterFichiers,
  DEPOT_VIDE,
  estPret,
  inverser,
  lancerControle,
  lireFichierExport,
  retirerFichier,
  verifierCoherence,
  type ControleStockTermine,
  type DepotStock,
  type FichierReconnu,
  type FichierRefuse,
} from '@/lib/app/traiterControleStock';
import type { Valorisation } from '@/lib/domain/stock';
import { formaterMontantSigne, formaterQuantiteSignee } from '@/lib/domain/formatControle';
import { DepotControleStock } from './DepotControleStock';
import { ResultatControleStock } from './ResultatControleStock';

/**
 * Étape 4 (demande 4) : dépôt des exports Excel DBS (en une fois ou un par un), reconnaissance
 * de chaque fichier, puis contrôle « stock initial + écarts = stock final » et anomalies.
 * Tout est lu et calculé dans le navigateur ; rien n'est envoyé.
 */
export function ParcoursControleStock() {
  const [depot, setDepot] = useState<DepotStock>(DEPOT_VIDE);
  const [refus, setRefus] = useState<FichierRefuse[]>([]);
  const [lecture, setLecture] = useState<string[] | null>(null);
  const [controle, setControle] = useState<ControleStockTermine | null>(null);
  const [annonce, setAnnonce] = useState('');
  const [erreurControle, setErreurControle] = useState<string | null>(null);
  const refTitreResultat = useRef<HTMLHeadingElement>(null);
  const refBoutonChoisir = useRef<HTMLButtonElement>(null);
  const focusDepot = useRef(false);
  // Dépôt à jour pour les lectures asynchrones (deux dépôts successifs rapides).
  const refDepot = useRef(depot);
  refDepot.current = depot;

  const affectation = useMemo(() => affecter(depot), [depot]);
  const problemes = useMemo(() => verifierCoherence(affectation.emplacements), [affectation]);
  const pret = estPret(affectation.emplacements, problemes);

  const deposer = useCallback(async (fichiers: File[]) => {
    if (fichiers.length === 0) return;
    setLecture(fichiers.map((f) => f.name));
    setAnnonce(
      `Lecture de ${fichiers.length > 1 ? `${fichiers.length} fichiers` : fichiers[0]?.name}…`,
    );
    const lus = await Promise.all(fichiers.map((f) => lireFichierExport(f)));
    const reconnus: FichierReconnu[] = [];
    const refuses: FichierRefuse[] = [];
    for (const lu of lus) {
      if (lu.statut === 'reconnu') reconnus.push(lu.fichier);
      else refuses.push(lu.refus);
    }
    const ajout = ajouterFichiers(refDepot.current, reconnus);
    setDepot(ajout.depot);
    const tousRefus = [...refuses, ...ajout.refus];
    setRefus(tousRefus);
    setLecture(null);
    const nbAjoutes = reconnus.length - ajout.refus.length;
    setAnnonce(
      [
        nbAjoutes > 0
          ? `${nbAjoutes} fichier${nbAjoutes > 1 ? 's' : ''} reconnu${nbAjoutes > 1 ? 's' : ''}.`
          : '',
        tousRefus.length > 0
          ? `${tousRefus.length} fichier${tousRefus.length > 1 ? 's' : ''} refusé${tousRefus.length > 1 ? 's' : ''}.`
          : '',
      ]
        .filter((t) => t !== '')
        .join(' '),
    );
  }, []);

  const lancer = useCallback(() => {
    setErreurControle(null);
    try {
      const termine = lancerControle(affectation.emplacements, problemes);
      setControle(termine);
      const { equation } = termine.resultat;
      setAnnonce(
        termine.resultat.conforme
          ? 'Contrôle terminé : conforme.'
          : `Contrôle terminé : non conforme, différence de ${formaterQuantiteSignee(equation.difference.qte)} en quantité et ${formaterMontantSigne(equation.difference.valeur)} en valeur, ${termine.resultat.anomalies.length} anomalies.`,
      );
    } catch (cause) {
      console.error(cause);
      setErreurControle(
        'Le contrôle n’a pas pu être réalisé. Vérifier les fichiers, puis réessayer.',
      );
    }
  }, [affectation, problemes]);

  const modifier = useCallback(() => {
    focusDepot.current = true;
    setControle(null);
    setAnnonce('');
  }, []);

  const nouveauControle = useCallback(() => {
    focusDepot.current = true;
    setControle(null);
    setDepot(DEPOT_VIDE);
    setRefus([]);
    setAnnonce('');
  }, []);

  useEffect(() => {
    if (controle !== null) refTitreResultat.current?.focus();
    else if (focusDepot.current) {
      focusDepot.current = false;
      refBoutonChoisir.current?.focus();
    }
  }, [controle]);

  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        {annonce}
      </p>
      {controle === null ? (
        <DepotControleStock
          refBoutonChoisir={refBoutonChoisir}
          affectation={affectation}
          problemes={problemes}
          refus={refus}
          lecture={lecture}
          pret={pret}
          erreurControle={erreurControle}
          onDeposer={(f) => void deposer(f)}
          onRetirer={(id) => {
            setDepot((d) => retirerFichier(d, id));
            setRefus([]);
          }}
          onInverser={(v: Valorisation) => setDepot((d) => inverser(d, v))}
          onFermerRefus={() => setRefus([])}
          onToutRetirer={() => {
            setDepot(DEPOT_VIDE);
            setRefus([]);
          }}
          onLancer={lancer}
        />
      ) : (
        <ResultatControleStock
          controle={controle}
          refTitre={refTitreResultat}
          onModifier={modifier}
          onNouveau={nouveauControle}
        />
      )}
    </>
  );
}
