// Codice a 6 cifre arrivato per email dopo la registrazione (o un accesso con l'email non ancora
// confermata). L'email arriva in memoria (email-in-attesa.ts), non nell'indirizzo della pagina.
// Incolla e completamento automatico dal sistema li gestisce CampoCodice; a sei cifre si conferma
// da solo. "Invia di nuovo" si accende dopo 60 secondi, come il limite del server.
import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { AvvisoInLinea } from '@/components/avviso';
import { CampoCodice, cifreCodice } from '@/components/campo-codice';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { Testata } from '@/components/testata';
import { TitoloPagina } from '@/components/titolo-pagina';
import { Testo, Titolo } from '@/components/testo';
import { confermaEmail, reinviaCodice } from '@/lib/accesso/azioni';
import { durataCodiceMinuti, useAttesa } from '@/lib/accesso/attesa';
import { emailRicordata } from '@/lib/accesso/email-in-attesa';
import { RigaNuovoCodice } from '@/lib/accesso/riga-nuovo-codice';
import { metadatiNascosti } from '@/lib/navigazione/metadati';
import { useEsciDallAccesso } from '@/lib/navigazione/dopo-accesso';
import { tornaIndietro } from '@/lib/navigazione/indietro';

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
  const { rimasti, riparti } = useAttesa();
  const esciDallAccesso = useEsciDallAccesso();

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
    if (esito.ok) return esciDallAccesso();
    setInCorso(false);
    setErrore(esito.messaggio);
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
    setInformazione('Ti abbiamo mandato un codice nuovo. Quello di prima non vale più.');
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: 'Conferma email' }} />
      <TitoloPagina titolo="Conferma email" />
      <SchermataModulo
        conTestata
        piede={
          <Pulsante
            titolo="Conferma"
            onPress={() => conferma()}
            inCaricamento={inCorso}
            disattivato={codice.length !== cifreCodice}
          />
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
        {informazione ? <AvvisoInLinea tipo="informazione">{informazione}</AvvisoInLinea> : null}
      </SchermataModulo>
    </>
  );
}
