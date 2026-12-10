// Accesso con email e password (segnaposto).
import { router } from 'expo-router';
import { useState } from 'react';

import { Avviso, Campo, Pulsante, Schermata } from '@/components/segnaposto';
import { accedi } from '@/lib/accesso/azioni';
import { messaggioErrore } from '@/lib/accesso/errori';

export default function AccessoEmail() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errore, setErrore] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);

  async function invia() {
    setErrore(null);
    setInCorso(true);
    const esito = await accedi(email, password);
    setInCorso(false);
    if (esito.ok) return router.replace('/profilo');
    // Email non ancora confermata: si va a inserire il codice.
    if (esito.messaggio === messaggioErrore({ code: 'email_not_confirmed' })) {
      return router.push({ pathname: '/accesso/codice', params: { email } });
    }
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
