// La carta fedeltà del cliente (schermata 19): la carta viva, quanti timbri mancano allo sconto e
// lo storico dei tagli con "Riprenota". La carta e lo storico si leggono e sbagliano ognuno per
// conto suo: se uno non si carica, l'altro resta (docs/guida/carta.md).
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View, type ListRenderItemInfo } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { CartaViva } from '@/components/carta-fedelta/carta-viva';
import { ErroreSezione } from '@/components/home/sezione';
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
  scontoMostrato,
  timbriMostrati,
  useCartaInVista,
  useMiaCarta,
  type Carta,
} from '@/lib/carta';
import { useSenzaRete } from '@/lib/dati/rete';
import { adessoServer } from '@/lib/orologio';
import { useProfilo } from '@/lib/profilo';
import { useSalone } from '@/lib/salone';
import { tema } from '@/theme';

import { DisposizioneCarta } from './disposizione-carta';
import { RigaTaglio, RigaTaglioSkeleton } from './riga-taglio';

export type PropsSchermataCarta = {
  idUtente: string;
  onRiprenota: (come: { servizio: string | null; barbiere: string }) => void;
};

type Lato = 'fronte' | 'retro';
const { larga } = tema.cartaFedelta;
const titoloCarta = <Titolo livello="m">La tua carta.</Titolo>;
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
  const [aggiornando, setAggiornando] = useState(false);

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

  async function aggiorna() {
    setAggiornando(true);
    await Promise.allSettled([
      carta.refetch(),
      miei.refetch(),
      profilo.refetch(),
      salone.refetch(),
    ]);
    setAggiornando(false);
  }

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
    (senzaRete && Boolean(carta.data ?? miei.data)) || carta.isRefetchError || miei.isRefetchError;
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
            <ErroreSezione onRiprova={() => void carta.refetch()} testID="errore-carta" />
          </View>
        ) : mostrata ? (
          <LaCarta
            {...mostrata}
            larghezza={larghezza}
            lato={lato}
            onGira={setLato}
            // Senza profilo la carta c'è lo stesso: manca solo il nome stampato.
            nome={`${profilo.data?.nome ?? ''} ${profilo.data?.cognome ?? ''}`.trim()}
          />
        ) : (
          <CartaSkeleton />
        )
      }
      titoloElenco={titoloTagli}
      inAttesa={!senzaCarta && !mostrata}
      tagli={pronti ? tagliFatti(appuntamenti) : []}
      riga={riga}
      senzaTagli={
        senzaStorico ? (
          <ErroreSezione
            onRiprova={() => {
              void miei.refetch();
              if (!salone.data) void salone.refetch();
            }}
            testID="errore-tagli"
          />
        ) : pronti ? (
          <Testo colore="testoSecondario" testID="nessun-taglio">
            Qui trovi i tagli fatti in salone. Ognuno vale un timbro.
          </Testo>
        ) : (
          <TagliSkeleton />
        )
      }
      aggiorna={{ inCorso: aggiornando, onAggiorna: () => void aggiorna() }}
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
}: {
  carta: Carta;
  nuovi: number;
  larghezza: number;
  nome: string;
  lato: Lato;
  onGira: (lato: Lato) => void;
}) {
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
      />
      <View style={{ gap: tema.spazio.xs }}>
        <Testo testID="carta-frase">{fraseCarta(carta)}</Testo>
        {carta.pronti.length > 0 ? (
          <Testo colore="testoSecondario" testID="carta-piena">
            {frasePiena(carta)}
          </Testo>
        ) : null}
        <Testo stile="secondario" colore="testoSecondario">
          Tocca la carta per girarla.
        </Testo>
      </View>
    </View>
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
