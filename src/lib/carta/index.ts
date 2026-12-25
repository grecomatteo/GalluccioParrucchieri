// La carta fedeltà con TanStack Query, e i timbri arrivati dall'ultima visita.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { riprovaSeServe } from '@/lib/appuntamenti';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

import { leggiMiaCarta, leggiRegoleCarta, timbriNuovi, type Carta } from './lettura';
import { ricordaTimbriVisti, timbriVisti } from './memoria';

export * from './codice';
export * from './codice-premio';
export * from './lettura';
export * from './testi';

export const chiaviCarta = {
  mia: (idUtente: string) => ['carta', idUtente] as const,
  regole: ['salone', 'carta'] as const,
};

export function useMiaCarta() {
  const { sessione } = useSessione();
  const idUtente = sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviCarta.mia(idUtente ?? ''),
    queryFn: () => leggiMiaCarta(supabase()),
    enabled: idUtente !== null,
    retry: riprovaSeServe,
  });
}

export function useRegoleCarta() {
  return useQuery({ queryKey: chiaviCarta.regole, queryFn: () => leggiRegoleCarta(supabase()) });
}

/** Più dell'attesa e dei tre timbri che al massimo battono (circa un secondo e mezzo). */
export const battutaFinita = 3000;

/**
 * La carta da mostrare, con i timbri che devono battere. Cambia solo se la carta si vede: se la
 * rilettura arriva mentre il cliente è altrove, i timbri nuovi battono quando torna. Il numero si
 * ricorda appena la carta è mostrata e, finita la battuta, `nuovi` torna a zero: se poi la carta si
 * rimonta (tablet girato, finestra allargata) nessun timbro batte due volte.
 */
export function useCartaInVista(
  idUtente: string,
  carta: Carta | undefined,
  siVede: boolean,
): { carta: Carta; nuovi: number } | null {
  const [mostrata, setMostrata] = useState<{ carta: Carta; nuovi: number } | null>(null);
  if (carta && siVede && mostrata?.carta !== carta) {
    setMostrata({ carta, nuovi: timbriNuovi(carta, timbriVisti(idUtente)) });
  }
  const ricevuti = mostrata?.carta.ricevuti;
  useEffect(() => {
    if (ricevuti !== undefined) ricordaTimbriVisti(idUtente, ricevuti);
  }, [idUtente, ricevuti]);
  const nuovi = mostrata?.nuovi ?? 0;
  useEffect(() => {
    if (nuovi === 0) return;
    const timer = setTimeout(
      () => setMostrata((m) => (m === mostrata && m ? { ...m, nuovi: 0 } : m)),
      battutaFinita,
    );
    return () => clearTimeout(timer);
  }, [mostrata, nuovi]);
  return mostrata;
}
