// Elenco riordinabile: le righe in un ordine che il proprietario sceglie (servizi, barbieri).
// Ogni riga è una card `superficie`; a destra i comandi per spostarla:
// - sul telefono la maniglia: tenuta premuta un attimo, la riga si solleva e si trascina; le altre
//   fanno posto mentre passa (Reanimated, sul thread dell'interfaccia). Toccata senza trascinare
//   apre sotto la riga "Sposta su" e "Sposta giù", per chi non riesce a trascinare (WCAG 2.5.7): si
//   richiudono con un altro tocco, o aprendo quelli di un'altra riga. Per lo screen reader la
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
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icona } from '@/components/icona';
import { Pillola } from '@/components/pillola';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';
import { scalaMassimaControlli, useFinestraStrettissima, useScalaTesto } from '@/theme/scala-sito';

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
  // La riga con i pulsanti "Sposta su" e "Sposta giù" aperti (telefono): una alla volta.
  const [aperta, setAperta] = useState<string | null>(null);
  // Al rilascio la riga nell'ordine nuovo e il suo scostamento arrivano per due strade (React e il
  // thread dell'interfaccia), quasi mai nello stesso fotogramma: azzerando lo scostamento si
  // rivedeva per un attimo l'ordine di prima (0.3.0-P29). Quindi non si azzera: resta com'è (`basi`)
  // e il ridisegno con l'ordine nuovo lo compensa con un `top` uguale e contrario (`compensi`).
  // Ferme, le righe hanno sempre `top` + scostamento = 0.
  const basi = useSharedValue<Record<string, number>>({});
  const [compensi, setCompensi] = useState<Record<string, number>>({});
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
    basi.set(compensi);
    presa.set('');
    arrivo.set(-1);
    spostamento.set(0);
  }, [firma, rilasci, compensi, basi, chiavi, altezze, presa, arrivo, spostamento]);

  // iPhone e Android non leggono da soli la posizione nuova; sul sito la legge la regione "live".
  const [annuncio, setAnnuncio] = useState<string | null>(null);
  useEffect(() => {
    if (annuncio && Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(annuncio);
  }, [annuncio]);

  // Sul sito, dopo "Sposta su/giù" il fuoco della tastiera torna sul pulsante della voce spostata:
  // React toglie e rimette il suo nodo (e ai capi il pulsante si spegne), e il browser lo perderebbe.
  const pulsanti = useRef(new Map<string, NodoPulsante>());
  const fuoco = useRef<{ id: string; direzione: 1 | -1 } | null>(null);
  useEffect(() => {
    const f = fuoco.current;
    if (f === null || Platform.OS !== 'web') return;
    fuoco.current = null;
    const elenco = firma ? firma.split('\n') : [];
    const i = elenco.indexOf(f.id);
    if (i < 0) return;
    const ai = f.direzione === 1 ? i === elenco.length - 1 : i === 0;
    const verso = (f.direzione === 1) !== ai ? 'giu' : 'su';
    pulsanti.current.get(`${f.id}:${verso}`)?.focus();
  }, [firma]);

  function muovi(da: number, a: number, annuncia = false) {
    if (da === a || da < 0 || a < 0 || a >= voci.length) return;
    const voce = voci[da];
    if (annuncia && voce !== undefined && Platform.OS === 'web') {
      fuoco.current = { id: chiave(voce), direzione: a > da ? 1 : -1 };
    }
    onRiordina(sposta(voci, da, a));
    if (annuncia && voce !== undefined) {
      setAnnuncio(`${nome(voce)}: ${a + 1} di ${voci.length}`);
    }
  }

  function prendi(id: string) {
    setSollevata({ id, firma });
  }

  function lascia(id: string, a: number) {
    const da = ordine.indexOf(id);
    if (da >= 0 && a >= 0 && a < voci.length && a !== da) {
      const alte = ordine.map((k) => misure.current.get(k) ?? 0);
      setCompensi((prima) =>
        Object.fromEntries(
          ordine.map((k, i) => [
            k,
            (prima[k] ?? 0) +
              (i === da ? distanza(alte, spazio, da, a) : scostamento(alte, spazio, da, a, i)),
          ]),
        ),
      );
    }
    muovi(da, a);
    setSollevata(null);
    setRilasci((n) => n + 1);
  }

  function tocca(id: string) {
    setAperta((prima) => (prima === id ? null : id));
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
            compenso={compensi[id] ?? 0}
            basi={basi}
            presa={presa}
            chiavi={chiavi}
            arrivo={arrivo}
            spostamento={spostamento}
            altezze={altezze}
            spazio={spazio}
            onAltezza={(altezza) => misura(id, altezza)}
            registraPulsante={(verso, nodo) => {
              if (nodo) pulsanti.current.set(`${id}:${verso}`, nodo);
              else pulsanti.current.delete(`${id}:${verso}`);
            }}
            onSposta={(direzione, annuncia) => muovi(indice, indice + direzione, annuncia)}
            onPrendi={prendi}
            onLascia={lascia}
            aperta={aperta === id}
            onTocca={tocca}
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

/** Lasciata entro questi punti da dove è stata presa, la maniglia è stata toccata e non trascinata. */
const distanzaTocco = tema.spazio.xs;

/** Basta poterci rimettere il fuoco. */
type NodoPulsante = { focus: () => void };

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
  /** Di quanto è scostata la riga da ferma: il `top` lo annulla. */
  compenso: number;
  basi: SharedValue<Record<string, number>>;
  presa: SharedValue<string>;
  chiavi: SharedValue<string[]>;
  arrivo: SharedValue<number>;
  spostamento: SharedValue<number>;
  altezze: SharedValue<number[]>;
  spazio: number;
  onAltezza: (altezza: number) => void;
  registraPulsante: (verso: 'su' | 'giu', nodo: NodoPulsante | null) => void;
  onSposta: (direzione: 1 | -1, annuncia: boolean) => void;
  onPrendi: (id: string) => void;
  onLascia: (id: string, a: number) => void;
  aperta: boolean;
  onTocca: (id: string) => void;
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
  compenso,
  basi,
  presa,
  chiavi,
  arrivo,
  spostamento,
  altezze,
  spazio,
  onAltezza,
  registraPulsante,
  onSposta,
  onPrendi,
  onLascia,
  aperta,
  onTocca,
  children,
}: PropsRiga) {
  const durata = riduciMovimento ? 0 : tema.movimento.rapido;
  // Con il testo molto grande, o nella finestra strettissima, i comandi vanno sotto il contenuto:
  // accanto spezzerebbero le parole (nomi scritti una lettera per riga con lo zoom al 200%).
  const testoGrande = useScalaTesto() >= scalaMassimaControlli;
  const strettissima = useFinestraStrettissima();
  const inColonna = testoGrande || strettissima;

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
      // Solo quando cambia: ogni scrittura sveglia le righe che la leggono.
      const dove = destinazione(altezze.get(), spazio, da, evento.translationY);
      if (dove !== arrivo.get()) arrivo.set(dove);
    })
    .onFinalize(() => {
      if (presa.get() !== id) return;
      const da = chiavi.get().indexOf(id);
      const a = arrivo.get();
      // Un tocco lento, senza trascinare: vale come un tocco.
      if (a === da && Math.abs(spostamento.get()) < distanzaTocco) scheduleOnRN(onTocca, id);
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

  const tocco = Gesture.Tap()
    .enabled(!disattivato && Platform.OS !== 'web')
    .withTestId(`tocca-${indice}`)
    .onEnd((_, riuscito) => {
      if (riuscito) scheduleOnRN(onTocca, id);
    });

  // Di quanto fa posto questa riga: cambia solo quando la riga trascinata passa sopra un'altra,
  // non a ogni fotogramma del dito. L'animazione parte solo allora, e una sola volta.
  const bersaglio = useDerivedValue(() => {
    const chi = presa.get();
    if (chi === '' || chi === id) return 0;
    const elenco = chiavi.get();
    const da = elenco.indexOf(chi);
    return da < 0 ? 0 : scostamento(altezze.get(), spazio, da, arrivo.get(), elenco.indexOf(id));
  });
  const scosta = useSharedValue(0);
  useAnimatedReaction(
    () => ({ dove: bersaglio.get(), attiva: presa.get() !== '' }),
    (ora, prima) => {
      // Dopo il rilascio arriva l'ordine nuovo: si torna a 0 senza animazione (niente salto).
      if (!ora.attiva) {
        scosta.set(0);
        return;
      }
      if (prima && prima.attiva && prima.dove === ora.dove) return;
      scosta.set(withTiming(ora.dove, { duration: durata, easing: curva }));
    },
  );
  const stile = useAnimatedStyle(() => {
    const base = basi.get()[id] ?? 0;
    const chi = presa.get();
    if (chi === '') return { transform: [{ translateY: base }], zIndex: 0 };
    return chi === id
      ? { transform: [{ translateY: base + spostamento.get() }], zIndex: 1 }
      : { transform: [{ translateY: base + scosta.get() }], zIndex: 0 };
  });
  const primo = indice === 0;
  const ultimo = indice === totale - 1;
  return (
    <Animated.View
      testID={`riga-riordinabile-${indice}`}
      onLayout={(evento) => onAltezza(evento.nativeEvent.layout.height)}
      style={[
        {
          top: -compenso,
          flexDirection: inColonna ? 'column' : 'row',
          flexWrap: inColonna ? 'nowrap' : 'wrap',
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
        <View style={{ flexDirection: 'row', alignSelf: inColonna ? 'flex-end' : 'center' }}>
          <PulsanteSposta
            icona="su"
            etichetta={`Sposta su ${nome}`}
            fermo={disattivato || primo}
            rif={(nodo) => registraPulsante('su', nodo)}
            onPress={() => onSposta(-1, true)}
          />
          <PulsanteSposta
            icona="giu"
            etichetta={`Sposta giù ${nome}`}
            fermo={disattivato || ultimo}
            rif={(nodo) => registraPulsante('giu', nodo)}
            onPress={() => onSposta(1, true)}
          />
        </View>
      ) : (
        <GestureDetector gesture={Gesture.Exclusive(trascina, tocco)}>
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
              alignSelf: inColonna ? 'flex-end' : 'center',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: disattivato ? tema.opacita.disattivato : 1,
            }}
          >
            <Icona nome="trascina" colore="testoSecondario" decorativa />
          </View>
        </GestureDetector>
      )}
      {aperta && Platform.OS !== 'web' ? (
        <View
          testID={`sposta-senza-trascinare-${indice}`}
          style={{
            width: '100%',
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: tema.spazio.xs,
            paddingBottom: tema.spazio.xs,
          }}
        >
          <Pillola
            titolo="Sposta su"
            etichetta={`Sposta su ${nome}`}
            disattivata={disattivato || primo}
            onPress={() => onSposta(-1, true)}
          />
          <Pillola
            titolo="Sposta giù"
            etichetta={`Sposta giù ${nome}`}
            disattivata={disattivato || ultimo}
            onPress={() => onSposta(1, true)}
          />
        </View>
      ) : null}
    </Animated.View>
  );
}

function PulsanteSposta({
  icona,
  etichetta,
  fermo,
  rif,
  onPress,
}: {
  icona: 'su' | 'giu';
  etichetta: string;
  fermo: boolean;
  rif: (nodo: NodoPulsante | null) => void;
  onPress: () => void;
}) {
  return (
    <Pressable
      ref={rif}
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
