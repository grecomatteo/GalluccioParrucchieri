// Pagina del sito a cui porta "Non riceverne più" in fondo alle email promozionali (T5-05). Senza
// accesso, e uguale per chi è collegato: conta l'account a cui era indirizzata l'email.
// Aprirla non cambia niente e non chiama il server: i filtri antispam aprono i collegamenti da soli.
import { router, Stack } from 'expo-router';
import { useRef, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { Testata } from '@/components/testata';
import { Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { disiscrivi, gettoneDaFrammento } from '@/lib/consensi/disiscrizione';
import { clientDati } from '@/lib/dati/client';
import { metadatiNascosti } from '@/lib/navigazione/metadati';
import { chiaviProfilo } from '@/lib/profilo';
import { supabase } from '@/lib/supabase';

const titolo = 'Offerte e sorprese';

// Nell'HTML statico: titolo e niente motori di ricerca (src/lib/navigazione/metadati.ts).
export function generateMetadata() {
  return metadatiNascosti(titolo);
}

function leggiGettone(): string | null {
  return gettoneDaFrammento(Platform.OS === 'web' ? window.location.hash : '');
}

// Il collegamento dell'email apre sempre una pagina nuova: non c'è un cambio da seguire.
const nienteDaAscoltare = () => () => undefined;

export default function Disiscrizione() {
  // undefined nell'HTML statico, che non conosce la parte dopo `#`: il pulsante aspetta.
  const gettone = useSyncExternalStore<string | null | undefined>(
    nienteDaAscoltare,
    leggiGettone,
    () => undefined,
  );
  const [fatto, setFatto] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);
  // Contro il doppio tocco: lo stato di React arriva al render dopo, un ref subito.
  const occupato = useRef(false);

  async function smetti() {
    if (occupato.current || !gettone) return;
    occupato.current = true;
    setErrore(null);
    setInCorso(true);
    const esito = await disiscrivi(supabase, gettone);
    setInCorso(false);
    occupato.current = false;
    if (!esito.ok) return setErrore(esito.messaggio);
    setFatto(true);
    // Se è collegato lo stesso account, gli interruttori del profilo si rileggono.
    void clientDati.invalidateQueries({ queryKey: chiaviProfilo.tutti });
  }

  const vista = fatto ? 'fatto' : gettone === null ? 'senza' : 'chiede';
  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: titolo }} />
      <TitoloPagina titolo={titolo} />
      <SchermataModulo
        conTestata
        piede={
          vista === 'chiede' ? (
            <Pulsante
              titolo={errore ? 'Riprova' : 'Non riceverne più'}
              onPress={() => void smetti()}
              inCaricamento={inCorso}
              disattivato={!gettone}
            />
          ) : vista === 'senza' ? (
            <Pulsante
              titolo="Apri le notifiche"
              onPress={() => router.replace('/profilo/notifiche')}
            />
          ) : (
            <Pulsante titolo="Vai alla Home" onPress={() => router.replace('/')} />
          )
        }
      >
        <Testata etichetta="Notifiche" onIndietro={() => router.replace('/')} />
        {vista === 'chiede' ? (
          <>
            <Titolo livello="l">Vuoi smettere?</Titolo>
            <Testo stile="secondario">
              Il salone non ti manderà più offerte e sorprese, né per email né sul telefono. I
              messaggi sui tuoi appuntamenti continuano ad arrivare.
            </Testo>
            {errore ? (
              <AvvisoInLinea>
                {`${errore} Puoi farlo anche dal profilo: in “Notifiche” spegni “Offerte e sorprese”.`}
              </AvvisoInLinea>
            ) : null}
          </>
        ) : vista === 'senza' ? (
          <>
            <Titolo livello="l">Collegamento incompleto.</Titolo>
            <Testo stile="secondario">
              Riaprilo dall&apos;email che hai ricevuto. Oppure entra nel tuo profilo: in
              “Notifiche” spegni “Offerte e sorprese”.
            </Testo>
          </>
        ) : (
          <>
            <Titolo livello="l">Fatto.</Titolo>
            {/* Un avviso, così lo screen reader dice che è fatta. */}
            <AvvisoInLinea tipo="informazione">
              Non riceverai più offerte e sorprese, nemmeno sul telefono. I messaggi sui tuoi
              appuntamenti continuano ad arrivare.
            </AvvisoInLinea>
          </>
        )}
      </SchermataModulo>
    </>
  );
}
