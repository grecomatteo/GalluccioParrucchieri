// Provider del livello dati, montato una volta in src/app/_layout.tsx.
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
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
      {children}
    </QueryClientProvider>
  );
}

/**
 * Quando un account esce o al suo posto ne entra un altro, i suoi dati lasciano la cache: le letture
 * non in uso si tolgono, quelle in uso tornano allo stato iniziale (le schermate montate mostrano
 * lo skeleton, non i dati di prima) e si rileggono. In più, ogni dato personale ha l'id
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
    void client.resetQueries();
  }, [caricamento, client, utente]);

  return null;
}
