// Lo stato del permesso delle notifiche per la schermata "Notifiche" del profilo, riletto quando
// l'app torna in primo piano: il cliente può averlo cambiato dalle impostazioni del telefono. Se è
// cambiato si registra (o si toglie) subito il telefono sul server, senza aspettare il giro del
// gestore (ogni 10 minuti): la schermata non deve dire una cosa e il postino vederne un'altra.
// Sul sito `statoPermesso` (telefono.web.ts) risponde sempre "negato", ma la schermata non lo usa.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { supabase } from '@/lib/supabase';

import { registraTelefono, statoPermesso, type StatoPermesso } from './telefono';

/** undefined mentre si legge. `aggiorna` dopo una richiesta fatta dalla schermata. */
export function useStatoPermesso(): {
  stato: StatoPermesso | undefined;
  aggiorna: (nuovo: StatoPermesso) => void;
} {
  const [stato, setStato] = useState<StatoPermesso | undefined>(undefined);
  const ultimo = useRef<StatoPermesso | undefined>(undefined);
  useEffect(() => {
    let attivo = true;
    const leggi = () =>
      void statoPermesso().then((s) => {
        if (!attivo) return;
        const prima = ultimo.current;
        ultimo.current = s;
        // Cambiato fuori dall'app (non alla prima lettura): il server si allinea adesso.
        if (prima !== undefined && prima !== s) void registraTelefono(supabase());
        setStato(s);
      });
    leggi();
    const sotto = AppState.addEventListener('change', (s) => {
      if (s === 'active') leggi();
    });
    return () => {
      attivo = false;
      sotto.remove();
    };
  }, []);
  const aggiorna = useCallback((nuovo: StatoPermesso) => {
    ultimo.current = nuovo;
    setStato(nuovo);
  }, []);
  return { stato, aggiorna };
}
