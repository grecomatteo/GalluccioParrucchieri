// Dati del salone per Home e profilo, con TanStack Query e la cache condivisa di src/lib/dati/:
// la Home e il profilo leggono contatti e orari una volta sola.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

import { leggiBarbieri, leggiProssimoAppuntamento, leggiSalone } from './lettura';

export * from './appuntamento';
export * from './contatti';
export * from './foto';
export * from './fuso';
export * from './lettura';
export * from './orari';
export * from './sito';

/**
 * Chiavi della cache. I dati pubblici del salone non hanno l'account nella chiave; il prossimo
 * appuntamento sì (regola del livello dati, docs/guida/architettura.md).
 */
export const chiaviSalone = {
  salone: ['salone', 'impostazioni'] as const,
  barbieri: ['salone', 'barbieri'] as const,
  prossimoAppuntamento: (idUtente: string) => ['appuntamenti', 'prossimo', idUtente] as const,
};

export function useSalone() {
  return useQuery({ queryKey: chiaviSalone.salone, queryFn: () => leggiSalone(supabase()) });
}

export function useBarbieri() {
  return useQuery({ queryKey: chiaviSalone.barbieri, queryFn: () => leggiBarbieri(supabase()) });
}

/** Il setTimeout del sistema non va oltre ~24,8 giorni. */
const attesaMassima = 2 ** 31 - 1;

/**
 * Il prossimo appuntamento dell'account collegato; per il visitatore non legge nulla.
 * Quando l'appuntamento finisce la lettura si rifà da sola, così la card sparisce (o passa al
 * successivo) anche con l'app aperta.
 */
export function useProssimoAppuntamento() {
  const { sessione } = useSessione();
  const idUtente = sessione?.user.id ?? null;
  const client = useQueryClient();
  const lettura = useQuery({
    queryKey: chiaviSalone.prossimoAppuntamento(idUtente ?? ''),
    queryFn: () => leggiProssimoAppuntamento(supabase(), idUtente as string),
    enabled: idUtente !== null,
  });

  const fine = lettura.data?.fine.getTime();
  useEffect(() => {
    if (fine === undefined || idUtente === null) return;
    const attesa = Math.min(attesaMassima, Math.max(0, fine - Date.now()) + 1000);
    const timer = setTimeout(() => {
      void client.invalidateQueries({ queryKey: chiaviSalone.prossimoAppuntamento(idUtente) });
    }, attesa);
    return () => clearTimeout(timer);
  }, [client, fine, idUtente]);

  return lettura;
}
