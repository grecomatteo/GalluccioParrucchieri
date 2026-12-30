// Accesso con email e password. Con l'email non ancora confermata manda un codice nuovo e passa
// alla schermata del codice.
import { router, Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { Keyboard } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { Campo, type RiferimentoCampo } from '@/components/campo';
import { Intestazione } from '@/components/intestazione';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { Testata } from '@/components/testata';
import { TitoloPagina } from '@/components/titolo-pagina';
import { accedi, reinviaCodice } from '@/lib/accesso/azioni';
import { passaEmail, ricordaEmail } from '@/lib/accesso/email-in-attesa';
import { useEsciDallAccesso } from '@/lib/navigazione/dopo-accesso';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { metadatiNascosti } from '@/lib/navigazione/metadati';

// Nell'HTML statico: titolo e niente motori di ricerca (src/lib/navigazione/metadati.ts).
export function generateMetadata() {
  return metadatiNascosti('Accedi con l’email');
}

export default function AccessoEmail() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errore, setErrore] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);
  const esciDallAccesso = useEsciDallAccesso();
  const campoPassword = useRef<RiferimentoCampo>(null);

  async function invia() {
    if (inCorso) return;
    setErrore(null);
    setInCorso(true);
    // Se resta aperta, su iPhone ricompare un attimo mentre l'accesso si chiude (0.3.0-P25).
    Keyboard.dismiss();
    const esito = await accedi(email, password);
    if (esito.ok) return esciDallAccesso();
    // Email non ancora confermata: il codice della registrazione può essere scaduto,
    // quindi se ne manda uno nuovo e si va a inserirlo.
    if (esito.codice === 'email_not_confirmed') {
      const invio = await reinviaCodice(email);
      setInCorso(false);
      // Un codice partito meno di un minuto fa (limite del server) vale ancora: si va a inserirlo.
      if (!invio.ok && invio.codice !== 'over_email_send_rate_limit') {
        return setErrore(invio.messaggio);
      }
      ricordaEmail(email, { password, prova: null, profilo: null });
      return router.push('/accesso/codice');
    }
    setInCorso(false);
    setErrore(esito.messaggio);
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: 'Accedi con l’email' }} />
      <TitoloPagina titolo="Accedi con l’email" />
      <SchermataModulo
        conTestata
        messaggio={errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
        piede={
          <>
            <Pulsante titolo="Accedi" onPress={invia} inCaricamento={inCorso} />
            <Pulsante
              titolo="Crea un account"
              variante="secondario"
              onPress={() => {
                passaEmail(email);
                router.push('/accesso/registrazione');
              }}
              disattivato={inCorso}
            />
          </>
        }
      >
        <Testata onIndietro={() => tornaIndietro('/accesso')} />
        <Intestazione titolo="Accedi." livello="l" />
        <Campo
          etichetta="Email"
          icona="email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          keyboardType="email-address"
          returnKeyType="next"
          onSubmitEditing={() => campoPassword.current?.focus()}
          submitBehavior="submit"
        />
        <Campo
          ref={campoPassword}
          etichetta="Password"
          icona="lucchetto"
          password
          value={password}
          onChangeText={setPassword}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={invia}
        />
        <AzioneTesto
          titolo="Password dimenticata?"
          onPress={() => router.push('/accesso/password')}
          disattivata={inCorso}
          aFilo="destra"
          style={{ alignSelf: 'flex-end' }}
        />
      </SchermataModulo>
    </>
  );
}
