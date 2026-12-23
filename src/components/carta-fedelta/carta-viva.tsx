// La carta fedeltà che segue il dito, si inclina e si gira (DESIGN.md, "Movimento").
// Tutto il movimento sta sul thread dell'interfaccia: React ridisegna solo quando cambia il lato.
// Si muovono solo trasformazioni e opacità di View ferme (docs/adr/0004-animazioni-dell-apertura.md).
import { useEffect, useRef, type ComponentProps } from 'react';
import { Pressable, View, type GestureResponderEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { tema } from '@/theme';

import { misureCarta } from './disposizione';
import { Fronte } from './fronte';
import {
  adesso,
  AVVIO,
  contraccolpo,
  DISTANZA_OMBRA,
  durataBattute,
  freno,
  inclinazione,
  latoVisibile,
  MASSIMO_BATTUTE,
  molle,
  posizioneLuce,
  posizioneOmbra,
  PROSPETTIVA,
  timbriPosati,
} from './movimento';
import { Retro } from './retro';
import { strato } from './strato';
import { etichettaCarta, etichettaRetro, timbriMancanti } from './testi';

import type { PropsCartaFedelta } from '.';

export type PropsCartaViva = PropsCartaFedelta & {
  /** Chiamata quando il cliente gira la carta: chi la usa cambia `lato`. */
  onGira: (lato: 'fronte' | 'retro') => void;
  /** Timbri arrivati dall'ultima visita: gli ultimi, al più tre, battono sulla carta. */
  nuovi?: number;
};

const spostamentoMassimo = tema.movimento.carta.spostamentoMassimo;
/** Dopo un trascinamento il browser manda comunque un clic: entro questo tempo non gira la carta. */
const CLIC_DOPO_IL_RILASCIO = 80;
/** Gradi o punti: non si vede, ma fa partire la molla del contraccolpo. */
const SCARTO = 0.01;
const invisibile = {
  'aria-hidden': true,
  importantForAccessibility: 'no-hide-descendants',
  accessibilityElementsHidden: true,
} as const;

export function CartaViva({
  larghezza,
  nome,
  numero,
  timbri,
  totale,
  premio,
  lato,
  retro,
  onGira,
  nuovi = 0,
}: PropsCartaViva) {
  const ridotto = useReducedMotion();
  const misure = misureCarta(larghezza);
  const { altezza, scala } = misure;
  const presi = Math.min(Math.max(timbri, 0), totale);
  const mancano = timbriMancanti(presi, totale);
  const conQr = mancano === 0 && retro != null && misure.qr !== null;
  const battute = ridotto ? 0 : Math.max(0, Math.min(nuovi, presi, MASSIMO_BATTUTE));

  // Spostamento e inclinazione, nelle misure della carta da 350.
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const gradiX = useSharedValue(0);
  const gradiY = useSharedValue(0);
  const giro = useSharedValue(lato === 'retro' ? 180 : 0);
  const presa = useSharedValue(false);
  const lasciataAlle = useSharedValue(0);
  const luce = useDerivedValue(() => posizioneLuce(x.get(), gradiX.get(), gradiY.get()));

  const latoPrima = useRef(lato);
  useEffect(() => {
    if (latoPrima.current === lato) return;
    latoPrima.current = lato;
    const arrivo = lato === 'retro' ? 180 : 0;
    giro.set(
      ridotto
        ? // La dissolvenza è permessa: senza `Never` Reanimated la salterebbe.
          withTiming(arrivo, {
            duration: tema.movimento.normale,
            reduceMotion: ReduceMotion.Never,
          })
        : withSpring(arrivo, molle.giro),
    );
  }, [lato, ridotto, giro]);

  function colpisci() {
    'worklet';
    if (presa.get()) return;
    // Una molla che parte già sull'arrivo Reanimated la chiude al primo fotogramma, anche se ha una
    // velocità: alla carta ferma si dà un'ombra di scarto, dal lato opposto alla spinta.
    if (gradiX.get() === 0) gradiX.set(SCARTO);
    if (y.get() === 0) y.set(-SCARTO);
    gradiX.set(withSpring(0, { ...molle.rilascio, velocity: contraccolpo.inclinazione }));
    y.set(withSpring(0, { ...molle.rilascio, velocity: contraccolpo.spostamento }));
  }

  function inclinaVerso(px: number, py: number, conMolla: typeof molle.rilascio) {
    'worklet';
    const gradi = inclinazione(px, py, larghezza, altezza);
    gradiX.set(withSpring(gradi.x, conMolla));
    gradiY.set(withSpring(gradi.y, conMolla));
  }
  function raddrizza() {
    'worklet';
    for (const valore of [x, y, gradiX, gradiY]) valore.set(withSpring(0, molle.rilascio));
  }

  const trascina = Gesture.Pan()
    .enabled(!ridotto)
    .withTestId('carta-trascina')
    .activeOffsetX([-AVVIO, AVVIO])
    .failOffsetY([-AVVIO, AVVIO])
    .onBegin((e) => {
      presa.set(true);
      inclinaVerso(e.x, e.y, molle.trascinamento);
    })
    .onUpdate((e) => {
      const segue = molle.trascinamento;
      x.set(withSpring(freno(e.translationX / scala, spostamentoMassimo.orizzontale), segue));
      y.set(withSpring(freno(e.translationY / scala, spostamentoMassimo.verticale), segue));
      inclinaVerso(e.x, e.y, segue);
    })
    .onEnd(() => {
      lasciataAlle.set(adesso());
    })
    .onFinalize(() => {
      presa.set(false);
      raddrizza();
    });

  // Il mouse che passa sopra (sito, iPad con il trackpad) inclina la carta come il dito.
  const passaSopra = Gesture.Hover()
    .enabled(!ridotto)
    .onUpdate((e) => {
      if (!presa.get()) inclinaVerso(e.x, e.y, molle.rilascio);
    })
    .onFinalize(() => {
      if (!presa.get()) raddrizza();
    });

  // Il dito che va in verticale ferma il trascinamento, ma se la pagina non scorre il tocco arriva
  // lo stesso: è un tocco solo se si alza vicino a dove si è posato. Invio, spazio e screen reader
  // non hanno un punto e passano sempre.
  const posato = useRef<{ x: number; y: number } | null>(null);
  function tocca({ nativeEvent }: GestureResponderEvent) {
    const da = posato.current;
    posato.current = null;
    const spostato =
      da !== null && Math.hypot(nativeEvent.pageX - da.x, nativeEvent.pageY - da.y) > AVVIO;
    if (!spostato && adesso() - lasciataAlle.get() > CLIC_DOPO_IL_RILASCIO) gira();
  }

  function gira() {
    onGira(lato === 'fronte' ? 'retro' : 'fronte');
  }

  // Un valore solo per le due facce. Reanimated aggiorna uno stile quando cambiano i valori letti
  // lì dentro, non quelli letti da una funzione che lo stile chiama.
  const posizione = useDerivedValue(() => [
    { perspective: PROSPETTIVA * scala },
    { translateX: x.get() * scala },
    { translateY: y.get() * scala },
    { rotateX: `${gradiX.get()}deg` },
  ]);
  const stileFronte = useAnimatedStyle(() => {
    const gradi = gradiY.get() + (ridotto ? 0 : giro.get());
    const visibile = latoVisibile(gradi) === 'fronte' ? 1 : 0;
    return {
      opacity: ridotto ? 1 - giro.get() / 180 : visibile,
      transform: [...posizione.get(), { rotateY: `${gradi}deg` }],
    };
  });
  const stileRetro = useAnimatedStyle(() => {
    const gradi = gradiY.get() + (ridotto ? 0 : giro.get() - 180);
    const visibile = latoVisibile(gradi) === 'fronte' ? 1 : 0;
    return {
      opacity: ridotto ? giro.get() / 180 : visibile,
      transform: [...posizione.get(), { rotateY: `${gradi}deg` }],
    };
  });
  const stileOmbra = useAnimatedStyle(() => {
    const ombra = posizioneOmbra(
      x.get(),
      y.get(),
      gradiX.get(),
      gradiY.get(),
      ridotto ? 0 : giro.get(),
    );
    return {
      transform: [
        { translateX: ombra.x * scala },
        { translateY: (ombra.y - DISTANZA_OMBRA) * scala },
        { scale: ombra.scala },
        { scaleX: ombra.larga },
      ],
    };
  });

  return (
    // Sul sito il browser tiene per sé lo scorrimento verticale, come l'elenco sul telefono.
    <GestureDetector gesture={Gesture.Simultaneous(trascina, passaSopra)} touchAction="pan-y">
      {/* Trascinata, passa sopra ciò che le sta attorno. */}
      <View testID="carta-viva" style={{ width: larghezza, height: altezza, zIndex: 1 }}>
        <Animated.View
          style={[
            {
              position: 'absolute',
              inset: tema.spazio.s * scala,
              borderRadius: misure.raggio,
              backgroundColor: tema.colori.sfondoProfondo,
              boxShadow: tema.ombra.sospeso,
            },
            stileOmbra,
          ]}
        />
        {/* Le facce in una View loro: su iPhone i fratelli con prospettiva si ordinano in profondità,
            e l'ombra passerebbe davanti alla metà della carta che si allontana. */}
        <View testID="facce" collapsable={false} style={faccia}>
          <Animated.View
            testID="faccia-fronte"
            style={[faccia, strato, stileFronte]}
            {...invisibile}
          >
            <FronteConBattute
              // Timbri nuovi mentre la carta è a schermo: si riparte con un orologio da zero.
              key={`${presi}-${battute}`}
              alColpo={colpisci}
              misure={misure}
              nome={nome}
              numero={numero}
              timbri={presi}
              totale={totale}
              sconto={premio ? `-${premio.sconto}%` : undefined}
              luce={luce}
              nuovi={battute}
            />
          </Animated.View>
          <Animated.View testID="faccia-retro" style={[faccia, strato, stileRetro]}>
            <View {...invisibile}>
              <Retro misure={misure} mancano={mancano} premio={premio} conQr={conQr} luce={luce} />
            </View>
            {conQr && (
              // Resta finché la carta si gira, ma si legge solo con il retro in vista.
              <View
                {...(lato === 'fronte' && invisibile)}
                style={{
                  position: 'absolute',
                  right: misure.margine.orizzontale,
                  top: 0,
                  bottom: 0,
                  justifyContent: 'center',
                }}
              >
                {retro}
              </View>
            )}
          </Animated.View>
        </View>
        <Pressable
          onPressIn={({ nativeEvent }) => {
            posato.current = { x: nativeEvent.pageX, y: nativeEvent.pageY };
          }}
          onPress={tocca}
          accessibilityRole="button"
          accessibilityLabel={
            lato === 'fronte' ? etichettaCarta(presi, totale) : etichettaRetro(mancano, premio)
          }
          accessibilityHint="Gira la carta"
          accessibilityActions={[{ name: 'gira', label: 'Gira la carta' }]}
          onAccessibilityAction={gira}
          style={[faccia, { width: larghezza, height: altezza, borderRadius: misure.raggio }]}
        />
      </View>
    </GestureDetector>
  );
}

type PropsBattute = Omit<ComponentProps<typeof Fronte>, 'orologio' | 'nuovi'> & {
  nuovi: number;
  /** Worklet, a ogni timbro che tocca la carta. */
  alColpo: () => void;
};

/** Il fronte con l'orologio dei timbri nuovi: parte da zero ogni volta che si monta. */
function FronteConBattute({ alColpo, nuovi, ...props }: PropsBattute) {
  const orologio = useSharedValue(0);
  useEffect(() => {
    if (nuovi === 0) return;
    const durata = durataBattute(nuovi);
    orologio.set(
      withDelay(
        tema.movimento.lento,
        withTiming(durata, { duration: durata, easing: Easing.linear }),
      ),
    );
  }, [nuovi, orologio]);
  useAnimatedReaction(
    () => timbriPosati(orologio.get(), nuovi),
    (posati, prima) => {
      if (prima !== null && posati > prima) alColpo();
    },
  );
  return <Fronte {...props} nuovi={nuovi} orologio={orologio} />;
}

const faccia = { position: 'absolute', left: 0, top: 0 } as const;
