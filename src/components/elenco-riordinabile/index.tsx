// Elenco riordinabile: le righe in un ordine che il proprietario sceglie (servizi, barbieri).
// Ogni riga è una card `superficie`; a destra i comandi per spostarla:
// - sul telefono la maniglia: tenuta premuta un attimo, la riga si solleva e si trascina; le altre
//   fanno posto mentre passa (Reanimated, sul thread dell'interfaccia). Per lo screen reader la
//   maniglia è "regolabile": scorrendo su e giù con un dito (o dal menu delle azioni) la riga
//   sale o scende di un posto;
// - sul sito, dove si usa il mouse o la tastiera, due pulsanti "Sposta su" e "Sposta giù".
// Il nuovo ordine arriva a chi usa l'elenco con `onRiordina`, che lo salva.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  View,
  type PressableStateCallbackType,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icona } from '@/components/icona';
import { tema } from '@/theme';
import { scalaMassimaControlli, useScalaTesto } from '@/theme/scala-sito';

import { destinazione, scostamento, sposta } from './ordine';

export { destinazione, scostamento, sposta } from './ordine';

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

/** Quanto tenere premuta la maniglia prima che la riga si sollevi: un tocco che scorre la pagina non la prende. */
export const attesaPresa = 150;
const curva = Easing.bezier(...tema.movimento.curva);

export type PropsElencoRiordinabile<T> = {
  voci: readonly T[];
  chiave: (voce: T) => string;
  /** Il nome della voce per lo screen reader e i pulsanti: "Sposta su Taglio". */
  nome: (voce: T) => string;
  /** Il contenuto della riga (a sinistra dei comandi). */
  disegna: (voce: T, indice: number) => ReactNode;
  onRiordina: (voci: T[]) => void;
  /** Mentre si salva l'ordine i comandi sono spenti. */
  disattivato?: boolean;
  testID?: string;
};

export function ElencoRiordinabile<T>({
  voci,
  chiave,
  nome,
  disegna,
  onRiordina,
  disattivato = false,
  testID,
}: PropsElencoRiordinabile<T>) {
  const riduciMovimento = useReducedMotion();
  const spazio = tema.spazio.xs;
  // Posizione della riga sollevata (-1: nessuna), dove cadrebbe e di quanto è trascinata.
  const attivo = useSharedValue(-1);
  const arrivo = useSharedValue(-1);
  const spostamento = useSharedValue(0);
  const altezze = useSharedValue<number[]>([]);
  const misure = useRef<number[]>([]);
  // La riga sollevata, per il fondo e l'ombra (un ridisegno all'inizio e uno alla fine).
  const [sollevata, setSollevata] = useState<string | null>(null);

  // iPhone non legge da solo la posizione nuova dopo uno spostamento dallo screen reader.
  const [annuncio, setAnnuncio] = useState<string | null>(null);
  useEffect(() => {
    if (annuncio && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(annuncio);
  }, [annuncio]);

  function muovi(da: number, a: number, annuncia = false) {
    if (da === a || a < 0 || a >= voci.length) return;
    const voce = voci[da];
    onRiordina(sposta(voci, da, a));
    if (annuncia && voce !== undefined) {
      setAnnuncio(`${nome(voce)}: ${a + 1} di ${voci.length}`);
    }
  }

  function prendi(indice: number) {
    const voce = voci[indice];
    setSollevata(voce === undefined ? null : chiave(voce));
  }

  function lascia(da: number, a: number) {
    muovi(da, a);
    attivo.set(-1);
    arrivo.set(-1);
    spostamento.set(0);
    setSollevata(null);
  }

  return (
    <View testID={testID} style={{ gap: spazio }}>
      {voci.map((voce, indice) => {
        const id = chiave(voce);
        const nomeVoce = nome(voce);
        return (
          <RigaRiordinabile
            key={id}
            indice={indice}
            totale={voci.length}
            nome={nomeVoce}
            sollevata={sollevata === id}
            disattivato={disattivato}
            riduciMovimento={riduciMovimento}
            attivo={attivo}
            arrivo={arrivo}
            spostamento={spostamento}
            altezze={altezze}
            spazio={spazio}
            onAltezza={(altezza) => {
              misure.current[indice] = altezza;
              altezze.set(misure.current.slice(0, voci.length));
            }}
            onSposta={(direzione, annuncia) => muovi(indice, indice + direzione, annuncia)}
            onPrendi={() => prendi(indice)}
            onLascia={lascia}
          >
            {disegna(voce, indice)}
          </RigaRiordinabile>
        );
      })}
    </View>
  );
}

type PropsRiga = {
  indice: number;
  totale: number;
  nome: string;
  sollevata: boolean;
  disattivato: boolean;
  riduciMovimento: boolean;
  attivo: SharedValue<number>;
  arrivo: SharedValue<number>;
  spostamento: SharedValue<number>;
  altezze: SharedValue<number[]>;
  spazio: number;
  onAltezza: (altezza: number) => void;
  onSposta: (direzione: 1 | -1, annuncia: boolean) => void;
  onPrendi: () => void;
  onLascia: (da: number, a: number) => void;
  children: ReactNode;
};

function RigaRiordinabile({
  indice,
  totale,
  nome,
  sollevata,
  disattivato,
  riduciMovimento,
  attivo,
  arrivo,
  spostamento,
  altezze,
  spazio,
  onAltezza,
  onSposta,
  onPrendi,
  onLascia,
  children,
}: PropsRiga) {
  const durata = riduciMovimento ? 0 : tema.movimento.rapido;
  // Con il testo molto grande i comandi vanno sotto il contenuto: accanto spezzerebbero le parole.
  const inColonna = useScalaTesto() >= scalaMassimaControlli;

  const trascina = Gesture.Pan()
    .enabled(!disattivato && Platform.OS !== 'web')
    .withTestId(`trascina-${indice}`)
    .activateAfterLongPress(attesaPresa)
    .onStart(() => {
      attivo.set(indice);
      arrivo.set(indice);
      scheduleOnRN(onPrendi);
    })
    .onUpdate((evento) => {
      spostamento.set(evento.translationY);
      arrivo.set(destinazione(altezze.get(), spazio, indice, evento.translationY));
    })
    .onFinalize(() => {
      if (attivo.get() !== indice) return;
      scheduleOnRN(onLascia, indice, arrivo.get());
    });

  const stile = useAnimatedStyle(() => {
    const da = attivo.get();
    if (da === indice) {
      return { transform: [{ translateY: spostamento.get() }], zIndex: 1 };
    }
    const scosta = scostamento(altezze.get(), spazio, da, arrivo.get(), indice);
    return {
      transform: [
        { translateY: da < 0 ? 0 : withTiming(scosta, { duration: durata, easing: curva }) },
      ],
      zIndex: 0,
    };
  });

  const primo = indice === 0;
  const ultimo = indice === totale - 1;
  return (
    <Animated.View
      testID={`riga-riordinabile-${indice}`}
      onLayout={(evento) => onAltezza(evento.nativeEvent.layout.height)}
      style={[
        {
          flexDirection: inColonna ? 'column' : 'row',
          alignItems: inColonna ? 'stretch' : 'center',
          gap: tema.spazio.xs,
          paddingLeft: tema.spazio.m,
          paddingRight: tema.spazio.xxs,
          paddingVertical: tema.spazio.xs,
          minHeight: tema.misura.pulsanteSecondario + tema.spazio.s,
          borderRadius: tema.raggio.riga,
          borderWidth: 1,
          borderColor: sollevata ? tema.colori.bordoForte : tema.colori.bordo,
          backgroundColor: sollevata ? tema.colori.superficieAlta : tema.colori.superficie,
          boxShadow: sollevata ? tema.ombra.sospeso : undefined,
        },
        stile,
      ]}
    >
      <View style={inColonna ? { paddingTop: tema.spazio.xs } : { flex: 1, minWidth: 0 }}>
        {children}
      </View>
      {Platform.OS === 'web' ? (
        <View style={{ flexDirection: 'row', alignSelf: 'flex-end' }}>
          <PulsanteSposta
            icona="su"
            etichetta={`Sposta su ${nome}`}
            fermo={disattivato || primo}
            onPress={() => onSposta(-1, false)}
          />
          <PulsanteSposta
            icona="giu"
            etichetta={`Sposta giù ${nome}`}
            fermo={disattivato || ultimo}
            onPress={() => onSposta(1, false)}
          />
        </View>
      ) : (
        <GestureDetector gesture={trascina}>
          <View
            testID={`maniglia-${indice}`}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={`Sposta ${nome}`}
            accessibilityValue={{ text: `${indice + 1} di ${totale}` }}
            accessibilityHint="Scorri su o giù con un dito per cambiare posto, oppure tieni premuto e trascina."
            aria-disabled={disattivato}
            accessibilityActions={[
              { name: 'increment', label: 'Sposta giù' },
              { name: 'decrement', label: 'Sposta su' },
            ]}
            onAccessibilityAction={({ nativeEvent }) => {
              if (disattivato) return;
              if (nativeEvent.actionName === 'decrement' && !primo) onSposta(-1, true);
              if (nativeEvent.actionName === 'increment' && !ultimo) onSposta(1, true);
            }}
            style={{
              width: tema.misura.areaToccabileMinima,
              minHeight: tema.misura.areaToccabileMinima,
              alignSelf: 'flex-end',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: disattivato ? tema.opacita.disattivato : 1,
            }}
          >
            <Icona nome="trascina" colore="testoSecondario" decorativa />
          </View>
        </GestureDetector>
      )}
    </Animated.View>
  );
}

function PulsanteSposta({
  icona,
  etichetta,
  fermo,
  onPress,
}: {
  icona: 'su' | 'giu';
  etichetta: string;
  fermo: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={fermo}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      aria-disabled={fermo}
      style={(stato: StatoPressione) => ({
        width: tema.misura.areaToccabileMinima,
        height: tema.misura.areaToccabileMinima,
        borderRadius: tema.raggio.controllo,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: stato.hovered && !fermo ? tema.colori.superficieAlta : 'transparent',
        opacity: fermo ? tema.opacita.disattivato : stato.pressed ? tema.opacita.premuto : 1,
      })}
    >
      <Icona nome={icona} colore="testo" decorativa />
    </Pressable>
  );
}
