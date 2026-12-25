// Guardia delle schede che chiedono l'accesso (Prenota, Carta, Profilo). Serve a chi ci arriva da
// un indirizzo, da un collegamento o con "indietro": dal menu, chi non è entrato va già al benvenuto.
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { accessoPerSessioneFinita, consumaUscitaVoluta } from '@/lib/accesso/uscita';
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
  const utente = sessione?.user.id;
  // Le schede restano montate dopo la prima visita: il controllo si rifà ogni volta che la scheda
  // torna in vista, non solo quando cambia la sessione.
  const inVista = useIsFocused();
  // Il router del contesto, non quello importato: aperta da un indirizzo, la scheda si disegna
  // prima che il router importato sia pronto a navigare.
  const router = useRouter();
  // Vero se la sessione è finita mentre questa scheda era in vista. Chi è uscito o ha eliminato
  // l'account torna alla Home, senza benvenuto e senza ritorno da ricordare; se invece è scaduta
  // (o l'ha chiusa un altro dispositivo) si va all'accesso, che dice perché, e poi si torna qui.
  const eraDentro = useRef(false);
  const [entrato, setEntrato] = useState(false);
  if (sessione && !entrato) setEntrato(true);

  useEffect(() => {
    if (caricamento) return;
    if (utente) {
      eraDentro.current = true;
      return;
    }
    if (!inVista) {
      eraDentro.current = false;
      return;
    }
    if (eraDentro.current) {
      eraDentro.current = false;
      if (consumaUscitaVoluta()) {
        router.replace('/');
        return;
      }
      ricordaRitorno(scheda);
      router.replace(accessoPerSessioneFinita);
      return;
    }
    ricordaRitorno(scheda);
    router.replace('/accesso');
  }, [caricamento, router, utente, inVista, scheda]);

  if (sessione) return children;
  // Uscendo, tra la fine della sessione e il cambio di pagina si vedevano per un attimo le sagome
  // (0.3.0-P25): resta il fondo.
  return entrato ? null : attesa;
}
