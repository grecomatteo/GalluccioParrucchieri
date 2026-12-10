// Password dimenticata: codice via email, poi nuova password (segnaposto).
import { router } from 'expo-router';
import { useState } from 'react';

import { Avviso, Campo, Pulsante, Schermata } from '@/components/segnaposto';
import { cambiaPassword, recuperaPassword, verificaCodiceRecupero } from '@/lib/accesso/azioni';
import { validaPassword } from '@/lib/accesso/validazione';

export default function PasswordDimenticata() {
  const [email, setEmail] = useState('');
  const [codiceInviato, setCodiceInviato] = useState(false);
  const [codice, setCodice] = useState('');
  // Il codice vale una volta sola: dopo averlo verificato, un nuovo tentativo salva solo la password.
  const [codiceVerificato, setCodiceVerificato] = useState(false);
  const [password, setPassword] = useState('');
  const [avviso, setAvviso] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);

  async function inviaCodice() {
    setAvviso(null);
    setInCorso(true);
    const esito = await recuperaPassword(email);
    setInCorso(false);
    if (!esito.ok) return setAvviso(esito.messaggio);
    setCodiceInviato(true);
  }

  function cambiaEmail() {
    setAvviso(null);
    setCodice('');
    setCodiceInviato(false);
  }

  async function salva() {
    const problema = validaPassword(password);
    if (problema) return setAvviso(problema);
    setAvviso(null);
    setInCorso(true);
    if (!codiceVerificato) {
      const verifica = await verificaCodiceRecupero(email, codice);
      if (!verifica.ok) {
        setInCorso(false);
        return setAvviso(verifica.messaggio);
      }
      setCodiceVerificato(true);
    }
    const esito = await cambiaPassword(password);
    setInCorso(false);
    if (!esito.ok) return setAvviso(esito.messaggio);
    router.replace('/profilo');
  }

  return (
    <Schermata titolo="Nuova password">
      <Campo
        etichetta="Email"
        value={email}
        onChangeText={setEmail}
        editable={!codiceInviato}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
      />
      {codiceInviato ? (
        <>
          {codiceVerificato ? null : (
            <Campo
              etichetta="Codice ricevuto per email"
              value={codice}
              onChangeText={setCodice}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              maxLength={6}
            />
          )}
          <Campo
            etichetta="Nuova password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
          />
          <Avviso testo={avviso} />
          <Pulsante testo="Salva la nuova password" onPress={salva} disabilitato={inCorso} />
          {codiceVerificato ? null : (
            <Pulsante testo="Usa un'altra email" onPress={cambiaEmail} disabilitato={inCorso} />
          )}
        </>
      ) : (
        <>
          <Avviso testo={avviso} />
          <Pulsante testo="Inviami il codice" onPress={inviaCodice} disabilitato={inCorso} />
        </>
      )}
    </Schermata>
  );
}
