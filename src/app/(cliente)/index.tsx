// Home: aperta a tutti. Il cliente collegato vede il saluto e il prossimo appuntamento; il
// visitatore la presentazione pubblica del salone (SW-02). Ogni sezione ha il suo skeleton e il
// suo errore con "Riprova"; trascinando in giù si ricarica tutto (docs/guida/home.md).
import { useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/errore-sezione';
import { Barbieri, BarbieriSkeleton } from '@/components/home/barbieri';
import { ContattiRapidi, ContattiRapidiSkeleton } from '@/components/home/contatti-rapidi';
import { InVetrina, NostriLavori } from '@/components/home/contenuti';
import { DatiStrutturati } from '@/components/home/dati-strutturati';
import { DoveSiamo, DoveSiamoSkeleton, Oggi } from '@/components/home/dove-siamo';
import { Piede } from '@/components/home/piede';
import { ProssimoAppuntamento } from '@/components/home/prossimo-appuntamento';
import { PresentazionePubblica, SalutoCliente } from '@/components/home/saluto';
import { Intestazione } from '@/components/intestazione';
import { Logo } from '@/components/logo';
import { Campanella } from '@/components/miei-avvisi/campanella';
import { Sezione } from '@/components/sezione';
import { useAggiornamento, useLetturaLenta } from '@/lib/dati/lettura-lenta';
import { useSenzaRete } from '@/lib/dati/rete';
import { useMieiAvvisi } from '@/lib/miei-avvisi';
import { ColonnaCliente } from '@/lib/navigazione/colonna-cliente';
import { useMenuInAlto } from '@/lib/navigazione/menu-cliente';
import { useProfilo } from '@/lib/profilo';
import { chiudiAvvisoHome, useAvvisoHome } from '@/lib/profilo/avviso-home';
import {
  metadatiHome,
  useBarbieri,
  useContenutiHome,
  useProssimoAppuntamento,
  useSalone,
} from '@/lib/salone';
import { useSessione } from '@/lib/sessione';
import { tema, useLarghezza } from '@/theme';

export function generateMetadata() {
  return metadatiHome();
}

export default function Home() {
  const { sessione, caricamento } = useSessione();
  // "Account eliminato" dopo l'eliminazione dal profilo; con un nuovo accesso non serve più.
  const avvisoHome = useAvvisoHome();
  useEffect(() => {
    if (sessione) chiudiAvvisoHome();
  }, [sessione]);
  const inAlto = useMenuInAlto();
  const larga = useLarghezza() === 'larga';
  const salone = useSalone();
  const barbieri = useBarbieri();
  const contenuti = useContenutiHome();
  const appuntamento = useProssimoAppuntamento();
  const profilo = useProfilo();
  const rileggiAvvisi = useMieiAvvisi().refetch;

  // Sul sito l'HTML statico (quello che legge Google) è la pagina pubblica: la sessione salvata si
  // conosce solo dopo. Sull'app, mentre la si legge, c'è lo skeleton del saluto.
  const visitatore = !sessione && (!caricamento || Platform.OS === 'web');

  // Senza rete una rilettura fallita lascia sullo schermo i dati che ci sono (anche la copia sul
  // telefono) e lo dice; l'errore con "Riprova" solo dove un dato manca del tutto.
  const saloneMancante = salone.isError && !salone.data;
  // Non si è letto proprio niente: un messaggio solo, invece dello stesso in ogni sezione.
  const mancaTutto =
    saloneMancante && barbieri.isError && !barbieri.data && contenuti.isError && !contenuti.data;
  // Sul sito lo dice anche il browser, senza aspettare una rilettura (report di prova 0.3.0, P2).
  const senzaRete = useSenzaRete();
  const lenta = useLetturaLenta(
    salone.isFetching || (Boolean(sessione) && appuntamento.isFetching),
  );
  const nonAggiornati =
    ((senzaRete || lenta) && Boolean(salone.data)) ||
    salone.isRefetchError ||
    barbieri.isRefetchError ||
    contenuti.isRefetchError ||
    (Boolean(sessione) && (appuntamento.isRefetchError || profilo.isRefetchError));

  // Tornando sulla Home il prossimo appuntamento si rilegge sempre, anche se ha meno di 5 minuti:
  // il salone può averlo spostato, e senza rete la rilettura fallita fa comparire l'avviso anche
  // sul telefono, dove nessuno dice all'app se la rete c'è. I dati di prima restano in vista.
  const inVista = useIsFocused();
  const eraInVista = useRef(inVista);
  const collegato = Boolean(sessione);
  const rileggiAppuntamento = appuntamento.refetch;
  useEffect(() => {
    const ritorno = inVista && !eraInVista.current;
    eraInVista.current = inVista;
    if (ritorno && collegato) void rileggiAppuntamento({ cancelRefetch: false });
  }, [inVista, collegato, rileggiAppuntamento]);

  const aggiornamento = useAggiornamento(() => [
    salone.refetch(),
    barbieri.refetch(),
    contenuti.refetch(),
    ...(sessione ? [appuntamento.refetch(), profilo.refetch(), rileggiAvvisi()] : []),
  ]);

  const testata = inAlto ? null : (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Logo posto="intestazioneHome" arrivoApertura />
      {/* A destra, senza spostare il logo dal centro. */}
      {sessione ? (
        <View style={{ position: 'absolute', right: 0 }}>
          <Campanella />
        </View>
      ) : null}
    </View>
  );

  const inCima = visitatore ? (
    <PresentazionePubblica />
  ) : (
    <View style={{ gap: tema.spazio.l }}>
      <SalutoCliente
        nome={
          !sessione
            ? undefined
            : profilo.isError && profilo.data === undefined
              ? null
              : profilo.data === undefined
                ? undefined
                : (profilo.data?.nome ?? null)
        }
        fuso={saloneMancante ? null : salone.data?.fuso}
      />
      {sessione ? (
        <ProssimoAppuntamento
          appuntamento={appuntamento.data}
          fuso={salone.data?.fuso}
          contatti={salone.data?.contatti ?? null}
          // Senza i dati del salone non si sa il fuso: l'ora sarebbe quella del telefono.
          errore={
            (appuntamento.isError && appuntamento.data === undefined) ||
            (saloneMancante && Boolean(appuntamento.data))
          }
          onRiprova={() => {
            void appuntamento.refetch();
            if (saloneMancante) void salone.refetch();
          }}
        />
      ) : null}
    </View>
  );

  const avviso = avvisoHome ? (
    <AvvisoInLinea tipo="informazione">{avvisoHome}</AvvisoInLinea>
  ) : null;

  if (mancaTutto) {
    return (
      <ColonnaCliente sezioni={visitatore ? 'pubblica' : 'cliente'} testID="home">
        {avviso}
        {testata}
        {visitatore ? (
          <PresentazionePubblica />
        ) : (
          <Intestazione titolo="La pagina non si carica." livello="l" />
        )}
        <ErroreSezione onRiprova={aggiornamento.onAggiorna} testID="errore-home" />
        <Piede contatti={undefined} />
      </ColonnaCliente>
    );
  }

  const contatti = saloneMancante ? (
    <ErroreSezione onRiprova={() => void salone.refetch()} testID="errore-salone" />
  ) : salone.data ? (
    <ContattiRapidi contatti={salone.data.contatti} />
  ) : (
    <ContattiRapidiSkeleton />
  );

  return (
    <ColonnaCliente
      aggiorna={aggiornamento}
      sezioni={visitatore ? 'pubblica' : 'cliente'}
      testID="home"
    >
      <DatiStrutturati salone={salone.data} />
      {avviso}
      {nonAggiornati ? (
        <AvvisoInLinea tipo="informazione">
          Dati non aggiornati: controlla la connessione.
        </AvvisoInLinea>
      ) : null}
      {testata}

      {larga ? (
        <View style={{ flexDirection: 'row', gap: tema.spazio.xxl, alignItems: 'flex-end' }}>
          {/* Il titolo grande del visitatore parte subito sotto la barra in alto: un po' d'aria sopra
              (senza occhiello, il primo segno della pagina è il titolo stesso). */}
          <View style={{ flex: 7, paddingTop: visitatore ? tema.spazio.l : 0 }}>{inCima}</View>
          <View style={{ flex: 5, gap: tema.spazio.s }}>
            {contatti}
            {salone.data ? <Oggi salone={salone.data} /> : null}
          </View>
        </View>
      ) : (
        <>
          {inCima}
          {contatti}
        </>
      )}

      {barbieri.isError && !barbieri.data ? (
        <Sezione titolo="I barbieri">
          <ErroreSezione onRiprova={() => void barbieri.refetch()} testID="errore-barbieri" />
        </Sezione>
      ) : !barbieri.data ? (
        <Sezione titolo="I barbieri">
          <BarbieriSkeleton />
        </Sezione>
      ) : barbieri.data.length > 0 ? (
        <Sezione titolo="I barbieri">
          <Barbieri barbieri={barbieri.data} />
        </Sezione>
      ) : null}

      {/* Una lettura sola per le due sezioni: se fallisce lo dice una volta, e il resto resta. */}
      {contenuti.isError && !contenuti.data ? (
        <Sezione titolo="I nostri lavori">
          <ErroreSezione onRiprova={() => void contenuti.refetch()} testID="errore-contenuti" />
        </Sezione>
      ) : (
        <>
          <NostriLavori lavori={contenuti.data?.lavori} fuso={salone.data?.fuso ?? null} />
          <InVetrina prodotti={contenuti.data?.prodotti} />
        </>
      )}

      {saloneMancante ? null : salone.data ? (
        <DoveSiamo salone={salone.data} />
      ) : (
        <DoveSiamoSkeleton />
      )}

      <Piede contatti={salone.data?.contatti} />
    </ColonnaCliente>
  );
}
