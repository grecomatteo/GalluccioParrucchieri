// Scelta del modo di accesso: Apple, Google, email (segnaposto, grafica in arrivo).
// È anche la pagina a cui tornano Google e Apple: se la sessione c'è già, si va al profilo.
import * as AppleAuthentication from 'expo-apple-authentication';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { Avviso, Pulsante, Sagoma, Schermata } from '@/components/segnaposto';
import { accediConAppleIos, accediConProvider, type Esito } from '@/lib/accesso/azioni';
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

  useEffect(() => {
    if (Platform.OS === 'ios') void AppleAuthentication.isAvailableAsync().then(setAppleNativo);
  }, []);

  if (caricamento) return <Sagoma />;
  if (sessione) return <Redirect href="/profilo" />;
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
