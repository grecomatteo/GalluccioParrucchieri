// Codice a 6 cifre arrivato per email dopo la registrazione (o un accesso con l'email non ancora
// confermata). L'email arriva in memoria (email-in-attesa.ts), non nell'indirizzo della pagina.
// Incolla e completamento automatico dal sistema li gestisce CampoCodice; a sei cifre si conferma
// da solo. "Invia di nuovo" si accende dopo 60 secondi, come il limite del server.
// Dopo il codice c'è un secondo passo, invisibile se va bene: la password torna sull'account
// (`completaRegistrazione`, T5-13). Se la rete cade lì in mezzo si riprova solo quello.
// Se invece si perde la risposta alla conferma, il codice è già usato e l'account non ha password:
// al tentativo dopo si propone di sceglierla da "Password dimenticata".
import { router, Stack, usePreventRemove } from 'expo-router';
import { useEffect, useState } from 'react';

import { AvvisoInLinea } from '@/components/avviso';
import { CampoCodice, cifreCodice } from '@/components/campo-codice';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { Testata } from '@/components/testata';
import { TitoloPagina } from '@/components/titolo-pagina';
import { Testo, Titolo } from '@/components/testo';
import { completaRegistrazione, confermaEmail, reinviaCodice } from '@/lib/accesso/azioni';
import { durataCodiceMinuti, useAttesa } from '@/lib/accesso/attesa';
import {
  dimenticaRegistrazione,
  emailRicordata,
  passaEmail,
  registrazioneRicordata,
} from '@/lib/accesso/email-in-attesa';
import { RigaNuovoCodice } from '@/lib/accesso/riga-nuovo-codice';
import { clientDati } from '@/lib/dati/client';
import { metadatiNascosti } from '@/lib/navigazione/metadati';
import { useEsciDallAccesso } from '@/lib/navigazione/dopo-accesso';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { chiaviProfilo } from '@/lib/profilo';
import { useSessione } from '@/lib/sessione';

// Nell'HTML statico: titolo e niente motori di ricerca (src/lib/navigazione/metadati.ts).
export function generateMetadata() {
  return metadatiNascosti('Conferma email');
}

export default function Codice() {
  const [email] = useState(emailRicordata);
  const [codice, setCodice] = useState('');
  const [errore, setErrore] = useState<string | null>(null);
  const [informazione, setInformazione] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);
  // L'indirizzo è confermato ma la password non è ancora salvata.
  const [daCompletare, setDaCompletare] = useState(false);
  const [inUscita, setInUscita] = useState(false);
  // Una conferma è rimasta senza risposta: il server può averla fatta.
  const [senzaRisposta, setSenzaRisposta] = useState(false);
  const [forseConfermata, setForseConfermata] = useState(false);
  const { rimasti, riparti } = useAttesa();
  const { sessione } = useSessione();
  const esciDallAccesso = useEsciDallAccesso();
  // Il gesto indietro da "Manca la password." riporterebbe alla registrazione, ma si è già dentro.
  const sbloccaUscita = usePreventRemove(daCompletare && !inUscita, () => void entra());

  // Pagina ricaricata dopo la conferma: l'email non c'è più ma la sessione sì, niente da rifare.
  const giaDentro = !email && !!sessione;
  useEffect(() => {
    if (giaDentro) void esciDallAccesso();
  }, [giaDentro, esciDallAccesso]);

  const indietro = () => tornaIndietro('/accesso/email');

  if (!email) {
    // Pagina ricaricata o aperta da un link: l'email non c'è più, si riparte dall'accesso.
    return (
      <>
        <Stack.Screen options={{ headerShown: false, title: 'Conferma email' }} />
        <TitoloPagina titolo="Conferma email" />
        <SchermataModulo
          conTestata
          piede={
            <Pulsante titolo="Vai all'accesso" onPress={() => router.replace('/accesso/email')} />
          }
        >
          <Testata etichetta="Conferma email" onIndietro={indietro} />
          <Titolo livello="l">Ricominciamo.</Titolo>
          <Testo stile="secondario">
            Non sappiamo più a quale email è arrivato il codice. Accedi con email e password: se
            serve, te ne mandiamo uno nuovo.
          </Testo>
        </SchermataModulo>
      </>
    );
  }

  async function conferma(valore = codice) {
    if (inCorso || valore.length !== cifreCodice) return;
    setErrore(null);
    setInformazione(null);
    setInCorso(true);
    const esito = await confermaEmail(email!, valore);
    if (esito.ok) return completa();
    setInCorso(false);
    if (esito.rete) setSenzaRisposta(true);
    if (senzaRisposta && esito.codice === 'otp_expired') return setForseConfermata(true);
    setErrore(esito.messaggio);
  }

  async function completa() {
    setErrore(null);
    setInCorso(true);
    const scritto = registrazioneRicordata();
    const esito = scritto ? await completaRegistrazione(scritto) : null;
    if (!esito || esito.ok) return entra();
    setInCorso(false);
    setDaCompletare(true);
    setErrore(esito.messaggio);
  }

  function entra() {
    setInUscita(true);
    sbloccaUscita();
    dimenticaRegistrazione();
    // Le schermate sotto possono averlo letto appena confermato il codice, prima degli ultimi salvataggi.
    void clientDati.invalidateQueries({ queryKey: chiaviProfilo.tutti });
    return esciDallAccesso();
  }

  if (daCompletare) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false, title: 'Salva la password' }} />
        <TitoloPagina titolo="Salva la password" />
        <SchermataModulo
          conTestata
          piede={
            <>
              <Pulsante titolo="Riprova" onPress={() => void completa()} inCaricamento={inCorso} />
              <Pulsante
                titolo="Continua senza"
                variante="secondario"
                onPress={() => void entra()}
                disattivato={inCorso}
              />
            </>
          }
        >
          <Testata etichetta="Conferma email" onIndietro={() => void entra()} />
          <Titolo livello="l">Manca la password.</Titolo>
          <Testo stile="secondario">
            La tua email è confermata, ma non siamo riusciti a salvare la password. Se continui
            senza, la prossima volta che accedi tocca “Password dimenticata?” per sceglierne una.
          </Testo>
          {errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
        </SchermataModulo>
      </>
    );
  }

  async function inviaDiNuovo() {
    setErrore(null);
    setInformazione(null);
    setInCorso(true);
    const esito = await reinviaCodice(email!);
    setInCorso(false);
    if (!esito.ok) return setErrore(esito.messaggio);
    setCodice('');
    riparti();
    // A un indirizzo già confermato il server risponde "fatto" senza mandare niente.
    if (senzaRisposta) return setForseConfermata(true);
    setInformazione('Ti abbiamo mandato un codice nuovo. Quello di prima non vale più.');
  }

  function scegliPassword() {
    passaEmail(email);
    dimenticaRegistrazione();
    router.replace('/accesso/password');
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: 'Conferma email' }} />
      <TitoloPagina titolo="Conferma email" />
      <SchermataModulo
        conTestata
        messaggio={
          informazione ? <AvvisoInLinea tipo="informazione">{informazione}</AvvisoInLinea> : null
        }
        piede={
          <>
            <Pulsante
              titolo="Conferma"
              onPress={() => conferma()}
              inCaricamento={inCorso}
              disattivato={codice.length !== cifreCodice}
            />
            {forseConfermata ? (
              <Pulsante
                titolo="Scegli la password"
                variante="secondario"
                onPress={scegliPassword}
                disattivato={inCorso}
              />
            ) : null}
          </>
        }
      >
        <Testata etichetta="Conferma email" onIndietro={indietro} />
        <Titolo livello="l">Controlla la mail.</Titolo>
        <Testo stile="secondario">
          Abbiamo mandato un codice di {cifreCodice} cifre a{' '}
          <Testo stile="secondario" colore="testo">
            {email}
          </Testo>
          . Vale {durataCodiceMinuti} minuti.
        </Testo>
        <CampoCodice
          valore={codice}
          onCambia={(valore) => {
            setCodice(valore);
            if (errore) setErrore(null);
          }}
          onCompleto={(valore) => void conferma(valore)}
          errore={errore}
          disattivato={inCorso}
        />
        <RigaNuovoCodice rimasti={rimasti} onInvia={inviaDiNuovo} disattivata={inCorso} />
        {forseConfermata ? (
          <AvvisoInLinea tipo="informazione">
            Forse la tua email è già confermata: prima la connessione è caduta a metà. Se non arriva
            un codice nuovo, scegli di nuovo la password ed entri da lì.
          </AvvisoInLinea>
        ) : null}
      </SchermataModulo>
    </>
  );
}
