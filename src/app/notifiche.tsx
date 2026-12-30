// "Ti avvisiamo noi": dopo il primo accesso, prima della scheda di ritorno, una volta per
// installazione (schermata 5 delle anteprime). Solo "Attiva le notifiche" apre la richiesta del
// sistema; "Non ora" (e il tasto indietro di Android) va avanti senza chiedere nulla: l'app funziona
// anche senza notifiche (App Store 4.5.4, Android 13 `POST_NOTIFICATIONS`). Sul sito non c'è.
import { Redirect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, View } from 'react-native';

import { AzioneTesto } from '@/components/azione-testo';
import { Icona } from '@/components/icona';
import { Intestazione } from '@/components/intestazione';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { RigaDiElenco } from '@/components/riga';
import { Testo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { useEsciDallAccesso } from '@/lib/navigazione/dopo-accesso';
import { metadatiNascosti } from '@/lib/navigazione/metadati';
import { memoriaNotifiche } from '@/lib/notifiche/memoria';
import { chiediPermesso, registraTelefono, statoPermesso } from '@/lib/notifiche/telefono';
import { dimenticaRitorno } from '@/lib/ritorno';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiNascosti('Notifiche');
}

export default function Notifiche() {
  const { sessione, caricamento } = useSessione();
  if (Platform.OS === 'web') return <Redirect href="/" />;
  if (caricamento) return <View style={{ flex: 1, backgroundColor: tema.colori.sfondo }} />;
  // Si arriva qui solo dopo un accesso: da un link diretto senza sessione non c'è niente da fare.
  if (!sessione) return <Redirect href="/" />;
  return <SpiegaNotifiche />;
}

function SpiegaNotifiche() {
  // Se il sistema ha già deciso (permesso dato o negato prima, per esempio reinstallando) non c'è
  // niente da chiedere: si va avanti senza mostrare nulla.
  const [daChiedere, setDaChiedere] = useState<boolean | null>(null);
  const uscito = useRef(false);
  const esciDallAccesso = useEsciDallAccesso();

  const avanti = useCallback(() => {
    if (uscito.current) return;
    uscito.current = true;
    memoriaNotifiche.ricordaSpiegazioneVista();
    void esciDallAccesso();
  }, [esciDallAccesso]);

  useEffect(() => {
    let attiva = true;
    void statoPermesso().then((stato) => {
      if (!attiva) return;
      if (stato === 'da_chiedere') setDaChiedere(true);
      else {
        if (stato === 'concesso') void registraTelefono(supabase());
        avanti();
      }
    });
    return () => {
      attiva = false;
    };
  }, [avanti]);

  // Il gesto indietro di iPhone (o un'altra uscita non dai pulsanti) vale "Non ora": la schermata
  // si segna come vista quando si chiude, così non ricompare a ogni accesso.
  useEffect(
    () => () => {
      if (uscito.current) return;
      uscito.current = true;
      memoriaNotifiche.ricordaSpiegazioneVista();
      // La scheda di ritorno non serve più: chi entra di nuovo riparte da dove tocca.
      dimenticaRitorno();
    },
    [],
  );

  // Il tasto indietro di Android vale "Non ora": tornare al modulo di accesso non ha senso.
  useEffect(() => {
    const sotto = BackHandler.addEventListener('hardwareBackPress', () => {
      avanti();
      return true;
    });
    return () => sotto.remove();
  }, [avanti]);

  const [inCorso, setInCorso] = useState(false);
  // Il ref ferma anche due tocchi nello stesso fotogramma, prima che lo stato si aggiorni.
  const chiedendo = useRef(false);
  async function attiva() {
    if (chiedendo.current || uscito.current) return;
    chiedendo.current = true;
    setInCorso(true);
    const stato = await chiediPermesso();
    // Il token si registra in sottofondo: la schermata non aspetta la rete.
    if (stato === 'concesso') void registraTelefono(supabase());
    avanti();
  }

  if (daChiedere !== true) {
    // Il controllo dura un attimo: lo stesso fondo, senza lampi.
    return <View style={{ flex: 1, backgroundColor: tema.colori.sfondo }} />;
  }

  return (
    <>
      <TitoloPagina titolo="Notifiche" />
      <SchermataModulo
        piede={
          <>
            <Pulsante
              titolo="Attiva le notifiche"
              inCaricamento={inCorso}
              onPress={() => void attiva()}
              testID="attiva-notifiche"
            />
            <AzioneTesto
              titolo="Non ora"
              disattivata={inCorso}
              onPress={avanti}
              style={{ alignSelf: 'center' }}
              testID="non-ora"
            />
          </>
        }
      >
        <View
          style={{
            width: tema.misura.avatar,
            height: tema.misura.avatar,
            borderRadius: tema.raggio.pillola,
            backgroundColor: tema.colori.oro,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icona nome="campanella" peso="bold" misura="tessera" colore="suOro" decorativa />
        </View>
        <Intestazione titolo="Ti avvisiamo noi." livello="l" />
        <View>
          <RigaDiElenco
            icona="orario"
            titolo="Promemoria"
            sottotitolo="Prima di ogni appuntamento, per non dimenticarlo."
          />
          <RigaDiElenco
            icona="data"
            titolo="Conferme e cambi"
            sottotitolo="Quando prenoti, sposti o disdici, e se il salone cambia un tuo appuntamento."
            separatore={false}
          />
        </View>
        <Testo stile="secondario">
          Se non le attivi su nessun telefono, conferme e cambi ti arrivano per email. Puoi cambiare
          idea quando vuoi dal profilo o dalle impostazioni del telefono.
        </Testo>
      </SchermataModulo>
    </>
  );
}
