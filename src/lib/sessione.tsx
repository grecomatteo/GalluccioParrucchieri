// Chi è collegato: la sessione di Supabase, condivisa con tutte le schermate.
import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { consegnaAlRitorno } from './accesso/revoca-apple';
import { backendConfigurato, sessioneSalvata, supabase } from './supabase';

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
    // Se il token è scaduto e il server non risponde vale la sessione salvata: il cliente resta
    // dentro e le letture dicono che manca la rete. Se non si legge nemmeno quella (archivio
    // illeggibile) si parte come non collegati, mai con la sagoma di caricamento per sempre.
    let finita = false;
    void sb.auth
      .getSession()
      .then(({ data }) => setSessione(data.session))
      .catch(async () => {
        const salvata = await sessioneSalvata();
        // Intanto può essere arrivata la risposta vera, o il cliente può essere uscito.
        if (!finita) setSessione((adesso) => adesso ?? salvata);
      })
      .finally(() => setCaricamento(false));
    const { data } = sb.auth.onAuthStateChange((evento, nuova) => {
      // All'avvio "nessuna sessione" può voler dire solo che il rinnovo non è riuscito: lo decide la
      // lettura qui sopra. Una sessione finita davvero arriva con `SIGNED_OUT`.
      if (evento === 'INITIAL_SESSION' && !nuova) return;
      finita = nuova === null;
      setSessione(nuova);
      if (Platform.OS === 'web') consegnaAlRitorno(sb, nuova);
    });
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
