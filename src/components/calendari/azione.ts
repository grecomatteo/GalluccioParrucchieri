// Un'operazione alla volta sui calendari: il secondo tocco non parte (un doppio tocco farebbe
// nascere due calendari) e l'errore resta scritto finché non si riprova.
import { useRef, useState } from 'react';

import { testoErroreCalendario } from '@/lib/gestionale';

export function useAzioneCalendario(onOccupato: (occupato: boolean) => void) {
  const inCorso = useRef(false);
  const [quale, setQuale] = useState<string | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const fai = async <R>(
    nome: string,
    operazione: () => Promise<R>,
    riuscita: (r: R) => void,
    { conIndirizzo = false }: { conIndirizzo?: boolean } = {},
  ) => {
    if (inCorso.current) return;
    inCorso.current = true;
    setErrore(null);
    setQuale(nome);
    onOccupato(true);
    try {
      riuscita(await operazione());
    } catch (e) {
      setErrore(testoErroreCalendario(e, conIndirizzo));
    } finally {
      inCorso.current = false;
      setQuale(null);
      onOccupato(false);
    }
  };
  return { fai, quale, errore };
}
