// Guardia delle schede che chiedono l'accesso (Prenota, Carta, Profilo). Serve a chi ci arriva da
// un indirizzo o da un collegamento: dal menu, chi non è entrato va già al benvenuto.
import { router } from 'expo-router';
import { useEffect, useRef, type ReactNode } from 'react';

import { ricordaRitorno, type ChiaveRitorno } from '@/lib/ritorno';
import { useSessione } from '@/lib/sessione';

type Props = {
  scheda: ChiaveRitorno;
  /** Cosa mostrare mentre si legge la sessione salvata: lo skeleton della schermata. */
  attesa: ReactNode;
  children: ReactNode;
};

export function RichiedeAccesso({ scheda, attesa, children }: Props) {
  const { sessione, caricamento } = useSessione();
  const fuori = !caricamento && !sessione;
  // Chi era dentro ed esce (uscita, account eliminato, sessione scaduta) torna alla Home:
  // non ha chiesto di entrare, quindi niente benvenuto e niente ritorno da ricordare.
  const eraDentro = useRef(false);

  useEffect(() => {
    if (sessione) eraDentro.current = true;
  }, [sessione]);

  useEffect(() => {
    if (!fuori) return;
    if (eraDentro.current) {
      router.replace('/');
      return;
    }
    ricordaRitorno(scheda);
    router.replace('/accesso');
  }, [fuori, scheda]);

  if (sessione) return children;
  return attesa;
}
