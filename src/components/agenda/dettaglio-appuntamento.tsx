// Dettaglio di un appuntamento dal gestionale (schermata 26): pannello dal basso sul telefono,
// finestra centrata da 900 punti. Cliente con i suoi conteggi, quando, servizio con il prezzo,
// barbiere, fisso e fuori orario; Chiama e WhatsApp se c'è un telefono, Sposta (apre lo spostamento),
// Annulla con la conferma che dice chi viene avvisato, "Segna come non venuto" da un'ora prima
// dell'inizio ed "Era venuto"; sotto, lo storico. Per un appuntamento fisso (PR 17) Sposta chiede
// "Solo questo" o "Questo e i successivi", "Ferma l'appuntamento fisso" chiede conferma e, dieci
// giorni prima dell'ultima data, "Finisce il …" offre il rinnovo. Il server ricontrolla ogni azione: se rifiuta
// (cambiato da un altro, già iniziato) il dettaglio è già stato riletto e lo dice. "Carta fedeltà"
// apre la scheda del cliente; a giornata confermata c'è "Correggi" al posto di "non venuto".
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Linking, View } from 'react-native';

import { Avatar, ingombroAvatar } from '@/components/avatar';
import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { CardValori, CardValoriSkeleton, type VoceValore } from '@/components/card-valori';
import { ErroreSezione } from '@/components/home/sezione';
import { DomandaPresenza } from '@/components/fine-giornata/domanda-presenza';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { RigaAzioni, TesseraAzione } from '@/components/tessera/azione';
import { Testo, Titoletto, Titolo } from '@/components/testo';
import { useAdessoAl } from '@/lib/appuntamenti';
import {
  anticipoNonVenuto,
  azioniDettaglio,
  collegamentiCliente,
  erroreDelSalone,
  fissoTesto,
  fraseStorico,
  giornoNelSalone,
  puoCambiareSerie,
  puoFermareSerie,
  prossimaMezzanotte,
  puoRinnovare,
  rigaFisso,
  rinnovoDa,
  testoRinnovo,
  useFermaSerie,
  nomeCliente,
  quandoTesto,
  rigaCliente,
  statoDettaglio,
  testoCarta,
  useAnnullaAppuntamentoSalone,
  useDettaglioAppuntamento,
  useSegnaMancatoSalone,
  useSoloLettura,
  type CartaCliente,
  type DettaglioAppuntamento,
  type ErroreSalone,
} from '@/lib/gestionale';
import { prezzoInEuro } from '@/lib/prezzo';
import { telefonoLeggibile, useSalone } from '@/lib/salone';
import { partiNelFuso } from '@/lib/salone/fuso';
import { conArticolo, conPunto } from '@/lib/testi-comuni';
import { tema } from '@/theme';

export type PropsDettaglioAgenda = {
  /** L'id dell'indirizzo già controllato; null se non è un uuid ("Non lo trovo"). */
  id: string | null;
  /** A pannello chiuso e sparito: la schermata torna all'agenda. */
  onChiuso: () => void;
  /** "Sposta" ("Solo questo" per un fisso): a pannello chiuso, il selettore dello spostamento. */
  onSposta: (id: string) => void;
  /** "Questo e i successivi": a pannello chiuso, il modulo del fisso con i valori di adesso. */
  onCambiaSerie: (id: string) => void;
  /** "Rinnova": a pannello chiuso, il modulo del fisso con le date dopo l'ultima. */
  onRinnova: (id: string) => void;
  /** La riga "Carta fedeltà": a pannello chiuso, la scheda del cliente. */
  onScheda: (clienteId: string) => void;
};

type AzioniFuori = Pick<
  PropsDettaglioAgenda,
  'onSposta' | 'onCambiaSerie' | 'onRinnova' | 'onScheda'
>;

export function DettaglioAgenda({
  id,
  onChiuso,
  onSposta,
  onCambiaSerie,
  onRinnova,
  onScheda,
}: PropsDettaglioAgenda) {
  const [aperto, setAperto] = useState(true);
  const [occupato, setOccupato] = useState(false);
  // Sposta, "Questo e i successivi" e Rinnova chiudono prima il pannello (sul telefono è una
  // finestra sopra tutto, che coprirebbe la schermata dopo) e solo a pannello sparito la aprono.
  const daAprire = useRef<(() => void) | null>(null);
  const chiudi = () => setAperto(false);
  const poi = (apri: () => void) => {
    daAprire.current = apri;
    chiudi();
  };
  return (
    <PannelloDalBasso
      visibile={aperto}
      onChiudi={chiudi}
      onChiuso={() => {
        if (daAprire.current) daAprire.current();
        else onChiuso();
      }}
      chiudibile={!occupato}
      nome="Appuntamento"
      etichettaChiudi="Chiudi l’appuntamento"
    >
      <Contenuto
        id={id}
        onChiudi={chiudi}
        onOccupato={setOccupato}
        onSposta={(daId) => poi(() => onSposta(daId))}
        onCambiaSerie={(daId) => poi(() => onCambiaSerie(daId))}
        onRinnova={(daId) => poi(() => onRinnova(daId))}
        onScheda={(clienteId) => poi(() => onScheda(clienteId))}
      />
    </PannelloDalBasso>
  );
}

function Contenuto({
  id,
  onChiudi,
  onOccupato,
  ...fuori
}: {
  id: string | null;
  onChiudi: () => void;
  onOccupato: (occupato: boolean) => void;
} & AzioniFuori) {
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
      {...fuori}
    />
  );
}

function apri(url: string) {
  void Linking.openURL(url).catch(() => undefined);
}

/** Il dettaglio o, al suo posto nello stesso pannello, una domanda. */
type Vista = 'dettaglio' | 'annulla' | 'quale' | 'ferma' | 'correggi';

function Dettaglio({
  d,
  fuso,
  onChiudi,
  onOccupato,
  onSposta,
  onCambiaSerie,
  onRinnova,
  onScheda,
}: {
  d: DettaglioAppuntamento;
  fuso: string;
  onChiudi: () => void;
  onOccupato: (occupato: boolean) => void;
} & AzioniFuori) {
  // Le azioni cambiano da sole a un'ora dall'inizio, all'inizio e alla fine; "Rinnova" alla
  // mezzanotte del salone (si conta in giorni). La mezzanotte dopo la lettura di prima: passata
  // quella, `adesso` cambia e si calcola la successiva.
  const [mezzanotte, setMezzanotte] = useState<Date | null>(null);
  const adesso = useAdessoAl([
    new Date(d.inizio.getTime() - anticipoNonVenuto),
    d.inizio,
    d.fine,
    d.serie ? mezzanotte : null,
  ]);
  const dopo = prossimaMezzanotte(adesso, fuso);
  if (dopo?.getTime() !== mezzanotte?.getTime()) setMezzanotte(dopo);
  const soloLettura = useSoloLettura();
  const annulla = useAnnullaAppuntamentoSalone();
  const mancato = useSegnaMancatoSalone();
  const ferma = useFermaSerie();
  const [vista, setVista] = useState<Vista>('dettaglio');
  const [correzione, setCorrezione] = useState<{ testo: string; errore: boolean } | null>(null);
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
  // L'appuntamento fisso: le azioni sulla serie solo se è ancora attiva (fermarla) e ha un cliente
  // (cambiarla, rinnovarla: la serie di un account eliminato no).
  const serie = d.serie;
  const serieAttiva = puoFermareSerie(d);
  const cambiaSerie = puoCambiareSerie(d, adesso);
  const oggi = giornoNelSalone(adesso, fuso) ?? '';
  const annoAdesso = partiNelFuso(adesso, fuso).anno;
  const ultimoDaRinnovare =
    serie && puoRinnovare(d, adesso, fuso) ? rinnovoDa(serie, adesso, fuso) : null;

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
        setVista('dettaglio');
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

  const confermaFerma = (serieId: string) =>
    esito(
      (o) => ferma.mutate({ serieId, appuntamentoId: d.id }, o),
      () => {
        AccessibilityInfo.announceForAccessibility('Appuntamento fisso fermato');
        onChiudi();
      },
    );

  if (vista === 'quale' && serie) {
    return (
      <View style={{ gap: tema.spazio.m }} testID="sposta-quale">
        <Titolo livello="s">Cosa sposti?</Titolo>
        <Testo colore="testoSecondario">{`${fissoTesto(serie)}, con ${conPunto(d.barbiere)}`}</Testo>
        <Pulsante
          titolo="Solo questo"
          variante="secondario"
          onPress={() => onSposta(d.id)}
          testID="solo-questo"
        />
        <Pulsante
          titolo="Questo e i successivi"
          variante="secondario"
          onPress={() => onCambiaSerie(d.id)}
          testID="questo-e-successivi"
        />
        <AzioneTesto
          titolo="Indietro"
          etichetta="Torna al dettaglio"
          onPress={() => setVista('dettaglio')}
          testID="quale-indietro"
        />
      </View>
    );
  }

  if (vista === 'ferma' && serie?.id) {
    const serieId = serie.id;
    const quanti = serie.prossimi;
    const avviso =
      d.cliente.tipo === 'app'
        ? `Avvisiamo ${d.cliente.nome} con un messaggio solo.`
        : d.cliente.tipo === 'senza_app'
          ? `${d.cliente.nome} non ha l’app: per avvisare, chiama tu.`
          : 'I posti si liberano subito.';
    const annullati =
      quanti === 1
        ? 'Annulliamo l’appuntamento che resta da fare.'
        : `Annulliamo ${conArticolo(quanti)} appuntamenti che restano da fare.`;
    return (
      <View style={{ gap: tema.spazio.m }} testID="conferma-ferma">
        <Titolo livello="s">Fermare l’appuntamento fisso?</Titolo>
        <Testo colore="testoSecondario">{`${fissoTesto(serie)}. ${annullati} Quelli passati restano nello storico. ${avviso}`}</Testo>
        <Pulsante
          titolo="Sì, ferma"
          variante="pericolo"
          inCaricamento={ferma.isPending}
          disattivato={soloLettura}
          onPress={() => confermaFerma(serieId)}
          testID="conferma-ferma-serie"
        />
        <Pulsante
          titolo="No, lo tengo"
          variante="secondario"
          disattivato={ferma.isPending}
          onPress={() => setVista('dettaglio')}
        />
      </View>
    );
  }

  if (vista === 'correggi') {
    return (
      <DomandaPresenza
        id={d.id}
        versione={d.versione}
        giorno={giornoNelSalone(d.inizio, fuso) ?? oggi}
        cliente={nome}
        senzaCliente={d.cliente.tipo === 'anonimo'}
        confermato
        eraVenuto={d.stato === 'svolto'}
        conTitolo
        disattivata={soloLettura}
        onOccupato={onOccupato}
        onChiudi={() => setVista('dettaglio')}
        onEsito={(testo, errore) => {
          setCorrezione({ testo, errore });
          setVista('dettaglio');
        }}
      />
    );
  }

  if (vista === 'annulla') {
    const avviso =
      d.cliente.tipo === 'app'
        ? `Avvisiamo ${d.cliente.nome} con una notifica e un’email.`
        : d.cliente.tipo === 'senza_app'
          ? `${d.cliente.nome} non ha l’app: per avvisare, chiama tu.`
          : 'Il posto si libera subito.';
    return (
      <View style={{ gap: tema.spazio.m }} testID="conferma-annulla">
        <Titolo livello="s">Annullare l’appuntamento?</Titolo>
        <Testo colore="testoSecondario">{`${quandoTesto(d.inizio, d.fine, fuso, adesso)} con ${conPunto(d.barbiere)} ${avviso}${
          serieAttiva ? ' Gli altri appuntamenti fissi restano.' : ''
        }`}</Testo>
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
          onPress={() => setVista('dettaglio')}
        />
      </View>
    );
  }

  const voci: VoceValore[] = [
    { etichetta: 'Quando', valore: quandoTesto(d.inizio, d.fine, fuso, adesso) },
    { etichetta: 'Servizio', valore: `${d.servizio} · ${prezzoInEuro(d.prezzoCentesimi)}` },
    { etichetta: 'Barbiere', valore: d.barbiere },
  ];
  if (d.serieId) {
    voci.push({ etichetta: 'Fisso', valore: serie ? rigaFisso(serie, annoAdesso) : 'Sì' });
  }
  if (d.fuoriOrario) voci.push({ etichetta: 'Orario', valore: 'Fuori orario' });
  if (d.cliente.tipo !== 'anonimo' && d.cliente.telefono) {
    voci.push({ etichetta: 'Telefono', valore: telefonoLeggibile(d.cliente.telefono) });
  }

  const scrive =
    azioni.modifica || azioni.nonVenuto || azioni.eraVenuto || azioni.correggi || serieAttiva;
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
      {d.carta && d.cliente.tipo !== 'anonimo' ? (
        <CartaDelCliente
          carta={d.carta}
          nome={nome}
          onPress={() => d.cliente.tipo !== 'anonimo' && onScheda(d.cliente.id)}
        />
      ) : null}
      {correzione ? (
        <AvvisoInLinea tipo={correzione.errore ? 'errore' : 'informazione'}>
          {correzione.testo}
        </AvvisoInLinea>
      ) : rifiuto ? (
        <AvvisoInLinea>{`${rifiuto.titolo}. ${rifiuto.testo}`}</AvvisoInLinea>
      ) : soloLettura && scrive ? (
        <AvvisoInLinea tipo="informazione">
          Senza rete il dettaglio si può solo guardare.
        </AvvisoInLinea>
      ) : null}
      {contatti || azioni.modifica ? (
        <RigaAzioni>
          {contatti ? (
            <TesseraAzione
              titolo="Chiama"
              icona="telefono"
              etichetta={`Chiama ${nome}`}
              onPress={() => apri(contatti.chiama)}
              testID="chiama-cliente"
            />
          ) : null}
          {contatti?.whatsapp ? (
            <TesseraAzione
              titolo="WhatsApp"
              marchio
              etichetta={`Scrivi a ${nome} su WhatsApp`}
              onPress={() => apri(contatti.whatsapp as string)}
              testID="whatsapp-cliente"
            />
          ) : null}
          {azioni.modifica ? (
            <>
              <TesseraAzione
                titolo="Sposta"
                icona="data"
                etichetta="Sposta l’appuntamento"
                disattivato={soloLettura}
                onPress={() => (cambiaSerie ? setVista('quale') : onSposta(d.id))}
                testID="sposta"
              />
              <TesseraAzione
                titolo="Annulla"
                icona="chiudi"
                etichetta="Annulla l’appuntamento"
                pericolo
                disattivato={soloLettura}
                onPress={() => {
                  setRifiuto(null);
                  setVista('annulla');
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
      ) : azioni.correggi ? (
        <Pulsante
          titolo="Correggi"
          variante="secondario"
          disattivato={soloLettura}
          onPress={() => {
            setRifiuto(null);
            setCorrezione(null);
            setVista('correggi');
          }}
          testID="correggi"
        />
      ) : null}
      {ultimoDaRinnovare ? (
        <View style={{ gap: tema.spazio.xs }} testID="rinnova">
          <Testo stile="secondario">{`${testoRinnovo(ultimoDaRinnovare, oggi, annoAdesso)}.`}</Testo>
          <Pulsante
            titolo="Rinnova l’appuntamento fisso"
            variante="secondario"
            disattivato={soloLettura}
            onPress={() => onRinnova(d.id)}
            testID="rinnova-serie"
          />
        </View>
      ) : null}
      {serieAttiva ? (
        <Pulsante
          titolo="Ferma l’appuntamento fisso"
          variante="pericolo"
          disattivato={soloLettura}
          onPress={() => {
            setRifiuto(null);
            setVista('ferma');
          }}
          testID="ferma-serie"
        />
      ) : null}
      {d.storico.length > 0 ? (
        <View style={{ gap: tema.spazio.xs }} testID="storico">
          <Titoletto>Storico</Titoletto>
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

/** "Carta fedeltà · 8 di 10": chi è al banco lo ricorda al cliente; un tocco apre la scheda. */
function CartaDelCliente({
  carta,
  nome,
  onPress,
}: {
  carta: CartaCliente;
  nome: string;
  onPress: () => void;
}) {
  return (
    <GruppoRighe>
      <RigaDiElenco
        titolo="Carta fedeltà"
        sottotitolo={testoCarta(carta)}
        etichetta={`Carta fedeltà, ${testoCarta(carta)}. Apri la scheda di ${nome}`}
        onPress={onPress}
        separatore={false}
        testID="riga-carta"
      />
    </GruppoRighe>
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
