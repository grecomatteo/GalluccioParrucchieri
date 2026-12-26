// L'orologio dell'agenda: un solo timer per schermata, che scatta all'inizio di ogni minuto
// (secondo l'ora del server). Chi lo usa ridisegna una volta al minuto; i blocchi `memo` si
// ridisegnano solo se il loro stato cambia davvero (da futuro a in corso, da in corso a passato).
// Accanto, `useOggiNelSalone`: il giorno di oggi che cambia da solo a mezzanotte, anche con
// l'agenda lasciata aperta tutta la notte (il tablet sul banco del salone).
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { adessoServer } from '@/lib/orologio';
import { useSalone } from '@/lib/salone';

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
 *
 * Il giorno sta in uno stato, non si calcola a ogni disegno: il React Compiler tratta le funzioni
 * chiamate durante il disegno come pure e ne terrebbe il primo risultato finché non cambia il fuso,
 * quindi un "ridisegna" non basterebbe a vedere il giorno nuovo.
 */
export function useOggiNelSalone(fuso: string | undefined, attiva: boolean): string | null {
  const [letto, setLetto] = useState(() => leggiOggi(fuso));
  // Il fuso arriva dopo il primo disegno (dati del salone): si rilegge subito, senza un passaggio
  // con il giorno vuoto.
  const corrente = letto.fuso === fuso ? letto : leggiOggi(fuso);
  if (corrente !== letto) setLetto(corrente);
  const oggi = corrente.oggi;
  useEffect(() => {
    if (!attiva || !fuso) return;
    const controlla = () => {
      const adesso = oggiNelSalone(fuso);
      if (adesso !== oggi) setLetto({ fuso, oggi: adesso });
    };
    // Subito: l'agenda che torna attiva dopo la mezzanotte non aspetta lo scatto del minuto.
    controlla();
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

function leggiOggi(fuso: string | undefined): { fuso: string | undefined; oggi: string | null } {
  return { fuso, oggi: fuso ? oggiNelSalone(fuso) : null };
}

function arrotonda(ms: number): number {
  return ms - (ms % minuto);
}

/**
 * Oggi nel salone e un "adesso" riletto solo quando cambia il giorno: per i testi che dicono
 * "oggi", "domani" e l'anno, senza ridisegnare ogni minuto e senza leggere l'ora a ogni disegno
 * (il React Compiler terrebbe il primo valore, vedi `useOggiNelSalone`).
 */
export function useAdessoDelGiorno(
  fuso: string | undefined,
  attiva: boolean,
): { oggi: string | null; adesso: Date } {
  const oggi = useOggiNelSalone(fuso, attiva);
  const [letto, setLetto] = useState(() => ({ oggi, adesso: adessoServer() }));
  if (letto.oggi !== oggi) {
    const nuovo = { oggi, adesso: adessoServer() };
    setLetto(nuovo);
    return nuovo;
  }
  return letto;
}

/**
 * Il fuso del salone e l'ora del server, al minuto: per dire se un'ora di oggi è già passata. Fermo
 * se la schermata non è in vista.
 */
export function useMinutoSalone(attiva: boolean): { fuso: string | undefined; adesso: Date } {
  const fuso = useSalone().data?.fuso;
  return { fuso, adesso: new Date(useMinuto(attiva)) };
}
