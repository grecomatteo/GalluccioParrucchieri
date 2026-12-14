// Elenco riordinabile: le righe in un ordine che il proprietario sceglie (servizi, barbieri).
// Ogni riga è una card `superficie`; a destra i comandi per spostarla:
// - sul telefono la maniglia: tenuta premuta un attimo, la riga si solleva e si trascina; le altre
//   fanno posto mentre passa (Reanimated, sul thread dell'interfaccia). Per lo screen reader la
//   maniglia è "regolabile": scorrendo su e giù con un dito (o dal menu delle azioni) la riga
//   sale o scende di un posto;
// - sul sito, dove si usa il mouse o la tastiera, due pulsanti "Sposta su" e "Sposta giù".
// Il nuovo ordine arriva a chi usa l'elenco con `onRiordina`, che lo salva.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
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
import { Testo } from '@/components/testo';
import { tema } from '@/theme';
import { scalaMassimaControlli, useScalaTesto } from '@/theme/scala-sito';

import { destinazione, distanza, scostamento, sposta } from './ordine';

export { destinazione, distanza, scostamento, sposta } from './ordine';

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
  /**
   * Il nuovo ordine. Chi usa l'elenco aggiorna `voci` subito (in modo ottimistico) e salva dopo:
   * la riga lasciata resta al suo posto nuovo solo se `voci` arriva già riordinato; altrimenti
   * torna al posto di prima finché `voci` non cambia.
   */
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
  // La riga sollevata si riconosce dalla chiave, non dalla posizione: se `voci` cambia mentre si
  // trascina (un servizio aggiunto da un altro telefono) la presa resta sulla voce giusta.
  const presa = useSharedValue('');
  const chiavi = useSharedValue<string[]>([]);
  // Dove cadrebbe la riga sollevata e di quanto è trascinata.
  const arrivo = useSharedValue(-1);
  const spostamento = useSharedValue(0);
  const altezze = useSharedValue<number[]>([]);
  // Le altezze per chiave: un riordino o una voce tolta non le mescolano.
  const misure = useRef(new Map<string, number>());
  // La riga sollevata, per il fondo e l'ombra (un ridisegno all'inizio e uno alla fine). Vale
  // solo per l'ordine in cui è stata presa: se l'elenco cambia, la presa è annullata.
  const [sollevata, setSollevata] = useState<{ id: string; firma: string } | null>(null);
  // Cresce a ogni rilascio: dopo il ridisegno con il nuovo ordine la presa si azzera.
  const [rilasci, setRilasci] = useState(0);

  const ordine = voci.map(chiave);
  const firma = ordine.join('\n');
  // Dopo ogni cambiamento di `voci` (e dopo ogni rilascio) le chiavi e le altezze tornano in
  // ordine; una presa su una voce che non c'è più si annulla. Prima del disegno, così le righe
  // non mostrano per un fotogramma lo scostamento del vecchio ordine.
  useLayoutEffect(() => {
    const elenco = firma ? firma.split('\n') : [];
    for (const k of [...misure.current.keys()]) if (!elenco.includes(k)) misure.current.delete(k);
    chiavi.set(elenco);
    altezze.set(elenco.map((k) => misure.current.get(k) ?? 0));
    presa.set('');
    arrivo.set(-1);
    spostamento.set(0);
  }, [firma, rilasci, chiavi, altezze, presa, arrivo, spostamento]);

  // iPhone e Android non leggono da soli la posizione nuova; sul sito la legge la regione "live".
  const [annuncio, setAnnuncio] = useState<string | null>(null);
  useEffect(() => {
    if (annuncio && Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(annuncio);
  }, [annuncio]);

  function muovi(da: number, a: number, annuncia = false) {
    if (da === a || da < 0 || a < 0 || a >= voci.length) return;
    const voce = voci[da];
    onRiordina(sposta(voci, da, a));
    if (annuncia && voce !== undefined) {
      setAnnuncio(`${nome(voce)}: ${a + 1} di ${voci.length}`);
    }
  }

  function prendi(id: string) {
    setSollevata({ id, firma });
  }

  function lascia(id: string, a: number) {
    muovi(ordine.indexOf(id), a);
    setSollevata(null);
    setRilasci((n) => n + 1);
  }

  function misura(id: string, altezza: number) {
    if (misure.current.get(id) === altezza) return;
    misure.current.set(id, altezza);
    altezze.set(ordine.map((k) => misure.current.get(k) ?? 0));
  }

  return (
    <View testID={testID} style={{ gap: spazio }}>
      {voci.map((voce, indice) => {
        const id = chiave(voce);
        const nomeVoce = nome(voce);
        return (
          <RigaRiordinabile
            key={id}
            id={id}
            indice={indice}
            totale={voci.length}
            nome={nomeVoce}
            sollevata={sollevata?.id === id && sollevata.firma === firma}
            disattivato={disattivato}
            riduciMovimento={riduciMovimento}
            presa={presa}
            chiavi={chiavi}
            arrivo={arrivo}
            spostamento={spostamento}
            altezze={altezze}
            spazio={spazio}
            onAltezza={(altezza) => misura(id, altezza)}
            onSposta={(direzione, annuncia) => muovi(indice, indice + direzione, annuncia)}
            onPrendi={prendi}
            onLascia={lascia}
          >
            {disegna(voce, indice)}
          </RigaRiordinabile>
        );
      })}
      {Platform.OS === 'web' ? (
        // Fuori dalla vista ma letta dallo screen reader del computer dopo "Sposta su".
        <View style={nascosto}>
          <Testo stile="secondario" aria-live="polite">
            {annuncio ?? ''}
          </Testo>
        </View>
      ) : null}
    </View>
  );
}

const nascosto = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  opacity: 0,
} as const;

type PropsRiga = {
  id: string;
  indice: number;
  totale: number;
  nome: string;
  sollevata: boolean;
  disattivato: boolean;
  riduciMovimento: boolean;
  presa: SharedValue<string>;
  chiavi: SharedValue<string[]>;
  arrivo: SharedValue<number>;
  spostamento: SharedValue<number>;
  altezze: SharedValue<number[]>;
  spazio: number;
  onAltezza: (altezza: number) => void;
  onSposta: (direzione: 1 | -1, annuncia: boolean) => void;
  onPrendi: (id: string) => void;
  onLascia: (id: string, a: number) => void;
  children: ReactNode;
};

function RigaRiordinabile({
  id,
  indice,
  totale,
  nome,
  sollevata,
  disattivato,
  riduciMovimento,
  presa,
  chiavi,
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
      // Una sola riga alla volta: un secondo dito su un'altra maniglia non la prende.
      if (presa.get() !== '') return;
      presa.set(id);
      arrivo.set(chiavi.get().indexOf(id));
      spostamento.set(0);
      scheduleOnRN(onPrendi, id);
    })
    .onUpdate((evento) => {
      if (presa.get() !== id) return;
      spostamento.set(evento.translationY);
      const da = chiavi.get().indexOf(id);
      arrivo.set(destinazione(altezze.get(), spazio, da, evento.translationY));
    })
    .onFinalize(() => {
      if (presa.get() !== id) return;
      const da = chiavi.get().indexOf(id);
      const a = arrivo.get();
      if (da < 0) {
        // La voce è sparita mentre la si trascinava: niente da spostare.
        scheduleOnRN(onLascia, id, -1);
        return;
      }
      // La riga scivola fino al suo posto nuovo, poi arriva l'ordine nuovo: niente salto.
      spostamento.set(
        withTiming(
          distanza(altezze.get(), spazio, da, a),
          { duration: durata, easing: curva },
          (finito) => {
            'worklet';
            if (finito !== false) scheduleOnRN(onLascia, id, a);
          },
        ),
      );
    });

  const stile = useAnimatedStyle(() => {
    const chi = presa.get();
    if (chi === id) {
      return { transform: [{ translateY: spostamento.get() }], zIndex: 1 };
    }
    const elenco = chiavi.get();
    const da = chi === '' ? -1 : elenco.indexOf(chi);
    const qui = elenco.indexOf(id);
    const scosta = scostamento(altezze.get(), spazio, da, arrivo.get(), qui);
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
            onPress={() => onSposta(-1, true)}
          />
          <PulsanteSposta
            icona="giu"
            etichetta={`Sposta giù ${nome}`}
            fermo={disattivato || ultimo}
            onPress={() => onSposta(1, true)}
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
