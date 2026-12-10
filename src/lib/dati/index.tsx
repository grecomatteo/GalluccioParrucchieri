// Provider del livello dati, montato una volta in src/app/_layout.tsx.
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { useEffect, useRef, type ReactNode } from 'react';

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
 * Quando esce un account o ne entra un altro, la cache si svuota: i dati personali di chi era
 * collegato prima non restano in memoria e non compaiono, nemmeno per un attimo, al successivo.
 */
function SvuotaAlCambioDiAccount({ client }: { client: QueryClient }) {
  const { sessione, caricamento } = useSessione();
  const utente = sessione?.user.id ?? null;
  const precedente = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (caricamento) return;
    if (precedente.current !== undefined && precedente.current !== utente) client.clear();
    precedente.current = utente;
  }, [caricamento, client, utente]);

  return null;
}
