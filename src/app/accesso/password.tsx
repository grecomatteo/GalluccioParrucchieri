// Password dimenticata: prima l'email, poi il codice arrivato per email e la nuova password.
// Il codice vale una volta sola: dopo averlo verificato, un nuovo tentativo salva solo la password.
// Allo staff con il codice di accesso attivo, tra i due passi si chiede anche quello.
import { router, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { Campo, type RiferimentoCampo } from '@/components/campo';
import { CampoCodice, cifreCodice } from '@/components/campo-codice';
import { Intestazione } from '@/components/intestazione';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { RichiestaCodice } from '@/components/secondo-fattore/richiesta';
import { Testata } from '@/components/testata';
import { Testo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { durataCodiceMinuti, useAttesa } from '@/lib/accesso/attesa';
import { cambiaPassword, recuperaPassword, verificaCodiceRecupero } from '@/lib/accesso/azioni';
import {
  dimenticaEmailPassata,
  emailPassataAllaRegistrazione,
} from '@/lib/accesso/email-in-attesa';
import { RigaNuovoCodice } from '@/lib/accesso/riga-nuovo-codice';
import { telefoniDaChiedere, type TelefonoDeiCodici } from '@/lib/accesso/secondo-fattore';
import { accessoDopoLaFine } from '@/lib/accesso/uscita';
import { validaEmail, validaPassword } from '@/lib/accesso/validazione';
import { useEsciDallAccesso } from '@/lib/navigazione/dopo-accesso';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { metadatiNascosti } from '@/lib/navigazione/metadati';

// Nell'HTML statico: titolo e niente motori di ricerca (src/lib/navigazione/metadati.ts).
export function generateMetadata() {
  return metadatiNascosti('Password dimenticata');
}

export default function PasswordDimenticata() {
  // L'email arriva dal codice della registrazione, se si viene da lì: si usa una volta sola.
  const [email, setEmail] = useState(emailPassataAllaRegistrazione);
  useEffect(() => dimenticaEmailPassata(), []);
  const [codiceInviato, setCodiceInviato] = useState(false);
  const [codice, setCodice] = useState('');
  const [codiceVerificato, setCodiceVerificato] = useState(false);
  const [password, setPassword] = useState('');
  const [erroreEmail, setErroreEmail] = useState<string | null>(null);
  const [erroreCodice, setErroreCodice] = useState<string | null>(null);
  const [errorePassword, setErrorePassword] = useState<string | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [informazione, setInformazione] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);
  // I telefoni dei codici, quando prima di salvare serve anche quello (solo lo staff).
  const [telefoni, setTelefoni] = useState<TelefonoDeiCodici[] | null>(null);
  const { rimasti, riparti } = useAttesa();
  const esciDallAccesso = useEsciDallAccesso();
  const campoPassword = useRef<RiferimentoCampo>(null);

  function azzeraMessaggi() {
    setErrore(null);
    setInformazione(null);
  }

  async function inviaCodice() {
    if (inCorso) return;
    azzeraMessaggi();
    const problema = validaEmail(email);
    setErroreEmail(problema);
    if (problema) return;
    setInCorso(true);
    const esito = await recuperaPassword(email);
    setInCorso(false);
    if (!esito.ok) return setErrore(esito.messaggio);
    setCodice('');
    riparti();
    if (codiceInviato) {
      setInformazione('Ti abbiamo mandato un codice nuovo. Quello di prima non vale più.');
    }
    setCodiceInviato(true);
  }

  function cambiaEmail() {
    azzeraMessaggi();
    setErroreCodice(null);
    setCodice('');
    setCodiceInviato(false);
  }

  async function salva() {
    if (inCorso) return;
    azzeraMessaggi();
    const codiceMancante =
      !codiceVerificato && codice.length !== cifreCodice
        ? `Scrivi il codice di ${cifreCodice} cifre che ti abbiamo mandato.`
        : null;
    const problema = validaPassword(password);
    setErroreCodice(codiceMancante);
    setErrorePassword(problema);
    if (codiceMancante) return;
    if (problema) return campoPassword.current?.focus();
    setInCorso(true);
    if (!codiceVerificato) {
      const verifica = await verificaCodiceRecupero(email, codice);
      if (!verifica.ok) {
        setInCorso(false);
        return setErroreCodice(verifica.messaggio);
      }
      setCodiceVerificato(true);
    }
    // Chi lavora in salone con il codice attivo: Auth cambia la password solo dopo quel codice.
    const collegati = await telefoniDaChiedere();
    if (collegati.length > 0) {
      setInCorso(false);
      return setTelefoni(collegati);
    }
    await salvaPassword();
  }

  async function salvaPassword() {
    setInCorso(true);
    const esito = await cambiaPassword(password);
    if (esito.ok) return esciDallAccesso();
    setTelefoni(null);
    setInCorso(false);
    setErrore(esito.messaggio);
  }

  if (telefoni) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false, title: 'Codice di accesso' }} />
        <TitoloPagina titolo="Codice di accesso" />
        <RichiestaCodice
          telefoni={telefoni}
          onSuperato={salvaPassword}
          onUscito={() => router.replace(accessoDopoLaFine())}
          altraAzione={{ titolo: 'Torna alla password', onPress: () => setTelefoni(null) }}
        />
      </>
    );
  }

  const testata = (
    <>
      <Stack.Screen options={{ headerShown: false, title: 'Password dimenticata' }} />
      <TitoloPagina titolo="Password dimenticata" />
      <Testata onIndietro={() => tornaIndietro('/accesso/email')} />
    </>
  );
  // Mai tutti e due: ogni invio li azzera.
  const messaggio = errore ? (
    <AvvisoInLinea>{errore}</AvvisoInLinea>
  ) : informazione ? (
    <AvvisoInLinea tipo="informazione">{informazione}</AvvisoInLinea>
  ) : null;

  if (!codiceInviato) {
    return (
      <SchermataModulo
        conTestata
        messaggio={messaggio}
        piede={
          <Pulsante titolo="Mandami il codice" onPress={inviaCodice} inCaricamento={inCorso} />
        }
      >
        {testata}
        <Intestazione titolo="Password dimenticata?" livello="l" />
        <Testo stile="secondario">
          Scrivi l’email del tuo account: ti mandiamo un codice per scegliere una password nuova.
        </Testo>
        <Campo
          etichetta="Email"
          icona="email"
          value={email}
          onChangeText={(testo) => {
            setEmail(testo);
            setErroreEmail(null);
          }}
          errore={erroreEmail}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          keyboardType="email-address"
          returnKeyType="send"
          onSubmitEditing={inviaCodice}
        />
      </SchermataModulo>
    );
  }

  return (
    <SchermataModulo
      conTestata
      messaggio={messaggio}
      piede={<Pulsante titolo="Salva la nuova password" onPress={salva} inCaricamento={inCorso} />}
    >
      {testata}
      <Intestazione titolo="Nuova password." livello="l" />
      {codiceVerificato ? null : (
        <>
          <Testo stile="secondario">
            Se {email.trim()} è registrata, è arrivato un codice di {cifreCodice} cifre. Vale{' '}
            {durataCodiceMinuti} minuti.
          </Testo>
          <CampoCodice
            valore={codice}
            onCambia={(valore) => {
              setCodice(valore);
              setErroreCodice(null);
            }}
            onCompleto={() => campoPassword.current?.focus()}
            errore={erroreCodice}
            disattivato={inCorso}
          />
          <RigaNuovoCodice rimasti={rimasti} onInvia={inviaCodice} disattivata={inCorso} />
        </>
      )}
      <Campo
        ref={campoPassword}
        etichetta="Nuova password"
        icona="lucchetto"
        password
        value={password}
        onChangeText={(testo) => {
          setPassword(testo);
          setErrorePassword(null);
        }}
        errore={errorePassword}
        aiuto="Almeno 8 caratteri, con lettere e numeri."
        autoComplete="new-password"
        textContentType="newPassword"
        passwordRules="minlength: 8; required: lower; required: digit;"
        returnKeyType="done"
        onSubmitEditing={salva}
      />
      {codiceVerificato ? null : (
        <AzioneTesto titolo="Usa un’altra email" onPress={cambiaEmail} disattivata={inCorso} />
      )}
    </SchermataModulo>
  );
}
