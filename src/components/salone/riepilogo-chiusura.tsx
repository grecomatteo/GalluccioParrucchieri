// Riepilogo di una chiusura (schermata 42): chi è stato avvisato. Tre numeri (avvisati, hanno
// riprenotato, da chiamare) e l'elenco con giorno, ora, nome, servizio e stato; chi è da chiamare
// ha il pulsante per telefonare. Niente "l'ha letto": non lo sappiamo in modo affidabile. In fondo
// "Riapri": cancella la chiusura, o la accorcia fino a adesso se è in corso; gli appuntamenti
// annullati restano annullati. Solo il proprietario (`riepilogo_chiusura` è sua).
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { apriCollegamento } from '@/components/home/apri';
import { ErroreSezione } from '@/components/home/sezione';
import { Icona } from '@/components/icona';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  chiManca,
  erroreChiusura,
  giornateIntere,
  giornoEOraRiga,
  testiStato,
  testoPeriodo,
  testoSenzaReteChiusure,
  useRiapri,
  useRiepilogoChiusura,
  useServiziDelSalone,
  useSoloLettura,
  type RiepilogoChiusura as Riepilogo,
  type RigaRiepilogo,
  type StatoAvviso,
} from '@/lib/gestionale';
import { useMinuto } from '@/lib/gestionale/adesso';
import { telefonoLeggibile, useSalone } from '@/lib/salone';
import { tema, type NomeColore } from '@/theme';
import { scalaTestoInColonna, useScalaTesto } from '@/theme/scala-sito';

import { Contenitore } from './elenco-servizi';

export function RiepilogoChiusura({ id }: { id: string }) {
  const lettura = useRiepilogoChiusura(id);
  const fuso = useSalone().data?.fuso ?? null;
  const barbieri = useServiziDelSalone();
  if (lettura.data === null) return <NonTrovata />;
  if (lettura.data !== undefined && fuso && barbieri.data !== undefined) {
    const r = lettura.data;
    const nome = r.barbiereId
      ? (barbieri.data.barbieri.find((b) => b.id === r.barbiereId)?.nome ?? 'Barbiere')
      : null;
    return <Dettaglio riepilogo={r} nome={nome} fuso={fuso} />;
  }
  if (lettura.isError || barbieri.isError) {
    return (
      <Contenitore>
        <ErroreSezione
          onRiprova={() => {
            void lettura.refetch();
            void barbieri.refetch();
          }}
          testID="errore-riepilogo"
        />
      </Contenitore>
    );
  }
  return <RiepilogoSkeleton />;
}

const coloreStato: Record<StatoAvviso, NomeColore> = {
  riprenotato: 'oro',
  avvisato: 'testoSecondario',
  in_invio: 'testoSecondario',
  da_chiamare: 'pericolo',
  anonimo: 'testoTenue',
};

function Dettaglio({
  riepilogo: r,
  nome,
  fuso,
}: {
  riepilogo: Riepilogo;
  nome: string | null;
  fuso: string;
}) {
  const soloLettura = useSoloLettura();
  const riapri = useRiapri();
  const [pannello, setPannello] = useState(false);
  const [avviso, setAvviso] = useState<string | null>(null);
  const occupato = useRef(false);
  const adesso = useMinuto(true);
  const finita = r.fine.getTime() <= adesso;
  const inCorso = !finita && r.inizio.getTime() <= adesso;
  const intere = giornateIntere(r.inizio, r.fine, fuso);
  const quando = testoPeriodo(r.inizio, r.fine, fuso);
  const descrizione = `${chiManca(nome)}: ${quando.charAt(0).toLowerCase()}${quando.slice(1)}. ${
    nome ? `In quei momenti con ${nome} non si prenota.` : 'In quei momenti non si prenota.'
  }`;
  const titoloRiapri = nome
    ? `Riapri ${intere ? 'i giorni' : 'le ore'} di ${nome}`
    : 'Riapri il salone';

  async function conferma() {
    if (occupato.current) return;
    occupato.current = true;
    setAvviso(null);
    try {
      await riapri.mutateAsync(r.id);
      // Riaperta: il pannello si chiude con l'animazione, un altro tocco lì non riparte.
      setPannello(false);
      torna();
    } catch (errore) {
      setPannello(false);
      const e = erroreChiusura(errore);
      setAvviso(e.azione === 'periodo' ? e.testo : `${e.titolo}. ${e.testo}`);
      occupato.current = false;
    }
  }

  function torna() {
    if (router.canGoBack()) router.back();
    else router.replace('/salone/chiusure');
  }

  return (
    <Contenitore
      piede={
        finita ? undefined : (
          <Pulsante
            titolo={titoloRiapri}
            variante="secondario"
            onPress={() => setPannello(true)}
            disattivato={soloLettura}
            testID="riapri"
          />
        )
      }
    >
      <View style={{ gap: tema.spazio.xs }}>
        <Titolo livello="m">Avvisati.</Titolo>
        <Testo colore="testoSecondario" testID="descrizione-chiusura">
          {descrizione}
        </Testo>
        {r.motivo ? <Testo stile="secondario">{`Motivo: ${r.motivo}`}</Testo> : null}
      </View>
      {soloLettura && !finita ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteChiusure}</AvvisoInLinea>
      ) : null}
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xs }}>
        <Numero valore={r.conteggi.avvisati} etichetta="avvisati" testID="conta-avvisati" />
        <Numero
          valore={r.conteggi.riprenotato}
          etichetta="hanno riprenotato"
          testID="conta-riprenotato"
        />
        <Numero
          valore={r.conteggi.daChiamare}
          etichetta="da chiamare"
          evidenza={r.conteggi.daChiamare > 0}
          testID="conta-da-chiamare"
        />
      </View>

      {r.appuntamenti.length === 0 ? (
        <Testo colore="testoSecondario" testID="riepilogo-vuoto">
          Nessun appuntamento annullato: non c’era nessuno da avvisare.
        </Testo>
      ) : (
        <View testID="riepilogo-righe">
          {r.appuntamenti.map((a, i) => (
            <RigaAvviso
              key={a.id}
              riga={a}
              fuso={fuso}
              salone={nome === null}
              separatore={i < r.appuntamenti.length - 1}
            />
          ))}
        </View>
      )}

      <PannelloDalBasso
        visibile={pannello}
        onChiudi={() => setPannello(false)}
        chiudibile={!riapri.isPending}
        titolo={inCorso ? 'Riaprire da adesso?' : 'Riaprire?'}
      >
        <View style={{ gap: tema.spazio.m }} testID="pannello-riapri">
          <Testo colore="testoSecondario">
            {inCorso
              ? 'Da adesso si torna a prenotare. Gli appuntamenti annullati restano annullati: chi vuole riprenota.'
              : 'La chiusura si cancella e quei momenti tornano prenotabili. Gli appuntamenti annullati restano annullati: chi vuole riprenota.'}
          </Testo>
          <Pulsante
            titolo="Sì, riapri"
            onPress={() => void conferma()}
            inCaricamento={riapri.isPending}
            testID="conferma-riapri"
          />
          <Pulsante
            titolo="Annulla"
            variante="secondario"
            onPress={() => setPannello(false)}
            disattivato={riapri.isPending}
          />
        </View>
      </PannelloDalBasso>
    </Contenitore>
  );
}

function Numero({
  valore,
  etichetta,
  evidenza = false,
  testID,
}: {
  valore: number;
  etichetta: string;
  evidenza?: boolean;
  testID?: string;
}) {
  // Con il testo molto grande un numero per riga: tre in fila non ci stanno.
  const inColonna = useScalaTesto() > scalaTestoInColonna;
  return (
    <View
      accessible
      accessibilityLabel={`${valore} ${etichetta}`}
      testID={testID}
      style={{
        flexGrow: 1,
        flexBasis: inColonna ? '100%' : tema.misura.areaToccabileMinima * 2,
        minWidth: tema.misura.areaToccabileMinima * 2,
        backgroundColor: tema.colori.superficie,
        borderRadius: tema.raggio.card,
        borderWidth: 1,
        borderColor: evidenza ? tema.colori.pericolo : tema.colori.bordo,
        padding: tema.spazio.s,
        gap: tema.spazio.xxs,
      }}
    >
      <Testo stile="numero" cifreFisse>
        {String(valore)}
      </Testo>
      <Testo stile="secondario">{etichetta}</Testo>
    </View>
  );
}

/** "GIO 9:30 · Andrea P. · Sfumatura · Da chiamare" con il pulsante per telefonare. */
function RigaAvviso({
  riga: a,
  fuso,
  salone,
  separatore,
}: {
  riga: RigaRiepilogo;
  fuso: string;
  salone: boolean;
  separatore: boolean;
}) {
  const quando = giornoEOraRiga(a.inizio, fuso);
  // Con il testo molto grande l'ora va sopra il nome e il pulsante sotto: in fila non c'è spazio.
  const inColonna = useScalaTesto() > scalaTestoInColonna;
  const nome = a.nome ?? 'Account eliminato';
  const chiama = a.stato === 'da_chiamare' && a.telefono ? a.telefono : null;
  const dettagli = [a.servizio, salone ? a.barbiere : null].filter(Boolean).join(' · ');
  return (
    <View
      testID={`avviso-${a.id}`}
      style={{
        flexDirection: inColonna ? 'column' : 'row',
        alignItems: inColonna ? 'flex-start' : 'center',
        gap: tema.spazio.s,
        paddingVertical: tema.spazio.s,
        borderBottomWidth: separatore ? 1 : 0,
        borderBottomColor: tema.colori.bordo,
      }}
    >
      <View
        accessible
        accessibilityLabel={`${nome}, ${quando.giorno} alle ${quando.ora}, ${dettagli}, ${testiStato[a.stato]}`}
        style={{
          flexGrow: 1,
          flexShrink: 1,
          alignSelf: 'stretch',
          flexDirection: inColonna ? 'column' : 'row',
          gap: inColonna ? tema.spazio.xxs : tema.spazio.s,
          alignItems: inColonna ? 'flex-start' : 'center',
        }}
      >
        {/* Larga quanto "10:15": i nomi restano in colonna anche con le ore a una cifra. */}
        {inColonna ? (
          <Etichetta>{`${quando.giorno} ${quando.ora}`}</Etichetta>
        ) : (
          <View style={{ minWidth: tema.misura.areaToccabileMinima * 1.5 }}>
            <Etichetta>{quando.giorno}</Etichetta>
            <Testo stile="riga" cifreFisse>
              {quando.ora}
            </Testo>
          </View>
        )}
        <View style={{ flexGrow: 1, flexShrink: 1, alignSelf: 'stretch', gap: tema.spazio.xxs }}>
          <Testo stile="riga">{nome}</Testo>
          <Testo stile="secondario">
            {`${dettagli} · `}
            <Testo stile="secondario" colore={coloreStato[a.stato]}>
              {testiStato[a.stato]}
            </Testo>
          </Testo>
          {chiama && Platform.OS === 'web' ? (
            <Testo stile="secondario" selectable>
              {telefonoLeggibile(chiama)}
            </Testo>
          ) : null}
        </View>
      </View>
      {chiama ? (
        <Pressable
          onPress={() => apriCollegamento(`tel:${chiama}`)}
          accessibilityRole="button"
          accessibilityLabel={`Chiama ${nome}`}
          testID={`chiama-${a.id}`}
          style={({ pressed }) => ({
            width: tema.misura.areaToccabileMinima,
            height: tema.misura.areaToccabileMinima,
            borderRadius: tema.misura.areaToccabileMinima / 2,
            borderWidth: 1,
            borderColor: tema.colori.bordoForte,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? tema.opacita.premuto : 1,
          })}
        >
          <Icona nome="telefono" decorativa />
        </Pressable>
      ) : null}
    </View>
  );
}

function NonTrovata() {
  return (
    <Contenitore>
      <View style={{ gap: tema.spazio.s }} testID="chiusura-non-trovata">
        <Titolo livello="m">Chiusura non trovata.</Titolo>
        <Testo colore="testoSecondario">
          Forse è appena stata riaperta. Le chiusure di adesso sono nel loro elenco.
        </Testo>
        <Pulsante
          titolo="Vai alle chiusure"
          variante="secondario"
          onPress={() => router.replace('/salone/chiusure')}
        />
      </View>
    </Contenitore>
  );
}

function RiepilogoSkeleton() {
  return (
    <Contenitore soloTesto>
      <GruppoSkeleton etichetta="Caricamento del riepilogo">
        <View style={{ gap: tema.spazio.m }} testID="attesa-riepilogo">
          <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
          <Skeleton larghezza="90%" altezza={tema.spazio.m} />
          <View style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
            {Array.from({ length: 3 }, (_, i) => (
              <View key={i} style={{ flex: 1 }}>
                <Skeleton altezza={tema.misura.areaToccabileMinima * 2} raggio="card" />
              </View>
            ))}
          </View>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} altezza={tema.misura.areaToccabileMinima} raggio="riga" />
          ))}
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}
