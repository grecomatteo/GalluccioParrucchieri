// La fila dei giorni dell'agenda (telefono in verticale): scorre libera con il dito, come le date di
// Prenota, anche oltre la settimana. Scorrerla non cambia giorno: lo fa il tocco su una tessera. Il
// giorno aperto resta sempre in vista: se la sua tessera e le due vicine si vedono già la fila sta
// ferma (0.3.0-P28), altrimenti torna al centro, anche da "Oggi", dalle frecce o trascinando la
// griglia; sopra c'è il mese dei giorni in vista, che scorrendo può non essere più quello aperto.
// Le tessere hanno tutte la stessa larghezza: la lista sa dove sta ogni giorno senza misurarlo e
// disegna solo quelli vicini, quindi un anno avanti e uno indietro non pesano.
import { useIsFocused } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, useWindowDimensions, View, type ListViewToken } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { GruppoScelte } from '@/components/gruppo-scelte';
import { TesseraGiorno } from '@/components/tessera-giorno';
import { Etichetta } from '@/components/testo';
import { giornoSettimana, numeroGiorno, settimanaDi, titoloGiorno } from '@/lib/gestionale/giorni';
import { useLettoreSchermo } from '@/lib/lettore-schermo';
import { aggiungiGiorni, giorniTra } from '@/lib/prenotazione/orari';
import { nomeMese, siglaGiorno } from '@/lib/salone/fuso';
import { tema } from '@/theme';
import { useScalaTesto } from '@/theme/scala-sito';

/** Giorni raggiungibili con il dito prima e dopo quello da cui parte la fila. */
const raggio = 371;
/** Avvicinandosi così tanto alla fine (con le frecce o dall'indirizzo) la fila riparte da lì. */
const margineFine = 21;
/** Larghezza di "MAR", la sigla più larga, con il testo normale. */
const larghezzaSigla = 32;

const inVista = { itemVisiblePercentThreshold: 60 };
const chiavePosto = (posto: number) => String(posto);

export type PropsStrisciaGiorni = {
  giorno: string;
  oggi: string | null;
  onGiorno: (giorno: string) => void;
};

export function StrisciaGiorni({ giorno, oggi, onGiorno }: PropsStrisciaGiorni) {
  // Il giorno al centro della lista: resta fermo mentre si cambia giorno, così la fila non riparte.
  const [ancora, setAncora] = useState(giorno);
  if (Math.abs(giorniTra(ancora, giorno)) > raggio - margineFine) setAncora(giorno);
  // Con lo screen reader si passa da un giorno all'altro in fila: due anni di giorni non finirebbero
  // mai, quindi resta la settimana e per le altre ci sono le frecce.
  const lettore = useLettoreSchermo();
  const primo = lettore ? (settimanaDi(giorno)[0] ?? giorno) : aggiungiGiorni(ancora, -raggio);
  const quanti = lettore ? 7 : raggio * 2 + 1;
  return (
    <Fila
      key={`${primo}:${quanti}`}
      primo={primo}
      quanti={quanti}
      giorno={giorno}
      oggi={oggi}
      onGiorno={onGiorno}
    />
  );
}

function Fila({
  primo,
  quanti,
  giorno,
  oggi,
  onGiorno,
}: PropsStrisciaGiorni & { primo: string; quanti: number }) {
  const posti = useMemo(() => Array.from({ length: quanti }, (_, i) => i), [quanti]);
  const { width: finestra } = useWindowDimensions();
  const scala = useScalaTesto();
  const riduciMovimento = useReducedMotion();
  const larghezza = Math.ceil(larghezzaSigla * Math.max(1, scala)) + tema.spazio.xs * 2;
  const passo = larghezza + tema.spazio.xs;
  // Quante tessere stanno prima di quella aperta quando è al centro.
  const prima = Math.max(
    0,
    Math.floor((finestra - tema.spazio.margineSchermata * 2 - larghezza) / 2 / passo),
  );
  const scelto = giorniTra(primo, giorno);
  const centro = Math.max(0, scelto - prima);

  const lista = useRef<FlatList<number>>(null);
  // Con una pagina aperta sopra dall'indirizzo la fila nasce senza misure, e la posizione iniziale
  // vale solo quando si vede: finché non succede segue il giorno, poi si scorre.
  const [misurata, setMisurata] = useState(false);
  const [inizio, setInizio] = useState(centro);
  if (!misurata && inizio !== centro) setInizio(centro);
  const centrato = useRef(inizio);
  const aSchermo = useIsFocused();
  /** La prima e l'ultima tessera in vista. */
  const vista = useRef<{ da: number; a: number } | null>(null);
  useEffect(() => {
    // Un giorno cambiato mentre l'agenda è coperta (un appuntamento appena segnato) si centra al
    // ritorno: sul sito una pagina nascosta non scorre.
    if (misurata && (!aSchermo || centrato.current === centro)) return;
    centrato.current = centro;
    if (!misurata) return;
    const v = vista.current;
    if (v && scelto > v.da && scelto < v.a) return;
    lista.current?.scrollToIndex({ index: centro, animated: !riduciMovimento });
  }, [centro, scelto, aSchermo, misurata, riduciMovimento]);

  // Il mese del giorno aperto finché si vede, poi quello al centro della fila.
  const aperto = useRef(scelto);
  useEffect(() => {
    aperto.current = scelto;
  }, [scelto]);
  const [mese, setMese] = useState(() => meseDi(giorno));
  const [giornoDelMese, setGiornoDelMese] = useState(giorno);
  if (giornoDelMese !== giorno) {
    setGiornoDelMese(giorno);
    setMese(meseDi(giorno));
  }
  const suVista = useCallback(
    ({ viewableItems }: { viewableItems: ListViewToken[] }) => {
      const visti = viewableItems.map((v) => v.item as number);
      const [da, a] = [visti[0], visti.at(-1)];
      if (da !== undefined && a !== undefined) vista.current = { da, a };
      const posto = visti.includes(aperto.current)
        ? aperto.current
        : visti[Math.floor(visti.length / 2)];
      if (posto !== undefined) setMese(meseDi(aggiungiGiorni(primo, posto)));
    },
    [primo],
  );

  const misura = useCallback(
    (_: unknown, indice: number) => ({ length: passo, offset: passo * indice, index: indice }),
    [passo],
  );
  const stileTessera = useMemo(() => ({ width: larghezza }), [larghezza]);

  return (
    <View style={{ gap: tema.spazio.xs }}>
      <Etichetta>{titoloMese(mese, oggi)}</Etichetta>
      <GruppoScelte nome="Giorno">
        <FlatList
          ref={lista}
          key={inizio}
          onLayout={(e) => setMisurata((gia) => gia || e.nativeEvent.layout.width > 0)}
          testID="agenda-striscia"
          horizontal
          data={posti}
          keyExtractor={chiavePosto}
          getItemLayout={misura}
          initialScrollIndex={inizio}
          initialNumToRender={12}
          windowSize={5}
          showsHorizontalScrollIndicator={false}
          onViewableItemsChanged={suVista}
          viewabilityConfig={inVista}
          style={{ marginHorizontal: -tema.spazio.margineSchermata }}
          contentContainerStyle={{
            paddingHorizontal: tema.spazio.margineSchermata,
            gap: tema.spazio.xs,
          }}
          renderItem={({ item }) => {
            const g = aggiungiGiorni(primo, item);
            return (
              <Giorno
                giorno={g}
                eOggi={g === oggi}
                selezionato={g === giorno}
                onGiorno={onGiorno}
                stile={stileTessera}
              />
            );
          }}
        />
      </GruppoScelte>
    </View>
  );
}

// `memo`: cambiando giorno si ridisegnano solo la tessera di prima e quella nuova.
const Giorno = memo(function Giorno({
  giorno,
  eOggi,
  selezionato,
  onGiorno,
  stile,
}: {
  giorno: string;
  eOggi: boolean;
  selezionato: boolean;
  onGiorno: (giorno: string) => void;
  stile: { width: number };
}) {
  return (
    <TesseraGiorno
      testID={`agenda-giorno-${giorno}`}
      sigla={siglaGiorno(giornoSettimana(giorno))}
      numero={numeroGiorno(giorno)}
      selezionato={selezionato}
      onPress={() => onGiorno(giorno)}
      etichetta={eOggi ? `${titoloGiorno(giorno)}, oggi` : titoloGiorno(giorno)}
      style={stile}
    />
  );
});

/** "2026-12": il mese di un giorno. */
const meseDi = (giorno: string) => giorno.slice(0, 7);

/** "dicembre" (il maiuscolo lo fa lo stile), o "gennaio 2027" se non è l'anno di oggi. */
function titoloMese(mese: string, oggi: string | null): string {
  const [anno, numero] = mese.split('-');
  const nome = nomeMese(Number(numero));
  return oggi?.startsWith(`${anno}-`) ? nome : `${nome} ${anno}`;
}
