// Scelta del modo di accesso: Apple, Google, email (segnaposto, grafica in arrivo).
// È anche la pagina a cui tornano Google e Apple: se la sessione c'è già, si torna alla scheda
// da cui si era partiti (src/lib/ritorno.ts) o alla Home.
import * as AppleAuthentication from 'expo-apple-authentication';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { Avviso, Pulsante, Sagoma, Schermata } from '@/components/segnaposto';
import { accediConAppleIos, accediConProvider, type Esito } from '@/lib/accesso/azioni';
import { dimenticaRitorno, vaiDopoAccesso } from '@/lib/ritorno';
import { useSessione } from '@/lib/sessione';

export default function Accesso() {
  const { sessione, caricamento, configurato } = useSessione();
  // Sul web, se Google o Apple non completano l'accesso, tornano qui con ?error=… nell'indirizzo:
  // si mostra un messaggio generico, mai il testo tecnico del provider.
  const { error: erroreRitorno } = useLocalSearchParams<{ error?: string }>();
  const [appleNativo, setAppleNativo] = useState(false);
  const [errore, setErrore] = useState<string | null>(
    erroreRitorno ? 'Accesso non completato. Riprova o scegli un altro modo.' : null,
  );
  const [inCorso, setInCorso] = useState(false);

  // Solo quando questa è la schermata in vista (ritorno da Google o Apple, o pagina aperta già
  // collegati): se l'accesso avviene da email o codice, ci pensa quella schermata.
  // Una volta sola: Supabase manda più eventi per lo stesso accesso, e la scheda da ricordare
  // si consuma alla prima chiamata.
  const inVista = useIsFocused();
  const utente = sessione?.user.id;
  const giaPartito = useRef(false);
  useEffect(() => {
    if (!utente || !inVista || giaPartito.current) return;
    giaPartito.current = true;
    vaiDopoAccesso();
  }, [utente, inVista]);

  // Chi chiude il benvenuto senza entrare non lascia una scheda da ricordare a un accesso futuro.
  const collegato = useRef(false);
  useEffect(() => {
    collegato.current = Boolean(utente);
  }, [utente]);
  useEffect(
    () => () => {
      if (!collegato.current) dimenticaRitorno();
    },
    [],
  );

  useEffect(() => {
    if (Platform.OS === 'ios') void AppleAuthentication.isAvailableAsync().then(setAppleNativo);
  }, []);

  if (caricamento || sessione) return <Sagoma />;
  if (!configurato) {
    return (
      <Schermata titolo="Accedi">
        <Avviso testo="Backend non configurato: vedi .env.example." />
      </Schermata>
    );
  }

  async function esegui(azione: () => Promise<Esito>) {
    setErrore(null);
    setInCorso(true);
    const esito = await azione();
    setInCorso(false);
    if (!esito.ok && !esito.annullato) setErrore(esito.messaggio);
  }

  return (
    <Schermata titolo="Accedi">
      <Pulsante
        testo="Continua con Apple"
        disabilitato={inCorso}
        onPress={() =>
          esegui(appleNativo ? () => accediConAppleIos() : () => accediConProvider('apple'))
        }
      />
      <Pulsante
        testo="Continua con Google"
        disabilitato={inCorso}
        onPress={() => esegui(() => accediConProvider('google'))}
      />
      <Pulsante testo="Continua con l'email" onPress={() => router.push('/accesso/email')} />
      <Avviso testo={errore} />
    </Schermata>
  );
}
