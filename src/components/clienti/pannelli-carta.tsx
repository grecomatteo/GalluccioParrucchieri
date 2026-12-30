// I pannelli che cambiano la carta dalla scheda del cliente: timbri a mano, "Usa il premio senza QR"
// e "Rimetti il premio". Ogni pannello dice prima cosa succederà; le regole le applica il server
// (migrazione 0055).
import * as Crypto from 'expo-crypto';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { fraseSconto } from '@/components/carta-fedelta/testi';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { Regolatore } from '@/components/regolatore';
import { Segmenti } from '@/components/segmenti';
import { Testo } from '@/components/testo';
import {
  anteprimaRimetti,
  anteprimaTimbri,
  esitoIncerto,
  massimoDaAggiungere,
  massimoDaTogliere,
  testoErroreCarta,
  testoEsitoTimbri,
  useMuoviTimbri,
  useRimettiPremio,
  useSoloLettura,
  useUsaPremio,
  type CartaCliente,
  type PremioPronto,
} from '@/lib/gestionale';
import { tema } from '@/theme';

type Comuni = {
  carta: CartaCliente;
  fuso: string;
  adesso: Date;
  onChiudi: () => void;
  /** Chiude il pannello e scrive com'è andata sulla scheda. */
  onEsito: (testo: string, errore: boolean) => void;
};

const versi = [
  { valore: 'aggiungi', titolo: 'Aggiungi' },
  { valore: 'togli', titolo: 'Togli' },
] as const;
type Verso = (typeof versi)[number]['valore'];

const quantiTimbri = (n: number) => (n === 1 ? '1 timbro' : `${n} timbri`);
const leggiNumero = (t: string) => (/^\d{1,3}$/.test(t.trim()) ? Number(t.trim()) : null);

export function PannelloTimbri({
  visibile,
  cliente,
  ...comuni
}: Comuni & { visibile: boolean; cliente: string }) {
  const [occupato, setOccupato] = useState(false);
  // Uscire dopo un esito incerto vuol dire non saperlo: lo si scrive, invece di lasciar rifare.
  const [incerto, setIncerto] = useState(false);
  function chiudi() {
    if (incerto) {
      comuni.onEsito(
        'Non sappiamo se i timbri sono arrivati. Prima di riprovare guarda la carta e lo storico.',
        true,
      );
    } else comuni.onChiudi();
    setIncerto(false);
  }
  return (
    <PannelloDalBasso
      visibile={visibile}
      onChiudi={chiudi}
      chiudibile={!occupato}
      titolo={comuni.carta.pronti.length > 0 ? 'Togli timbri' : 'Aggiungi o togli timbri'}
    >
      {visibile ? (
        <ModuloTimbri
          {...comuni}
          cliente={cliente}
          onOccupato={setOccupato}
          onIncerto={setIncerto}
          onChiudi={chiudi}
        />
      ) : null}
    </PannelloDalBasso>
  );
}

function ModuloTimbri({
  cliente,
  carta,
  fuso,
  adesso,
  onOccupato,
  onIncerto,
  onChiudi,
  onEsito,
}: Comuni & {
  cliente: string;
  onOccupato: (occupato: boolean) => void;
  onIncerto: (incerto: boolean) => void;
}) {
  const muovi = useMuoviTimbri();
  const soloLettura = useSoloLettura();
  // Una per apertura: un nuovo tentativo porta lo stesso id e il server non conta due volte.
  const [richiesta] = useState(() => Crypto.randomUUID());
  const [scelto, setScelto] = useState<Verso>('aggiungi');
  const [numero, setNumero] = useState(1);
  const [errore, setErrore] = useState<string | null>(null);
  // Mandata senza risposta: resta com'era, si può solo ripetere. Con un altro numero lo stesso id
  // sarebbe rifiutato, e con un altro id si conterebbe due volte.
  const [mandati, setMandati] = useState<number | null>(null);
  const inVolo = useRef(false);

  // La carta può cambiare con il pannello aperto (un collega, un taglio confermato): i limiti si
  // rifanno su quella di adesso.
  const aggiungibili = massimoDaAggiungere(carta);
  const toglibili = massimoDaTogliere(carta);
  const verso: Verso = aggiungibili === 0 ? 'togli' : toglibili === 0 ? 'aggiungi' : scelto;
  const massimo = verso === 'aggiungi' ? aggiungibili : toglibili;
  const quanti = Math.min(numero, massimo);
  const conSegno = mandati ?? (verso === 'aggiungi' ? quanti : -quanti);
  const n = Math.abs(conSegno);
  const spento = soloLettura && mandati === null;

  function manda() {
    if (inVolo.current) return;
    inVolo.current = true;
    setErrore(null);
    onOccupato(true);
    muovi.mutate(
      { cliente, quanti: conSegno, richiesta },
      {
        onSuccess: (e) => {
          onIncerto(false);
          onEsito(testoEsitoTimbri(conSegno, e, carta.totale), false);
        },
        onError: (e) => {
          const incerto = esitoIncerto(e);
          // Dopo un esito incerto anche un "senza rete" lascia il dubbio di prima.
          if (incerto) {
            setMandati(conSegno);
            onIncerto(true);
          }
          setErrore(testoErroreCarta(e, fuso, adesso));
        },
        onSettled: () => {
          inVolo.current = false;
          onOccupato(false);
        },
      },
    );
  }

  return (
    <View style={{ gap: tema.spazio.m }} testID="pannello-timbri">
      {mandati === null ? (
        <>
          {aggiungibili > 0 && toglibili > 0 ? (
            <Segmenti
              etichetta="Aggiungi o togli"
              voci={versi}
              scelto={verso}
              onCambia={setScelto}
            />
          ) : null}
          <Regolatore
            etichetta="Quanti timbri"
            valore={quanti}
            onCambia={setNumero}
            passo={1}
            minimo={1}
            massimo={massimo}
            scrivi={String}
            leggi={leggiNumero}
            perEsteso={quantiTimbri}
            nomePasso="1 timbro"
            esempio="Scrivi un numero, come 3."
            disattivato={muovi.isPending}
            testID="quanti-timbri"
          />
          <Testo testID="anteprima-timbri">{anteprimaTimbri(carta, conSegno)}</Testo>
        </>
      ) : null}
      {errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
      {spento && !errore && !muovi.isPending ? (
        <AvvisoInLinea tipo="informazione">
          Senza rete i timbri non si possono cambiare.
        </AvvisoInLinea>
      ) : null}
      <Pulsante
        titolo={`${conSegno > 0 ? 'Aggiungi' : 'Togli'} ${quantiTimbri(n)}`}
        onPress={manda}
        inCaricamento={muovi.isPending}
        disattivato={spento}
        testID="conferma-timbri"
      />
      <Pulsante
        titolo="Lascia com’è"
        variante="secondario"
        onPress={onChiudi}
        disattivato={muovi.isPending}
      />
    </View>
  );
}

export type AzionePremio =
  { azione: 'usa'; premio: PremioPronto } | { azione: 'rimetti'; id: string; sconto: number };

export function PannelloPremio({
  azione,
  nome,
  ...comuni
}: Comuni & { azione: AzionePremio | null; nome: string }) {
  const [occupato, setOccupato] = useState(false);
  return (
    <PannelloDalBasso
      visibile={azione !== null}
      onChiudi={comuni.onChiudi}
      chiudibile={!occupato}
      titolo={azione?.azione === 'rimetti' ? 'Rimettere lo sconto?' : 'Usare lo sconto?'}
    >
      {azione ? (
        <DomandaPremio {...comuni} azione={azione} nome={nome} onOccupato={setOccupato} />
      ) : null}
    </PannelloDalBasso>
  );
}

function DomandaPremio({
  azione,
  nome,
  carta,
  fuso,
  adesso,
  onOccupato,
  onChiudi,
  onEsito,
}: Comuni & {
  azione: AzionePremio;
  nome: string;
  onOccupato: (occupato: boolean) => void;
}) {
  const usa = useUsaPremio();
  const rimetti = useRimettiPremio();
  const soloLettura = useSoloLettura();
  const [errore, setErrore] = useState<string | null>(null);
  const inVolo = useRef(false);
  const siUsa = azione.azione === 'usa';
  const operazione = siUsa ? usa : rimetti;
  const altri = carta.pronti.length - 1;
  const spento = soloLettura && !errore;

  function manda() {
    if (inVolo.current) return;
    inVolo.current = true;
    setErrore(null);
    onOccupato(true);
    // Ripetere è sicuro: chi l'ha appena usato riceve lo stesso esito, e un premio già rimesso resta.
    operazione.mutate(
      { premio: azione.azione === 'usa' ? azione.premio.id : azione.id },
      {
        onSuccess: () =>
          onEsito(
            siUsa
              ? `Segnato come usato: applica lo sconto a ${nome}.`
              : 'Sconto rimesso: la carta è di nuovo piena.',
            false,
          ),
        onError: (e) => {
          const testo = testoErroreCarta(e, fuso, adesso);
          // Un rifiuto è definitivo e la scheda si è già riletta; senza risposta si riprova qui.
          if (esitoIncerto(e)) setErrore(testo);
          else onEsito(testo, true);
        },
        onSettled: () => {
          inVolo.current = false;
          onOccupato(false);
        },
      },
    );
  }

  return (
    <View style={{ gap: tema.spazio.m }} testID="domanda-premio">
      {azione.azione === 'usa' ? (
        <>
          <Testo>{fraseSconto(azione.premio)}</Testo>
          <Testo colore="testoSecondario">
            {altri > 0
              ? `Per chi non ha l’app o il telefono con sé. Dopo ${altri === 1 ? 'ne resta un altro' : `ne restano altri ${altri}`} da usare.`
              : 'Per chi non ha l’app o il telefono con sé. Dopo, la carta riparte da zero.'}
          </Testo>
        </>
      ) : (
        <Testo colore="testoSecondario" testID="anteprima-rimetti">
          {anteprimaRimetti(carta)}
        </Testo>
      )}
      {errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
      {spento && !operazione.isPending ? (
        <AvvisoInLinea tipo="informazione">
          {siUsa
            ? 'Senza rete lo sconto non si può usare.'
            : 'Senza rete lo sconto non si può rimettere.'}
        </AvvisoInLinea>
      ) : null}
      <Pulsante
        titolo={siUsa ? 'Sì, usa lo sconto' : 'Sì, rimetti lo sconto'}
        onPress={manda}
        inCaricamento={operazione.isPending}
        disattivato={spento}
        testID="conferma-premio"
      />
      <Pulsante
        titolo="Lascia com’è"
        variante="secondario"
        onPress={onChiudi}
        disattivato={operazione.isPending}
      />
    </View>
  );
}
