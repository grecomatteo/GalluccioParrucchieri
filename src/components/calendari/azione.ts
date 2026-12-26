// Un'operazione alla volta sui calendari: il secondo tocco non parte (un doppio tocco farebbe
// nascere due calendari) e l'errore resta scritto finché non si riprova.
import { useRef, useState } from 'react';

import { erroreCalendario, type AzioneCalendario, type ErroreCalendario } from '@/lib/gestionale';

export function useAzioneCalendario(onOccupato: (occupato: boolean) => void) {
  const inCorso = useRef(false);
  const [quale, setQuale] = useState<AzioneCalendario | null>(null);
  const [errore, setErrore] = useState<ErroreCalendario | null>(null);
  const fai = async <R>(
    nome: AzioneCalendario,
    operazione: () => Promise<R>,
    riuscita: (r: R) => void,
  ) => {
    if (inCorso.current) return;
    inCorso.current = true;
    setErrore(null);
    setQuale(nome);
    onOccupato(true);
    try {
      riuscita(await operazione());
    } catch (e) {
      setErrore(erroreCalendario(e, nome));
    } finally {
      inCorso.current = false;
      setQuale(null);
      onOccupato(false);
    }
  };
  return { fai, quale, errore, pulisci: () => setErrore(null) };
}
