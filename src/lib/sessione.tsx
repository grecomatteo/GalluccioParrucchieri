// Chi è collegato: la sessione di Supabase, condivisa con tutte le schermate.
import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { backendConfigurato, supabase } from './supabase';

type StatoSessione = {
  sessione: Session | null;
  /** Vero finché non si sa ancora se c'è una sessione salvata. */
  caricamento: boolean;
  configurato: boolean;
};

const ContestoSessione = createContext<StatoSessione>({
  sessione: null,
  caricamento: false,
  configurato: false,
});

export function SessioneProvider({ children }: { children: ReactNode }) {
  const configurato = backendConfigurato();
  const [sessione, setSessione] = useState<Session | null>(null);
  const [caricamento, setCaricamento] = useState(configurato);

  useEffect(() => {
    if (!configurato) return;
    // Sul web, creare il client legge anche il ritorno da Google/Apple nell'indirizzo.
    const sb = supabase();
    // Se la lettura fallisce (archivio locale illeggibile) si parte come non collegati,
    // mai con la sagoma di caricamento per sempre.
    void sb.auth
      .getSession()
      .then(({ data }) => setSessione(data.session))
      .catch(() => setSessione(null))
      .finally(() => setCaricamento(false));
    const { data } = sb.auth.onAuthStateChange((_evento, nuova) => setSessione(nuova));
    return () => data.subscription.unsubscribe();
  }, [configurato]);

  return (
    <ContestoSessione.Provider value={{ sessione, caricamento, configurato }}>
      {children}
    </ContestoSessione.Provider>
  );
}

export function useSessione(): StatoSessione {
  return useContext(ContestoSessione);
}
