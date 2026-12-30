// Registrazione con email: nome, cognome, email, password, data di nascita (non obbligatoria),
// informativa e termini, consenso facoltativo per offerte e sorprese. Poi il codice arrivato per email.
// Gli errori stanno sotto ogni campo; il pulsante resta attivo e al tocco porta al primo errore.
import { Link, router, Stack } from 'expo-router';
import { useEffect, useId, useRef, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Campo, completamentoDataNascita, type RiferimentoCampo } from '@/components/campo';
import { Casella, latoCasella } from '@/components/casella';
import { ErroreCampo } from '@/components/errore-campo';
import { Intestazione } from '@/components/intestazione';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { Testata } from '@/components/testata';
import { Testo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { nuovaProva, registrati } from '@/lib/accesso/azioni';
import {
  dimenticaEmailPassata,
  emailPassataAllaRegistrazione,
  ricordaEmail,
} from '@/lib/accesso/email-in-attesa';
import {
  formattaData,
  validaRegistrazione,
  type CampoRegistrazione,
  type DatiRegistrazioneGrezzi,
} from '@/lib/accesso/validazione';
import { testoRegistrazione } from '@/lib/consensi/testi';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { metadatiNascosti } from '@/lib/navigazione/metadati';
import { tema } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

const vuota: DatiRegistrazioneGrezzi = {
  nome: '',
  cognome: '',
  email: '',
  password: '',
  dataNascita: '',
  accettaTermini: false,
  consensoPromozioni: false,
};

/** Campi di testo nell'ordine dello schermo: il primo con un errore riceve il fuoco. */
const ordineCampi = ['nome', 'cognome', 'email', 'password', 'dataNascita'] as const;

// Nell'HTML statico: titolo e niente motori di ricerca (src/lib/navigazione/metadati.ts).
export function generateMetadata() {
  return metadatiNascosti('Nuovo account');
}

export default function Registrazione() {
  // Con il testo molto grande nome e cognome stanno uno sotto l'altro.
  const inColonna = useInColonna();
  // L'email già scritta in "Accedi con l'email", se c'era: si usa una volta sola.
  const [dati, setDati] = useState(() => ({ ...vuota, email: emailPassataAllaRegistrazione() }));
  useEffect(() => dimenticaEmailPassata(), []);
  const [errori, setErrori] = useState<Partial<Record<CampoRegistrazione, string>>>({});
  const [errore, setErrore] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);
  const rifNome = useRef<RiferimentoCampo>(null);
  const rifCognome = useRef<RiferimentoCampo>(null);
  const rifEmail = useRef<RiferimentoCampo>(null);
  const rifPassword = useRef<RiferimentoCampo>(null);
  const rifData = useRef<RiferimentoCampo>(null);
  const idErroreTermini = useId();

  function cambia<K extends CampoRegistrazione>(campo: K) {
    return (valore: DatiRegistrazioneGrezzi[K]) => {
      setDati((prima) => ({ ...prima, [campo]: valore }));
      // L'errore di un campo sparisce appena lo si corregge, non al prossimo invio.
      setErrori((prima) => (prima[campo] ? { ...prima, [campo]: undefined } : prima));
    };
  }

  async function invia() {
    if (inCorso) return;
    setErrore(null);
    const esito = validaRegistrazione(dati);
    setErrori(esito.errori);
    if (!esito.dati) {
      const primo = ordineCampi.find((campo) => esito.errori[campo]);
      const campi = {
        nome: rifNome,
        cognome: rifCognome,
        email: rifEmail,
        password: rifPassword,
        dataNascita: rifData,
      };
      if (primo) campi[primo].current?.focus();
      return;
    }
    setInCorso(true);
    const prova = nuovaProva();
    const risposta = await registrati({ ...esito.dati, prova });
    setInCorso(false);
    if (!risposta.ok) return setErrore(risposta.messaggio);
    const { email, password, nome, cognome, dataNascita, consensoPromozioni } = esito.dati;
    ricordaEmail(email, {
      password,
      prova,
      profilo: { nome, cognome, dataNascita, consensoPromozioni },
    });
    router.push('/accesso/codice');
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: 'Nuovo account' }} />
      <TitoloPagina titolo="Nuovo account" />
      <SchermataModulo
        conTestata
        messaggio={errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
        piede={<Pulsante titolo="Crea account" onPress={invia} inCaricamento={inCorso} />}
      >
        <Testata onIndietro={() => tornaIndietro('/accesso/email')} />
        <Intestazione titolo="Crea il tuo account." livello="l" />
        <View style={{ flexDirection: inColonna ? 'column' : 'row', gap: tema.spazio.s }}>
          <View style={{ flex: inColonna ? undefined : 1 }}>
            <Campo
              ref={rifNome}
              etichetta="Nome"
              value={dati.nome}
              onChangeText={cambia('nome')}
              errore={errori.nome}
              autoComplete="given-name"
              textContentType="givenName"
              autoCapitalize="words"
              returnKeyType="next"
              onSubmitEditing={() => rifCognome.current?.focus()}
              submitBehavior="submit"
            />
          </View>
          <View style={{ flex: inColonna ? undefined : 1 }}>
            <Campo
              ref={rifCognome}
              etichetta="Cognome"
              value={dati.cognome}
              onChangeText={cambia('cognome')}
              errore={errori.cognome}
              autoComplete="family-name"
              textContentType="familyName"
              autoCapitalize="words"
              returnKeyType="next"
              onSubmitEditing={() => rifEmail.current?.focus()}
              submitBehavior="submit"
            />
          </View>
        </View>
        <Campo
          ref={rifEmail}
          etichetta="Email"
          icona="email"
          value={dati.email}
          onChangeText={cambia('email')}
          errore={errori.email}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          keyboardType="email-address"
          returnKeyType="next"
          onSubmitEditing={() => rifPassword.current?.focus()}
          submitBehavior="submit"
        />
        <Campo
          ref={rifPassword}
          etichetta="Password"
          icona="lucchetto"
          password
          value={dati.password}
          onChangeText={cambia('password')}
          errore={errori.password}
          aiuto="Almeno 8 caratteri, con lettere e numeri."
          autoComplete="new-password"
          textContentType="newPassword"
          passwordRules="minlength: 8; required: lower; required: digit;"
          returnKeyType="next"
          onSubmitEditing={() => rifData.current?.focus()}
          submitBehavior="submit"
        />
        <Campo
          ref={rifData}
          etichetta="Data di nascita"
          icona="data"
          placeholder="GG/MM/AAAA"
          value={dati.dataNascita}
          onChangeText={(testo) => cambia('dataNascita')(formattaData(testo))}
          errore={errori.dataNascita}
          autoComplete={completamentoDataNascita}
          keyboardType="number-pad"
          maxLength={10}
          returnKeyType="done"
        />
        <View style={{ gap: tema.spazio.xs }}>
          <Casella
            etichetta="Accetto i termini."
            selezionata={dati.accettaTermini}
            onCambia={cambia('accettaTermini')}
            idErrore={errori.accettaTermini ? idErroreTermini : undefined}
          />
          {/* Si accettano solo i termini: l'informativa si mostra (GDPR, art. 13). I testi si aprono
              da qui prima di spuntare (pagine pubbliche). */}
          <Testo stile="secondario" style={{ paddingLeft: latoCasella + tema.spazio.s }}>
            Leggi i{' '}
            <Link href="/termini" style={stileCollegamento}>
              termini
            </Link>
            . Come usiamo i tuoi dati è scritto nell’
            <Link href="/informativa" style={stileCollegamento}>
              informativa
            </Link>
            .
          </Testo>
          {errori.accettaTermini ? (
            <ErroreCampo nativeID={idErroreTermini}>{errori.accettaTermini}</ErroreCampo>
          ) : null}
        </View>
        {/* Consenso facoltativo e separato, mai spuntato in partenza (decisione F1-12). */}
        <View style={{ gap: tema.spazio.xs }}>
          <Casella
            etichetta={testoRegistrazione.casella}
            selezionata={dati.consensoPromozioni}
            onCambia={cambia('consensoPromozioni')}
          />
          {/* Che si può smettere si dice prima del sì (GDPR, art. 7.3): fa parte del testo accettato. */}
          <Testo stile="secondario" style={{ paddingLeft: latoCasella + tema.spazio.s }}>
            {testoRegistrazione.nota}
          </Testo>
        </View>
      </SchermataModulo>
    </>
  );
}

const stileCollegamento = { color: tema.colori.testo, textDecorationLine: 'underline' } as const;
