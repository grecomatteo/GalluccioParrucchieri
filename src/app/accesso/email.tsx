// Accesso con email e password (segnaposto).
import { router } from 'expo-router';
import { useState } from 'react';

import { Avviso, Campo, Pulsante, Schermata } from '@/components/segnaposto';
import { accedi, reinviaCodice } from '@/lib/accesso/azioni';
import { ricordaEmail } from '@/lib/accesso/email-in-attesa';
import { messaggioErrore } from '@/lib/accesso/errori';
import { vaiDopoAccesso } from '@/lib/ritorno';

export default function AccessoEmail() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errore, setErrore] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);

  async function invia() {
    setErrore(null);
    setInCorso(true);
    const esito = await accedi(email, password);
    if (esito.ok) return vaiDopoAccesso();
    // Email non ancora confermata: il codice della registrazione può essere scaduto,
    // quindi se ne manda uno nuovo e si va a inserirlo.
    if (esito.messaggio === messaggioErrore({ code: 'email_not_confirmed' })) {
      const invio = await reinviaCodice(email);
      setInCorso(false);
      if (!invio.ok) return setErrore(invio.messaggio);
      ricordaEmail(email);
      return router.push('/accesso/codice');
    }
    setInCorso(false);
    setErrore(esito.messaggio);
  }

  return (
    <Schermata titolo="Accedi con l'email">
      <Campo
        etichetta="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
      />
      <Campo
        etichetta="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
      />
      <Avviso testo={errore} />
      <Pulsante testo="Accedi" onPress={invia} disabilitato={inCorso} />
      <Pulsante
        testo="Non hai un account? Registrati"
        onPress={() => router.push('/accesso/registrazione')}
      />
      <Pulsante testo="Password dimenticata" onPress={() => router.push('/accesso/password')} />
    </Schermata>
  );
}
