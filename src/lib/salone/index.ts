// Dati del salone per Home e profilo, con TanStack Query e la cache condivisa di src/lib/dati/:
// la Home e il profilo leggono contatti e orari una volta sola.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { durataFreschezza } from '@/lib/dati/client';
import { adessoServer } from '@/lib/orologio';

import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

import { leggiArchivio, scriviArchivio } from './archivio';
import { chiaveContenuti } from './chiavi-contenuti';
import { leggiContenutiHome } from './contenuti-home';
import { eBarbieri, eContenutiHome, eDatiSalone, leggiCopia, scriviCopia } from './copia';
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
  // Con le altre letture dei contenuti: pubblicando una foto dal gestionale si rilegge.
  contenutiHome: [...chiaveContenuti, 'home'] as const,
  prossimoAppuntamento: (idUtente: string) => ['appuntamenti', 'prossimo', idUtente] as const,
};

/** Dove si salva la copia sul dispositivo dei dati pubblici del salone (vedi copia.ts). */
export const chiaviCopia = {
  salone: 'galluccio.salone.copia.impostazioni',
  barbieri: 'galluccio.salone.copia.barbieri',
  contenutiHome: 'galluccio.salone.copia.contenuti',
};

/**
 * Una lettura dei dati pubblici del salone che parte dalla copia sul dispositivo, se c'è: la Home
 * la mostra subito e intanto la rilegge dal server (la copia vale come vecchia), poi la aggiorna.
 */
function useConCopia<T>(
  queryKey: readonly string[],
  chiave: string,
  valida: (dati: unknown) => dati is T,
  leggi: () => Promise<T>,
) {
  const [copia] = useState(() => {
    const adesso = Date.now();
    const letta = leggiCopia(leggiArchivio(chiave), valida, adesso);
    // Per TanStack Query la copia è sempre vecchia, così la rilettura dal server parte subito.
    return letta && { dati: letta.dati, il: Math.min(letta.salvataIl, adesso - durataFreschezza) };
  });
  return useQuery({
    queryKey,
    queryFn: async () => {
      const dati = await leggi();
      scriviArchivio(chiave, scriviCopia(dati, Date.now()));
      return dati;
    },
    initialData: copia?.dati,
    initialDataUpdatedAt: copia?.il,
  });
}

export function useSalone() {
  return useConCopia(chiaviSalone.salone, chiaviCopia.salone, eDatiSalone, () =>
    leggiSalone(supabase()),
  );
}

export function useBarbieri() {
  return useConCopia(chiaviSalone.barbieri, chiaviCopia.barbieri, eBarbieri, () =>
    leggiBarbieri(supabase()),
  );
}

/** Gli ultimi lavori e i primi prodotti della Home, in una richiesta sola. */
export function useContenutiHome() {
  return useConCopia(chiaviSalone.contenutiHome, chiaviCopia.contenutiHome, eContenutiHome, () =>
    leggiContenutiHome(supabase()),
  );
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
    const attesa = Math.min(attesaMassima, Math.max(0, fine - adessoServer().getTime()) + 1000);
    const timer = setTimeout(() => {
      void client.invalidateQueries({ queryKey: chiaviSalone.prossimoAppuntamento(idUtente) });
    }, attesa);
    return () => clearTimeout(timer);
  }, [client, fine, idUtente]);

  return lettura;
}
