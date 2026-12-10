// Password dimenticata: codice via email, poi nuova password (segnaposto).
import { router } from 'expo-router';
import { useState } from 'react';

import { Avviso, Campo, Pulsante, Schermata } from '@/components/segnaposto';
import { impostaNuovaPassword, recuperaPassword } from '@/lib/accesso/azioni';
import { validaPassword } from '@/lib/accesso/validazione';

export default function PasswordDimenticata() {
  const [email, setEmail] = useState('');
  const [codiceInviato, setCodiceInviato] = useState(false);
  const [codice, setCodice] = useState('');
  const [password, setPassword] = useState('');
  const [avviso, setAvviso] = useState<string | null>(null);

  async function inviaCodice() {
    const esito = await recuperaPassword(email);
    if (!esito.ok) return setAvviso(esito.messaggio);
    setAvviso(null);
    setCodiceInviato(true);
  }

  async function salva() {
    const problema = validaPassword(password);
    if (problema) return setAvviso(problema);
    const esito = await impostaNuovaPassword(email, codice, password);
    if (!esito.ok) return setAvviso(esito.messaggio);
    router.replace('/profilo');
  }

  return (
    <Schermata titolo="Nuova password">
      <Campo
        etichetta="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
      />
      {codiceInviato ? (
        <>
          <Campo
            etichetta="Codice ricevuto per email"
            value={codice}
            onChangeText={setCodice}
            keyboardType="number-pad"
            maxLength={6}
          />
          <Campo
            etichetta="Nuova password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
          />
          <Avviso testo={avviso} />
          <Pulsante testo="Salva la nuova password" onPress={salva} />
        </>
      ) : (
        <>
          <Avviso testo={avviso} />
          <Pulsante testo="Inviami il codice" onPress={inviaCodice} />
        </>
      )}
    </Schermata>
  );
}
