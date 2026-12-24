// Quando chiedere il codice dello sconto, quando rinnovarlo e quando smettere.
import { useEffect, useRef, useState } from 'react';

import { problemaDiRete } from '@/lib/accesso/errori';
import { useInPrimoPiano } from '@/lib/dati/primo-piano';
import { useSenzaRete } from '@/lib/dati/rete';
import { supabase } from '@/lib/supabase';

import { chiediCodice } from './codice';

/** Dopo tanti rinnovi il codice non si rinnova più da solo: il telefono è rimasto lì girato. */
export const rinnoviMassimi = 5;
/** Con il codice in vista la carta si rilegge così spesso: si vede subito quando lo sconto è usato. */
export const ogniQuantoRileggere = 4000;
/** Da quando il salone legge il codice (migrazione 0055). */
export const tempoPerApplicarlo = 5 * 60 * 1000;

type Pronto = { tipo: 'pronto'; codice: string; scadeIl: number; durata: number };

export type StatoCodice =
  | { tipo: 'attesa' }
  /** `scadeIl` è nell'ora di questo telefono. */
  | Pronto
  | { tipo: 'errore'; rete: boolean }
  /** Rinnovi finiti: si riparte con "Mostra di nuovo". */
  | { tipo: 'fermo' };

const attesa: StatoCodice = { tipo: 'attesa' };

async function chiediAdesso(): Promise<Pronto> {
  // Si conta dalla partenza della richiesta: con una rete lenta il codice sparisce un po' prima
  // che scada davvero, mai dopo.
  const partenza = Date.now();
  const { codice, durata } = await chiediCodice(supabase());
  return { tipo: 'pronto', codice, durata, scadeIl: partenza + durata };
}

/**
 * Il codice per lo sconto `premio`, chiesto finché è diverso da `null` (carta girata e in vista).
 * Con `null` o con un altro sconto si butta via tutto e si riparte da capo: ogni volta che si gira
 * la carta il codice è nuovo. Nello sfondo non si chiede e non si rinnova niente.
 */
export function useCodicePremio(
  premio: string | null,
  /** Rilegge la carta: deve restare la stessa funzione tra un disegno e l'altro. */
  rileggiCarta: () => Promise<unknown>,
): { stato: StatoCodice; riprova: () => void } {
  const inPrimoPiano = useInPrimoPiano();
  const senzaRete = useSenzaRete();
  const [stato, setStato] = useState<StatoCodice>(attesa);
  const [rinnovi, setRinnovi] = useState(0);
  /** Da quando la carta è girata si è visto almeno un codice. */
  const [mostrato, setMostrato] = useState(false);
  const [prima, setPrima] = useState({ premio, senzaRete });

  function riprova() {
    setRinnovi(0);
    setStato(attesa);
  }

  if (prima.premio !== premio || prima.senzaRete !== senzaRete) {
    setPrima({ premio, senzaRete });
    const reteTornata = prima.senzaRete && !senzaRete && stato.tipo === 'errore';
    if (prima.premio !== premio) setMostrato(false);
    if (prima.premio !== premio || reteTornata) riprova();
  }

  const attivo = premio !== null && inPrimoPiano;
  const daChiedere = attivo && stato.tipo === 'attesa';
  const inCorso = useRef<{ premio: string; risposta: Promise<Pronto> } | null>(null);
  useEffect(() => {
    if (!daChiedere || premio === null) return;
    let vivo = true;
    async function prendi(sconto: string): Promise<Pronto> {
      const altra = inCorso.current;
      if (altra?.premio === sconto) {
        // Carta girata due volte in fretta: vale la risposta in arrivo. Due richieste insieme
        // potrebbero arrivare al server in ordine inverso, e a schermo resterebbe un codice spento.
        try {
          return await altra.risposta;
        } catch (errore) {
          if (!vivo) throw errore;
        }
      }
      const nuova = { premio: sconto, risposta: chiediAdesso() };
      inCorso.current = nuova;
      try {
        return await nuova.risposta;
      } finally {
        if (inCorso.current === nuova) inCorso.current = null;
      }
    }
    prendi(premio).then(
      (pronto) => {
        if (!vivo) return;
        setMostrato(true);
        setStato(pronto);
      },
      async (errore: { hint?: string; message?: string }) => {
        // Lo sconto non c'è più (usato o tolto): lo dice la carta riletta.
        if (vivo && errore.hint === 'premio_non_pronto') await rileggiCarta();
        if (vivo) setStato({ tipo: 'errore', rete: problemaDiRete(errore) });
      },
    );
    return () => {
      vivo = false;
    };
  }, [daChiedere, premio, rileggiCarta]);

  const pronto = attivo && stato.tipo === 'pronto' ? stato : null;
  useEffect(() => {
    if (!pronto) return;
    const resta = pronto.scadeIl - Date.now();
    const scadenza = setTimeout(
      () => {
        if (rinnovi < rinnoviMassimi) {
          setRinnovi(rinnovi + 1);
          setStato(attesa);
        } else {
          setStato({ tipo: 'fermo' });
        }
      },
      // Più di quanto valeva all'inizio: intanto l'ora del telefono è stata cambiata.
      resta > pronto.durata ? 0 : Math.max(0, resta),
    );
    return () => clearTimeout(scadenza);
  }, [pronto, rinnovi]);

  // Anche quando il codice non c'è più: chi l'ha letto in salone ha cinque minuti per applicarlo.
  const daRileggere = attivo && mostrato;
  const inVista = pronto !== null;
  useEffect(() => {
    if (!daRileggere) return;
    const rilettura = setInterval(() => void rileggiCarta(), ogniQuantoRileggere);
    const basta = inVista
      ? undefined
      : setTimeout(() => clearInterval(rilettura), tempoPerApplicarlo);
    return () => {
      clearInterval(rilettura);
      clearTimeout(basta);
    };
  }, [daRileggere, inVista, rileggiCarta]);

  return { stato, riprova };
}
