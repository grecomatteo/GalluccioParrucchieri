// L'orologio dell'agenda: un solo timer per schermata, che scatta all'inizio di ogni minuto
// (secondo l'ora del server). Chi lo usa ridisegna una volta al minuto; i blocchi `memo` si
// ridisegnano solo se il loro stato cambia davvero (da futuro a in corso, da in corso a passato).
// Accanto, `useOggiNelSalone`: il giorno di oggi che cambia da solo a mezzanotte, anche con
// l'agenda lasciata aperta tutta la notte (il tablet sul banco del salone).
import { useEffect, useReducer, useState } from 'react';
import { AppState } from 'react-native';

import { adessoServer } from '@/lib/orologio';

import { oggiNelSalone } from './giorni';

const minuto = 60_000;

/** Millisecondi fino al prossimo scatto del minuto, più un attimo per non arrivare prima. */
function finoAlProssimoMinuto(ora: number): number {
  return minuto - (ora % minuto) + 50;
}

/** Adesso, arrotondato al minuto (millisecondi). Fermo se `attivo` è falso. */
export function useMinuto(attivo: boolean): number {
  const [adesso, setAdesso] = useState(() => arrotonda(adessoServer().getTime()));
  useEffect(() => {
    if (!attivo) return;
    let timer: ReturnType<typeof setTimeout>;
    const aggiorna = () => {
      const ora = adessoServer().getTime();
      setAdesso(arrotonda(ora));
      timer = setTimeout(aggiorna, finoAlProssimoMinuto(ora));
    };
    aggiorna();
    return () => clearTimeout(timer);
  }, [attivo]);
  return adesso;
}

/**
 * Oggi nel fuso del salone ("AAAA-MM-GG"), `null` senza fuso. Con la schermata attiva controlla a
 * ogni scatto del minuto e al ritorno dell'app in primo piano se il giorno è cambiato, e solo
 * allora fa ridisegnare: dopo mezzanotte l'agenda aperta su "oggi" passa al giorno nuovo invece
 * di restare su ieri con la scritta "Oggi". Negli altri minuti non ridisegna niente.
 */
export function useOggiNelSalone(fuso: string | undefined, attiva: boolean): string | null {
  const [, ridisegna] = useReducer((n: number) => n + 1, 0);
  const oggi = fuso ? oggiNelSalone(fuso) : null;
  useEffect(() => {
    if (!attiva || !fuso) return;
    const controlla = () => {
      if (oggiNelSalone(fuso) !== oggi) ridisegna();
    };
    let timer: ReturnType<typeof setTimeout>;
    const ogniMinuto = () => {
      controlla();
      timer = setTimeout(ogniMinuto, finoAlProssimoMinuto(adessoServer().getTime()));
    };
    timer = setTimeout(ogniMinuto, finoAlProssimoMinuto(adessoServer().getTime()));
    const iscrizione = AppState.addEventListener('change', (stato) => {
      if (stato === 'active') controlla();
    });
    return () => {
      clearTimeout(timer);
      iscrizione.remove();
    };
  }, [fuso, attiva, oggi]);
  return oggi;
}

function arrotonda(ms: number): number {
  return ms - (ms % minuto);
}
