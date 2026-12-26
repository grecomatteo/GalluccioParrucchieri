// Intervallo di date: "Dal" e "Al", due campi uno accanto all'altro (uno sotto l'altro quando il
// testo è grande). Toccandone uno si apre il pannello dal basso con il calendario del mese, giorni
// alti 44; scelto il giorno il pannello si chiude. Nel calendario di "Al" i giorni prima di "Dal"
// e oltre il massimo sono spenti; se si sposta "Dal" dopo "Al" (o troppo lontano), "Al" lo segue.
// Lo usano le chiusure (schermata 41) e i periodi degli orari (al massimo 366 giorni).
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  View,
  type PressableStateCallbackType,
} from 'react-native';

import { Icona } from '@/components/icona';
import {
  aggiungiGiorni,
  confrontaDate,
  etichettaGiorno,
  giornoDellaSettimana,
  giorniCompresi,
  MiniCalendario,
  type DataCalendario,
  type Mese,
} from '@/components/mini-calendario';
import { PannelloDalBasso } from '@/components/pannello';
import { Testo } from '@/components/testo';
import { nomeMese, siglaGiorno, type Giorno } from '@/lib/salone/fuso';
import { tema } from '@/theme';
import { useScalaTesto } from '@/theme/scala-sito';

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

export type Intervallo = { dal: DataCalendario; al: DataCalendario };

export type PropsIntervalloDate = {
  dal: DataCalendario;
  al: DataCalendario;
  onCambia: (intervallo: Intervallo) => void;
  /** Oggi nel fuso del salone (in oro nel calendario). */
  oggi: DataCalendario;
  /** Il primo giorno che si può scegliere (per esempio oggi); di partenza nessun limite. */
  primo?: DataCalendario;
  /** Quanti giorni al massimo, compresi il primo e l'ultimo. Di partenza 366. */
  massimoGiorni?: number;
  etichettaDal?: string;
  etichettaAl?: string;
  errore?: string | null;
  disattivato?: boolean;
  testID?: string;
};

/** "Gio 10 dicembre": il giorno scritto nel campo. */
export function giornoBreve(data: DataCalendario): string {
  return `${siglaGiorno(giornoDellaSettimana(data) as Giorno)} ${data.giorno} ${nomeMese(data.mese).slice(0, 3)}`;
}

/**
 * Il nuovo intervallo dopo aver scelto `giorno` come inizio o come fine. "Al" segue "Dal" quando
 * l'intervallo non sarebbe più valido (fine prima dell'inizio, o più lungo del massimo).
 */
export function scegliGiorno(
  { dal, al }: Intervallo,
  quale: 'dal' | 'al',
  giorno: DataCalendario,
  massimoGiorni: number,
): Intervallo {
  if (quale === 'al') return { dal, al: giorno };
  const valido = confrontaDate(al, giorno) >= 0 && giorniCompresi(giorno, al) <= massimoGiorni;
  return { dal: giorno, al: valido ? al : giorno };
}

export function IntervalloDate({
  dal,
  al,
  onCambia,
  oggi,
  primo,
  massimoGiorni = 366,
  etichettaDal = 'Dal',
  etichettaAl = 'Al',
  errore,
  disattivato = false,
  testID,
}: PropsIntervalloDate) {
  // Quale campo ha aperto il calendario resta anche mentre il pannello scende chiudendosi: titolo,
  // giorno scelto e giorni spenti non cambiano sotto gli occhi.
  const [quale, setQuale] = useState<'dal' | 'al'>('dal');
  const [visibile, setVisibile] = useState(false);
  const [mese, setMese] = useState<Mese>({ anno: dal.anno, mese: dal.mese });
  const ultimoAmmesso = aggiungiGiorni(dal, massimoGiorni - 1);

  function apri(campo: 'dal' | 'al') {
    const data = campo === 'dal' ? dal : al;
    setMese({ anno: data.anno, mese: data.mese });
    setQuale(campo);
    setVisibile(true);
  }

  function ammesso(giorno: DataCalendario): boolean {
    if (primo && confrontaDate(giorno, primo) < 0) return false;
    if (quale !== 'al') return true;
    return confrontaDate(giorno, dal) >= 0 && confrontaDate(giorno, ultimoAmmesso) <= 0;
  }

  const giorni = giorniCompresi(dal, al);
  const testoGiorni = giorni === 1 ? '1 giorno' : `${giorni} giorni`;
  // iPhone non legge da solo il conto che cambia; al primo disegno non si annuncia niente.
  const primoDisegno = useRef(true);
  useEffect(() => {
    if (primoDisegno.current) {
      primoDisegno.current = false;
      return;
    }
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(testoGiorni);
  }, [testoGiorni]);
  return (
    <View testID={testID} style={{ gap: tema.spazio.xs }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.s }}>
        <CampoGiorno
          etichetta={etichettaDal}
          data={dal}
          oggi={oggi}
          errore={Boolean(errore)}
          disattivato={disattivato}
          onPress={() => apri('dal')}
          testID="intervallo-dal"
        />
        <CampoGiorno
          etichetta={etichettaAl}
          data={al}
          oggi={oggi}
          errore={Boolean(errore)}
          disattivato={disattivato}
          onPress={() => apri('al')}
          testID="intervallo-al"
        />
      </View>
      {errore ? (
        <View
          accessible
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          style={{ flexDirection: 'row', gap: tema.spazio.xs, alignItems: 'center' }}
        >
          <Icona nome="errore" colore="pericolo" decorativa />
          <Testo stile="secondario" colore="pericolo" style={{ flex: 1 }}>
            {errore}
          </Testo>
        </View>
      ) : (
        <Testo stile="secondario" cifreFisse accessibilityLiveRegion="polite" aria-live="polite">
          {testoGiorni}
        </Testo>
      )}
      <PannelloDalBasso
        visibile={visibile}
        onChiudi={() => setVisibile(false)}
        titolo={quale === 'al' ? `${etichettaAl} giorno` : `${etichettaDal} giorno`}
      >
        <MiniCalendario
          testID="intervallo-calendario"
          mese={mese}
          oggi={oggi}
          selezionato={quale === 'al' ? al : dal}
          onCambiaMese={setMese}
          onSeleziona={(giorno) => {
            if (!visibile) return;
            onCambia(scegliGiorno({ dal, al }, quale, giorno, massimoGiorni));
            setVisibile(false);
          }}
          ammesso={ammesso}
          grande
        />
      </PannelloDalBasso>
    </View>
  );
}

/** Un giorno solo, scritto in un campo che apre il calendario: lo usa anche chi ne sceglie uno. */
export function CampoGiorno({
  etichetta,
  data,
  oggi,
  errore,
  disattivato,
  onPress,
  testID,
}: {
  etichetta: string;
  data: DataCalendario;
  oggi: DataCalendario;
  errore: boolean;
  disattivato: boolean;
  onPress: () => void;
  testID: string;
}) {
  // Con il testo grande i due campi vanno uno sotto l'altro, prima che "dicembre" si spezzi.
  const larghezza = larghezzaCampo * Math.max(1, useScalaTesto());
  return (
    <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: larghezza, gap: tema.spazio.xs }}>
      <Testo stile="secondario" colore="testo" aria-hidden>
        {etichetta}
      </Testo>
      <Pressable
        testID={testID}
        onPress={onPress}
        disabled={disattivato}
        accessibilityRole="button"
        accessibilityLabel={`${etichetta}, ${etichettaGiorno(data, oggi).toLowerCase()}`}
        accessibilityHint="Apre il calendario per cambiare il giorno"
        aria-disabled={disattivato}
        style={(stato: StatoPressione) => ({
          minHeight: tema.misura.campo,
          flexDirection: 'row',
          alignItems: 'center',
          gap: tema.spazio.xs,
          paddingHorizontal: tema.spazio.m,
          paddingVertical: tema.spazio.s,
          borderRadius: tema.raggio.controllo,
          borderWidth: 1,
          borderColor: errore ? tema.colori.pericolo : tema.colori.bordoForte,
          backgroundColor:
            stato.hovered && !disattivato ? tema.colori.superficieAlta : tema.colori.superficie,
          opacity: disattivato
            ? tema.opacita.disattivato
            : stato.pressed
              ? tema.opacita.premuto
              : 1,
        })}
      >
        <Icona nome="data" colore="testoSecondario" decorativa />
        <Testo stile="corpo" style={{ flex: 1 }}>
          {giornoBreve(data)}
        </Testo>
      </Pressable>
    </View>
  );
}

/**
 * Sotto questa larghezza (per il testo normale; cresce con il testo di sistema) i due campi vanno
 * uno sotto l'altro: "Gio 10 dicembre" ci sta su due righe senza spezzare le parole.
 */
const larghezzaCampo = 150;
