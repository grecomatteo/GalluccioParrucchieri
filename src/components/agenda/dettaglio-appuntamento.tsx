// Dettaglio di un appuntamento dal gestionale (schermata 26): pannello dal basso sul telefono,
// finestra centrata da 900 punti. Cliente con i suoi conteggi, quando, servizio con il prezzo,
// barbiere, fisso e fuori orario; Chiama e WhatsApp se c'è un telefono, Sposta (apre lo spostamento),
// Annulla con la conferma che dice chi viene avvisato, "Segna come non venuto" da un'ora prima
// dell'inizio ed "Era venuto"; sotto, lo storico. Il server ricontrolla ogni azione: se rifiuta
// (cambiato da un altro, già iniziato) il dettaglio è già stato riletto e lo dice.
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Linking, Pressable, View } from 'react-native';

import { spazioSuSito } from '@/components/accessibilita';
import { Avatar, ingombroAvatar } from '@/components/avatar';
import { AvvisoInLinea } from '@/components/avviso';
import { CardValori, CardValoriSkeleton, type VoceValore } from '@/components/card-valori';
import { ErroreSezione } from '@/components/home/sezione';
import { Icona, type NomeIcona } from '@/components/icona';
import { Marchio } from '@/components/marchio';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { useRidisegnaAl } from '@/lib/appuntamenti';
import {
  anticipoNonVenuto,
  azioniDettaglio,
  collegamentiCliente,
  erroreDelSalone,
  fissoTesto,
  fraseStorico,
  nomeCliente,
  quandoTesto,
  rigaCliente,
  statoDettaglio,
  useAnnullaAppuntamentoSalone,
  useDettaglioAppuntamento,
  useSegnaMancatoSalone,
  useSoloLettura,
  type DettaglioAppuntamento,
  type ErroreSalone,
} from '@/lib/gestionale';
import { adessoServer } from '@/lib/orologio';
import { prezzoEsteso } from '@/lib/prenotazione';
import { telefonoLeggibile, useSalone } from '@/lib/salone';
import { tema } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

export type PropsDettaglioAgenda = {
  /** L'id dell'indirizzo già controllato; null se non è un uuid ("Non lo trovo"). */
  id: string | null;
  /** A pannello chiuso e sparito: la schermata torna all'agenda. */
  onChiuso: () => void;
  /** "Sposta": a pannello chiuso, il selettore dello spostamento. */
  onSposta: (id: string) => void;
};

export function DettaglioAgenda({ id, onChiuso, onSposta }: PropsDettaglioAgenda) {
  const [aperto, setAperto] = useState(true);
  const [occupato, setOccupato] = useState(false);
  // "Sposta" chiude prima il pannello (sul telefono è una finestra sopra tutto, che coprirebbe la
  // schermata dopo) e solo a pannello sparito apre lo spostamento.
  const daSpostare = useRef<string | null>(null);
  const chiudi = () => setAperto(false);
  return (
    <PannelloDalBasso
      visibile={aperto}
      onChiudi={chiudi}
      onChiuso={() => {
        if (daSpostare.current) onSposta(daSpostare.current);
        else onChiuso();
      }}
      chiudibile={!occupato}
      etichettaChiudi="Chiudi l’appuntamento"
    >
      <Contenuto
        id={id}
        onChiudi={chiudi}
        onOccupato={setOccupato}
        onSposta={(daId) => {
          daSpostare.current = daId;
          chiudi();
        }}
      />
    </PannelloDalBasso>
  );
}

function Contenuto({
  id,
  onChiudi,
  onOccupato,
  onSposta,
}: {
  id: string | null;
  onChiudi: () => void;
  onOccupato: (occupato: boolean) => void;
  onSposta: (id: string) => void;
}) {
  const attiva = useIsFocused();
  const lettura = useDettaglioAppuntamento(id, { attiva });
  const salone = useSalone();
  const fuso = salone.data?.fuso;
  const nonTrovato =
    id === null || (lettura.isError && erroreDelSalone(lettura.error).codice === 'non_trovato');

  if (nonTrovato) {
    return (
      <View style={{ gap: tema.spazio.m }} testID="dettaglio-non-trovato">
        <Titolo livello="s">Non lo trovo</Titolo>
        <Testo colore="testoSecondario">Questo appuntamento non c’è, o non c’è più.</Testo>
        <Pulsante titolo="Torna all’agenda" variante="secondario" onPress={onChiudi} />
      </View>
    );
  }
  if ((lettura.isError && !lettura.data) || (salone.isError && !fuso)) {
    return (
      <ErroreSezione
        testID="dettaglio-errore"
        onRiprova={() => {
          void lettura.refetch();
          void salone.refetch();
        }}
      />
    );
  }
  if (!lettura.data || !fuso) return <DettaglioAgendaSkeleton />;
  return (
    <Dettaglio
      d={lettura.data}
      fuso={fuso}
      onChiudi={onChiudi}
      onOccupato={onOccupato}
      onSposta={onSposta}
    />
  );
}

function apri(url: string) {
  void Linking.openURL(url).catch(() => undefined);
}

function Dettaglio({
  d,
  fuso,
  onChiudi,
  onOccupato,
  onSposta,
}: {
  d: DettaglioAppuntamento;
  fuso: string;
  onChiudi: () => void;
  onOccupato: (occupato: boolean) => void;
  onSposta: (id: string) => void;
}) {
  const adesso = adessoServer();
  // Le azioni cambiano da sole a un'ora dall'inizio, all'inizio e alla fine.
  useRidisegnaAl([new Date(d.inizio.getTime() - anticipoNonVenuto), d.inizio, d.fine], adesso);
  const soloLettura = useSoloLettura();
  const annulla = useAnnullaAppuntamentoSalone();
  const mancato = useSegnaMancatoSalone();
  const [conferma, setConferma] = useState(false);
  const [rifiuto, setRifiuto] = useState<ErroreSalone | null>(null);
  const inviando = useRef(false);
  // Se il dettaglio sparisce a metà di un'azione (l'appuntamento non si legge più) le risposte di
  // `mutate` non arrivano: il pannello non resta bloccato come "occupato", senza chiusura.
  useEffect(() => () => onOccupato(false), [onOccupato]);

  const nome = nomeCliente(d.cliente);
  const azioni = azioniDettaglio(d, adesso);
  const stato = statoDettaglio(d, adesso);
  const contatti =
    azioni.contatti && d.cliente.tipo !== 'anonimo' && d.cliente.telefono
      ? collegamentiCliente(d.cliente.telefono)
      : null;

  function esito(
    chiamata: (opzioni: { onSuccess: () => void; onError: (e: unknown) => void }) => void,
    riuscita: () => void,
  ) {
    if (inviando.current) return;
    inviando.current = true;
    onOccupato(true);
    setRifiuto(null);
    chiamata({
      onSuccess: () => {
        inviando.current = false;
        onOccupato(false);
        riuscita();
      },
      onError: (e) => {
        inviando.current = false;
        onOccupato(false);
        setRifiuto(erroreDelSalone(e, { barbiere: d.barbiere, cliente: nome }));
        setConferma(false);
      },
    });
  }

  const confermaAnnulla = () =>
    esito(
      (o) => annulla.mutate({ id: d.id, versione: d.versione }, o),
      () => {
        AccessibilityInfo.announceForAccessibility('Appuntamento annullato');
        onChiudi();
      },
    );
  const segna = (nonVenuto: boolean) =>
    esito(
      (o) => mancato.mutate({ id: d.id, mancato: nonVenuto }, o),
      // Il pannello resta aperto e cambia: chi usa lo screen reader sente com'è andata.
      () =>
        AccessibilityInfo.announceForAccessibility(
          nonVenuto ? 'Segnato come non venuto' : 'Segnato come venuto',
        ),
    );

  if (conferma) {
    const avviso =
      d.cliente.tipo === 'app'
        ? `Avvisiamo ${d.cliente.nome} con una notifica e un’email.`
        : d.cliente.tipo === 'senza_app'
          ? `${d.cliente.nome} non ha l’app: per avvisare, chiama tu.`
          : 'Il posto si libera subito.';
    return (
      <View style={{ gap: tema.spazio.m }} testID="conferma-annulla">
        <Titolo livello="s">Annullare l’appuntamento?</Titolo>
        <Testo colore="testoSecondario">{`${quandoTesto(d.inizio, d.fine, fuso, adesso)} con ${d.barbiere}. ${avviso}`}</Testo>
        <Pulsante
          titolo="Sì, annulla"
          variante="pericolo"
          inCaricamento={annulla.isPending}
          disattivato={soloLettura}
          onPress={confermaAnnulla}
          testID="conferma-annullamento"
        />
        <Pulsante
          titolo="No, lo tengo"
          variante="secondario"
          disattivato={annulla.isPending}
          onPress={() => setConferma(false)}
        />
      </View>
    );
  }

  const voci: VoceValore[] = [
    { etichetta: 'Quando', valore: quandoTesto(d.inizio, d.fine, fuso, adesso) },
    { etichetta: 'Servizio', valore: `${d.servizio} · ${prezzoEsteso(d.prezzoCentesimi)}` },
    { etichetta: 'Barbiere', valore: d.barbiere },
  ];
  if (d.serieId) {
    voci.push({ etichetta: 'Fisso', valore: d.serie ? fissoTesto(d.serie) : 'Sì' });
  }
  if (d.fuoriOrario) voci.push({ etichetta: 'Orario', valore: 'Fuori orario' });
  if (d.cliente.tipo !== 'anonimo' && d.cliente.telefono) {
    voci.push({ etichetta: 'Telefono', valore: telefonoLeggibile(d.cliente.telefono) });
  }

  const scrive = azioni.modifica || azioni.nonVenuto || azioni.eraVenuto;
  return (
    <View style={{ gap: tema.spazio.m }} testID="dettaglio-agenda">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.m }}>
        <Avatar nome={nome} decorativo />
        <View style={{ flex: 1, minWidth: 0, gap: tema.spazio.xxs }}>
          <Titolo livello="m" accanto={ingombroAvatar() + tema.spazio.m}>
            {nome}
          </Titolo>
          <Testo stile="secondario" testID="riga-cliente">
            {rigaCliente(d.cliente, fuso)}
          </Testo>
        </View>
      </View>
      {stato ? (
        <Testo
          stile="riga"
          colore={d.stato === 'mancato' || d.stato === 'annullato' ? 'pericolo' : 'testoSecondario'}
          testID="stato-dettaglio"
        >
          {stato}
        </Testo>
      ) : null}
      <CardValori voci={voci} />
      {rifiuto ? (
        <AvvisoInLinea>{`${rifiuto.titolo}. ${rifiuto.testo}`}</AvvisoInLinea>
      ) : soloLettura && scrive ? (
        <AvvisoInLinea tipo="informazione">
          Senza rete il dettaglio si può solo guardare.
        </AvvisoInLinea>
      ) : null}
      {contatti || azioni.modifica ? (
        <RigaAzioni>
          {contatti ? (
            <Azione
              titolo="Chiama"
              icona="telefono"
              etichetta={`Chiama ${nome}`}
              onPress={() => apri(contatti.chiama)}
              testID="chiama-cliente"
            />
          ) : null}
          {contatti?.whatsapp ? (
            <Azione
              titolo="WhatsApp"
              marchio
              etichetta={`Scrivi a ${nome} su WhatsApp`}
              onPress={() => apri(contatti.whatsapp as string)}
              testID="whatsapp-cliente"
            />
          ) : null}
          {azioni.modifica ? (
            <>
              <Azione
                titolo="Sposta"
                icona="data"
                etichetta="Sposta l’appuntamento"
                disattivato={soloLettura}
                onPress={() => onSposta(d.id)}
                testID="sposta"
              />
              <Azione
                titolo="Annulla"
                icona="chiudi"
                etichetta="Annulla l’appuntamento"
                pericolo
                disattivato={soloLettura}
                onPress={() => {
                  setRifiuto(null);
                  setConferma(true);
                }}
                testID="annulla"
              />
            </>
          ) : null}
        </RigaAzioni>
      ) : null}
      {azioni.nonVenuto ? (
        <Pulsante
          titolo="Segna come non venuto"
          variante="secondario"
          inCaricamento={mancato.isPending}
          disattivato={soloLettura}
          onPress={() => segna(true)}
          testID="non-venuto"
        />
      ) : azioni.eraVenuto ? (
        <Pulsante
          titolo="Era venuto"
          variante="secondario"
          inCaricamento={mancato.isPending}
          disattivato={soloLettura}
          onPress={() => segna(false)}
          testID="era-venuto"
        />
      ) : null}
      {d.storico.length > 0 ? (
        <View style={{ gap: tema.spazio.xs }} testID="storico">
          <Etichetta>Storico</Etichetta>
          {[...d.storico].reverse().map((v) => (
            <Testo key={`${v.quando.getTime()}-${v.azione}`} stile="secondario">
              {fraseStorico(v, fuso, adesso)}
            </Testo>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Quattro tessere in fila; con il testo grande una per riga, così "WhatsApp" non si taglia. */
function RigaAzioni({ children }: { children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xs }}>{children}</View>
  );
}

function Azione({
  titolo,
  icona,
  marchio = false,
  etichetta,
  pericolo = false,
  disattivato = false,
  onPress,
  testID,
}: {
  titolo: string;
  icona?: NomeIcona;
  marchio?: boolean;
  etichetta: string;
  pericolo?: boolean;
  disattivato?: boolean;
  onPress?: () => void;
  testID: string;
}) {
  const grande = useInColonna();
  const spento = disattivato || !onPress;
  const colore = pericolo ? 'pericolo' : 'testo';
  return (
    <Pressable
      testID={testID}
      onPress={spento ? undefined : onPress}
      onKeyDown={spento || !onPress ? undefined : spazioSuSito(onPress)}
      disabled={spento}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      aria-disabled={spento}
      style={({ pressed }) => ({
        flexGrow: 1,
        flexBasis: grande ? '100%' : 0,
        minWidth: tema.misura.tesseraIcona,
        minHeight: tema.misura.tesseraIcona,
        paddingVertical: tema.spazio.s,
        paddingHorizontal: tema.spazio.xxs,
        gap: tema.spazio.xxs,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: tema.raggio.riga,
        borderWidth: 1,
        borderColor: tema.colori.bordo,
        backgroundColor: pressed ? tema.colori.superficieAlta : tema.colori.superficie,
        opacity: spento ? tema.opacita.disattivato : 1,
      })}
    >
      {marchio ? (
        <Marchio nome="whatsapp" />
      ) : icona ? (
        <Icona nome={icona} colore={colore} decorativa />
      ) : null}
      <Testo stile="secondario" colore={colore} numberOfLines={1}>
        {titolo}
      </Testo>
    </Pressable>
  );
}

export function DettaglioAgendaSkeleton() {
  return (
    <GruppoSkeleton etichetta="Caricamento dell’appuntamento" style={{ gap: tema.spazio.m }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.m }}>
        <Skeleton altezza={tema.misura.avatar} larghezza={tema.misura.avatar} raggio="cerchio" />
        <View style={{ flex: 1, gap: tema.spazio.xs }}>
          <Skeleton altezza={tema.spazio.l} larghezza="60%" />
          <Skeleton altezza={tema.spazio.m} larghezza="80%" />
        </View>
      </View>
      <CardValoriSkeleton righe={3} />
    </GruppoSkeleton>
  );
}
