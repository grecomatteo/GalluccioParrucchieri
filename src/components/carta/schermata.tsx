// La carta fedeltà del cliente (schermata 19): la carta viva, quanti timbri mancano allo sconto e
// lo storico dei tagli con "Riprenota". La carta e lo storico si leggono e sbagliano ognuno per
// conto suo: se uno non si carica, l'altro resta (docs/guida/carta.md).
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View, type ListRenderItemInfo } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { CartaViva } from '@/components/carta-fedelta/carta-viva';
import { misureCarta } from '@/components/carta-fedelta/disposizione';
import { ErroreSezione } from '@/components/errore-sezione';
import { Intestazione } from '@/components/intestazione';
import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import {
  comeRiprenotare,
  tagliFatti,
  useMieiAppuntamenti,
  type Appuntamento,
} from '@/lib/appuntamenti';
import {
  fraseCarta,
  frasePiena,
  scontoAppenaUsato,
  scontoMostrato,
  timbriMostrati,
  useCartaInVista,
  useCodicePremio,
  useMiaCarta,
  type Carta,
  type StatoCodice,
} from '@/lib/carta';
import { useAggiornamento, useLetturaLenta } from '@/lib/dati/lettura-lenta';
import { useSenzaRete } from '@/lib/dati/rete';
import { adessoServer } from '@/lib/orologio';
import { useProfilo } from '@/lib/profilo';
import { useSalone } from '@/lib/salone';
import { tema } from '@/theme';

import { CodiceSconto, useAnnuncioCodice } from './codice';
import { DisposizioneCarta } from './disposizione-carta';
import { QrSconto } from './qr';
import { RigaTaglio, RigaTaglioSkeleton } from './riga-taglio';

export type PropsSchermataCarta = {
  idUtente: string;
  onRiprenota: (come: { servizio: string | null; barbiere: string }) => void;
};

type Lato = 'fronte' | 'retro';
const { larga } = tema.cartaFedelta;
const titoloCarta = <Intestazione titolo="La tua carta." />;
const titoloTagli = (
  <View style={{ paddingBottom: tema.spazio.xs }}>
    <Titolo livello="s">I tuoi tagli</Titolo>
  </View>
);

export function SchermataCarta({ idUtente, onRiprenota }: PropsSchermataCarta) {
  const inVista = useIsFocused();
  const carta = useMiaCarta();
  const miei = useMieiAppuntamenti();
  const profilo = useProfilo();
  const salone = useSalone();
  const senzaRete = useSenzaRete();
  // Si aspetta solo la prima lettura, riuscita o no: una rilettura non toglie la carta di mezzo.
  const profiloLetto = profilo.isFetched || profilo.data !== undefined;
  const mostrata = useCartaInVista(idUtente, carta.data, inVista && profiloLetto);
  // Qui e non nella carta: girando il tablet la disposizione cambia e la carta si rimonta.
  const [lato, setLato] = useState<Lato>('fronte');

  // I timbri arrivano quando il salone conferma la giornata: a ogni ritorno sulla scheda si
  // rilegge, anche se sono passati meno di 5 minuti. Quello che c'è resta in vista.
  const eraInVista = useRef(inVista);
  const rileggiCarta = carta.refetch;
  const rileggiMiei = miei.refetch;
  useEffect(() => {
    const ritorno = inVista && !eraInVista.current;
    eraInVista.current = inVista;
    if (!ritorno) return;
    void rileggiCarta({ cancelRefetch: false });
    void rileggiMiei({ cancelRefetch: false });
  }, [inVista, rileggiCarta, rileggiMiei]);

  // Il codice si chiede solo con la carta girata e in vista.
  const cartaMostrata = mostrata?.carta;
  const scontoPronto = cartaMostrata?.pronti[0]?.id ?? null;
  const rileggiPerIlCodice = useCallback(
    () => rileggiCarta({ cancelRefetch: false }),
    [rileggiCarta],
  );
  const codice = useCodicePremio(
    inVista && lato === 'retro' ? scontoPronto : null,
    rileggiPerIlCodice,
  );
  useAnnuncioCodice(inVista && lato === 'retro' && scontoPronto ? codice.stato : null);

  // Usato in salone mentre il cliente lo mostra: la carta torna da sola sul fronte, e lo dice.
  const [usato, setUsato] = useState(false);
  const [prima, setPrima] = useState(cartaMostrata);
  if (cartaMostrata && cartaMostrata !== prima) {
    setPrima(cartaMostrata);
    const appenaUsato =
      lato === 'retro' && prima !== undefined && scontoAppenaUsato(prima, cartaMostrata);
    if (appenaUsato) setLato('fronte');
    // Con la carta dopo (timbri nuovi, sconto rimesso dal salone) il messaggio non è più vero.
    setUsato(appenaUsato);
  }
  if (usato && !inVista) setUsato(false);
  function gira(nuovo: Lato) {
    setUsato(false);
    setLato(nuovo);
  }

  const aggiornamento = useAggiornamento(() => [
    carta.refetch(),
    miei.refetch(),
    profilo.refetch(),
    salone.refetch(),
  ]);
  const lenta = useLetturaLenta(carta.isFetching || miei.isFetching);

  const fuso = salone.data?.fuso;
  const appuntamenti = miei.data;
  const riprenota = useCallback(
    (taglio: Appuntamento) =>
      onRiprenota(comeRiprenotare(taglio, appuntamenti ?? [], adessoServer())),
    [appuntamenti, onRiprenota],
  );
  const riga = useCallback(
    ({ item }: ListRenderItemInfo<Appuntamento>) =>
      fuso ? <RigaTaglio taglio={item} fuso={fuso} onRiprenota={riprenota} /> : null,
    [fuso, riprenota],
  );

  const senzaCarta = carta.isError && !carta.data;
  const senzaStorico = (miei.isError && !miei.data) || (salone.isError && !salone.data);
  const nonAggiornati =
    ((senzaRete || lenta) && Boolean(carta.data ?? miei.data)) ||
    carta.isRefetchError ||
    miei.isRefetchError;
  // Se non si legge niente l'errore è uno solo e "Riprova" rilegge tutto.
  const senzaNiente = senzaCarta && senzaStorico;
  const rileggiTagli = () => {
    void miei.refetch();
    if (!salone.data) void salone.refetch();
  };
  const pronti = appuntamenti !== undefined && fuso !== undefined;

  return (
    <DisposizioneCarta
      avviso={
        nonAggiornati ? (
          <AvvisoInLinea tipo="informazione">
            Dati non aggiornati: controlla la connessione.
          </AvvisoInLinea>
        ) : null
      }
      carta={(larghezza) =>
        senzaCarta ? (
          <View style={{ gap: tema.spazio.m }}>
            {titoloCarta}
            <ErroreSezione
              onRiprova={() => {
                void carta.refetch();
                if (senzaNiente) rileggiTagli();
              }}
              testID="errore-carta"
            />
          </View>
        ) : mostrata ? (
          <LaCarta
            {...mostrata}
            larghezza={larghezza}
            lato={lato}
            onGira={gira}
            codice={codice.stato}
            onRiprovaCodice={codice.riprova}
            usato={usato}
            // Senza profilo la carta c'è lo stesso: manca solo il nome stampato.
            nome={`${profilo.data?.nome ?? ''} ${profilo.data?.cognome ?? ''}`.trim()}
          />
        ) : (
          <CartaSkeleton />
        )
      }
      titoloElenco={senzaNiente ? undefined : titoloTagli}
      inAttesa={!senzaCarta && !mostrata}
      tagli={pronti ? tagliFatti(appuntamenti) : []}
      riga={riga}
      senzaTagli={
        senzaNiente ? undefined : senzaStorico ? (
          <ErroreSezione onRiprova={rileggiTagli} testID="errore-tagli" />
        ) : pronti ? (
          <Testo colore="testoSecondario" testID="nessun-taglio">
            Qui trovi i tagli fatti in salone. Ognuno vale un timbro.
          </Testo>
        ) : (
          <TagliSkeleton />
        )
      }
      aggiorna={aggiornamento}
    />
  );
}

function LaCarta({
  carta,
  nuovi,
  larghezza,
  nome,
  lato,
  onGira,
  codice,
  onRiprovaCodice,
  usato,
}: {
  carta: Carta;
  nuovi: number;
  larghezza: number;
  nome: string;
  lato: Lato;
  onGira: (lato: Lato) => void;
  codice: StatoCodice;
  onRiprovaCodice: () => void;
  usato: boolean;
}) {
  const latoQr = misureCarta(larghezza).qr;
  const piena = carta.pronti.length > 0;
  const mostraCodice = piena && lato === 'retro';
  // Senza codice niente quadrato vuoto: le scritte del retro prendono tutto lo spazio.
  const senzaCodice = mostraCodice && (codice.tipo === 'errore' || codice.tipo === 'fermo');
  return (
    <View style={{ gap: tema.spazio.m }}>
      {titoloCarta}
      <CartaViva
        larghezza={larghezza}
        nome={nome}
        numero={carta.numero}
        timbri={timbriMostrati(carta)}
        totale={carta.totale}
        premio={scontoMostrato(carta)}
        nuovi={nuovi}
        lato={lato}
        onGira={onGira}
        retro={
          piena && latoQr !== null && !senzaCodice ? (
            <PostoDelQr lato={latoQr} codice={codice} girata={lato === 'retro'} />
          ) : undefined
        }
      />
      {usato ? <AvvisoInLinea tipo="informazione">Sconto usato.</AvvisoInLinea> : null}
      {mostraCodice ? (
        <CodiceSconto stato={codice} onRiprova={onRiprovaCodice} conQr={latoQr === null} />
      ) : null}
      {/* Sul retro uno sconto solo è già scritto sulla carta, accanto al codice. */}
      {mostraCodice && carta.pronti.length === 1 ? null : (
        <Testo testID="carta-frase">{fraseCarta(carta)}</Testo>
      )}
      {piena && lato === 'fronte' ? (
        <Pulsante
          titolo="Mostra il codice"
          onPress={() => onGira('retro')}
          // In orizzontale e sul tablet la colonna è più larga della carta: il pulsante no.
          style={{ maxWidth: larghezza }}
          testID="mostra-codice"
        />
      ) : null}
      {piena ? (
        <Testo colore="testoSecondario" testID="carta-piena">
          {frasePiena(carta)}
        </Testo>
      ) : null}
      {piena && lato === 'fronte' ? null : (
        <Testo stile="secondario" colore="testoSecondario">
          Tocca la carta per girarla.
        </Testo>
      )}
    </View>
  );
}

/** Sul retro, a destra: il QR, o la sua sagoma. Ferma finché la carta non è girata. */
function PostoDelQr({
  lato,
  codice,
  girata,
}: {
  lato: number;
  codice: StatoCodice;
  girata: boolean;
}) {
  if (girata && codice.tipo === 'pronto') return <QrSconto codice={codice.codice} lato={lato} />;
  if (girata && codice.tipo === 'attesa') {
    return <Skeleton altezza={lato} larghezza={lato} colore="superficieAlta" />;
  }
  return (
    <View
      testID="posto-qr"
      style={{
        width: lato,
        height: lato,
        borderRadius: tema.raggio.controllo,
        backgroundColor: tema.colori.superficieAlta,
      }}
    />
  );
}

/** Larga quanto la carta senza calcolarla: nell'HTML statico del sito la finestra non c'è. */
function CartaSkeleton() {
  return (
    <GruppoSkeleton etichetta="Caricamento della carta" style={{ gap: tema.spazio.m }}>
      {titoloCarta}
      <Skeleton
        altezza="auto"
        raggio="card"
        style={{ maxWidth: larga.larghezza, aspectRatio: larga.larghezza / larga.altezza }}
      />
      <Skeleton altezza={tema.testo.corpo.stile.lineHeight ?? tema.spazio.l} larghezza="80%" />
    </GruppoSkeleton>
  );
}

function TagliSkeleton() {
  return (
    <GruppoSkeleton etichetta="Caricamento dei tagli" style={{ gap: tema.spazio.xs }}>
      <RigaTaglioSkeleton />
      <RigaTaglioSkeleton />
      <RigaTaglioSkeleton />
    </GruppoSkeleton>
  );
}

const nessunaRiga = () => null;

/** Mentre si legge la sessione salvata. */
export function SchermataCartaSkeleton() {
  return (
    <DisposizioneCarta
      carta={() => <CartaSkeleton />}
      titoloElenco={titoloTagli}
      inAttesa
      tagli={[]}
      riga={nessunaRiga}
      senzaTagli={<TagliSkeleton />}
    />
  );
}
