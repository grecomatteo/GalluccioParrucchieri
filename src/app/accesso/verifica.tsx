// Il codice dello staff, prima del gestionale (T6-12). Chi ha un telefono collegato scrive il
// codice; chi non lo ha, dove il codice è obbligatorio, collega il telefono qui. Ci portano
// l'accesso appena fatto (src/lib/navigazione/dopo-accesso.ts) e le guardie dei ruoli, anche se
// l'obbligo si accende con l'app aperta. È la prima della pila: "indietro" non la salta, si esce.
import { Redirect, Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { ErroreSezione } from '@/components/errore-sezione';
import { SchermataModulo } from '@/components/modulo';
import { AttivaCodice } from '@/components/secondo-fattore/attivazione';
import { RichiestaCodice } from '@/components/secondo-fattore/richiesta';
import { GruppoSkeleton, Skeleton, SkeletonTitolo } from '@/components/skeleton';
import { TitoloPagina } from '@/components/titolo-pagina';
import {
  codiceGiaScritto,
  rinnovaSessione,
  serveCodice,
  telefoniDi,
} from '@/lib/accesso/secondo-fattore';
import { clientDati } from '@/lib/dati/client';
import { useEsciDallAccesso } from '@/lib/navigazione/dopo-accesso';
import { metadatiNascosti } from '@/lib/navigazione/metadati';
import { esciDalDispositivo } from '@/lib/profilo/azioni';
import { chiaviRuolo, useRuolo } from '@/lib/ruolo';
import { SessioneFinita } from '@/lib/ruolo/guardie';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';
import { tema } from '@/theme';

// Nell'HTML statico: titolo e niente motori di ricerca (src/lib/navigazione/metadati.ts).
export function generateMetadata() {
  return metadatiNascosti('Codice di accesso');
}

export default function Verifica() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: 'Codice di accesso' }} />
      <TitoloPagina titolo="Codice di accesso" />
      <Contenuto />
    </>
  );
}

type Modo = 'richiesta' | 'attiva';

function Contenuto() {
  const ruolo = useRuolo();
  const { sessione } = useSessione();
  const esciDallAccesso = useEsciDallAccesso();
  const [eraDentro, setEraDentro] = useState(false);
  const [inUscita, setInUscita] = useState(false);
  // Il database chiede il codice a chi l'aveva già scritto: il telefono usato per entrare è stato
  // tolto da un altro dispositivo. La sessione salvata non lo sa e chiederebbe il codice di quello:
  // prima si rinnova.
  const [daRinnovare, setDaRinnovare] = useState(false);
  if (ruolo.stato === 'codice' && !eraDentro) {
    setEraDentro(true);
    if (sessione && codiceGiaScritto(sessione)) setDaRinnovare(true);
  }
  useEffect(() => {
    if (!daRinnovare) return;
    void rinnovaSessione().finally(() => setDaRinnovare(false));
  }, [daRinnovare]);

  // Quale delle due schermate. Appena il codice è giusto la sessione cambia, e la schermata deve
  // restare la stessa finché non si va via.
  const telefoni = telefoniDi(sessione);
  const [modo, setModo] = useState<Modo | null>(null);
  const adesso: Modo =
    telefoni.length === 0 ? 'attiva' : serveCodice(sessione) ? 'richiesta' : (modo ?? 'richiesta');
  if (ruolo.stato === 'codice' && !daRinnovare && adesso !== modo) setModo(adesso);

  const id = sessione?.user.id;
  const inAndata = useRef<Promise<void> | null>(null);
  const avanti = useCallback((): Promise<void> => {
    inAndata.current ??= (async () => {
      // Il ruolo letto prima del codice diceva "niente": si butta, non si aspetta che scada.
      if (id) await clientDati.resetQueries({ queryKey: chiaviRuolo.ruolo(id) });
      await esciDallAccesso();
      inAndata.current = null;
    })();
    return inAndata.current;
  }, [id, esciDallAccesso]);

  // Il codice non serve più: appena scritto qui, in un'altra scheda del browser, o accesso tolto.
  const nonServe = eraDentro && (ruolo.stato === 'staff' || ruolo.stato === 'cliente');
  useEffect(() => {
    if (nonServe) void avanti();
  }, [nonServe, avanti]);

  async function esci() {
    setInUscita(true);
    await esciDalDispositivo(supabase());
    setInUscita(false);
  }

  if (ruolo.stato === 'visitatore') {
    return eraDentro ? <SessioneFinita /> : <Redirect href="/accesso" />;
  }
  if (daRinnovare) return <Attesa />;
  if (!eraDentro) {
    if (ruolo.stato === 'attesa') return <Attesa />;
    if (ruolo.stato === 'errore') {
      return (
        <SchermataModulo>
          <ErroreSezione onRiprova={ruolo.riprova} testID="errore-ruolo" />
        </SchermataModulo>
      );
    }
    // Indirizzo aperto a mano, senza niente da chiedere.
    if (ruolo.stato !== 'codice') return <Redirect href="/" />;
  }

  const altraAzione = { titolo: 'Esci', onPress: () => void esci(), inCaricamento: inUscita };
  return adesso === 'richiesta' ? (
    <RichiestaCodice telefoni={telefoni} onSuperato={avanti} altraAzione={altraAzione} />
  ) : (
    <AttivaCodice
      titolo="Serve un codice."
      spiegazione="Da qui si vedono i dati di tutti i clienti. Per questo chi lavora in salone, oltre alla password, scrive un codice che trova solo sul suo telefono. Il telefono si collega una volta sola."
      onCollegato={avanti}
      altraAzione={altraAzione}
    />
  );
}

function Attesa() {
  return (
    <SchermataModulo soloTesto>
      <GruppoSkeleton etichetta="Caricamento">
        <View style={{ gap: tema.spazio.m }} testID="attesa-codice">
          <SkeletonTitolo livello="l" larghezza="70%" />
          <Skeleton altezza={tema.spazio.l} />
          <Skeleton altezza={tema.misura.campo} raggio="controllo" />
        </View>
      </GruppoSkeleton>
    </SchermataModulo>
  );
}
