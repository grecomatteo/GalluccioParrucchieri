// Provider del livello dati, montato una volta in src/app/_layout.tsx.
import { QueryClientProvider, type Query, type QueryClient } from '@tanstack/react-query';
import { useEffect, useRef, type ReactNode } from 'react';

import { dimenticaTimbriVisti } from '@/lib/carta/memoria';
import { useSessione } from '@/lib/sessione';

import { clientDati, collegaPrimoPiano } from './client';

export { clientDati, creaClientDati, durataFreschezza } from './client';

type Props = { children: ReactNode; client?: QueryClient };

export function DatiProvider({ children, client = clientDati }: Props) {
  useEffect(() => collegaPrimoPiano(), []);

  return (
    <QueryClientProvider client={client}>
      <SvuotaAlCambioDiAccount client={client} />
      <RileggiConIlTokenNuovo client={client} />
      {children}
    </QueryClientProvider>
  );
}

/** Tutto ha l'id dell'account nella chiave tranne i dati pubblici del salone (`['salone', …]`). */
const personale = (q: Query) => q.queryKey[0] !== 'salone';

/**
 * Quando un account esce o al suo posto ne entra un altro, i suoi dati lasciano la cache: le letture
 * non in uso si tolgono, quelle in uso tornano allo stato iniziale (le schermate montate mostrano
 * lo skeleton, non i dati di prima). In più, ogni dato personale ha l'id
 * dell'account nella chiave (`['profilo', idUtente]`), così un account non legge mai la voce di un
 * altro nemmeno nell'attimo prima di questo effetto. Chi entra da visitatore tiene i dati pubblici
 * già letti (orari, contatti). Con la cache se ne va dal
 * dispositivo il numero di timbri visto (src/lib/carta/memoria.ts), anche quando la sessione è
 * finita ad app chiusa.
 */
function SvuotaAlCambioDiAccount({ client }: { client: QueryClient }) {
  const { sessione, caricamento } = useSessione();
  const utente = sessione?.user.id ?? null;
  const precedente = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (caricamento) return;
    const prima = precedente.current;
    precedente.current = utente;
    if (utente === null || (prima && prima !== utente)) dimenticaTimbriVisti();
    if (!prima || prima === utente) return;
    client.removeQueries({ type: 'inactive' });
    // Questo effetto gira prima di quelli delle schermate, che stanno ancora leggendo con la
    // chiave di prima: un `resetQueries` rifarebbe quelle letture senza sessione, e il server
    // risponde 401 (0.3.0-P24). Si svuotano senza rileggere; i dati pubblici invece si rileggono,
    // ma restano in vista.
    for (const lettura of client.getQueryCache().findAll({ predicate: personale })) {
      void lettura.cancel({ silent: true });
      lettura.reset();
    }
    void client.invalidateQueries({ predicate: (q) => !personale(q) });
  }, [caricamento, client, utente]);

  return null;
}

/**
 * Riaperta senza rete dopo più di un'ora, l'app non ha un token buono e le letture falliscono. Quando
 * il token nuovo arriva si rifanno da sole: sul telefono nessun altro avvisa che la rete è tornata.
 */
function RileggiConIlTokenNuovo({ client }: { client: QueryClient }) {
  const { sessione } = useSessione();
  const token = sessione?.access_token ?? null;
  const utente = sessione?.user.id ?? null;
  const precedente = useRef({ token, utente });

  useEffect(() => {
    const prima = precedente.current;
    precedente.current = { token, utente };
    if (!token || !prima.token || prima.token === token || prima.utente !== utente) return;
    void client.refetchQueries({ type: 'active', predicate: (q) => q.state.status === 'error' });
  }, [client, token, utente]);

  return null;
}
