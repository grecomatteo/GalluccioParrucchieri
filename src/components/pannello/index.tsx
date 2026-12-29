// Pannello dal basso: conferme e dettagli rapidi. Sale dal basso con il velo dietro; si chiude con il
// velo, trascinandolo giù, con il tasto indietro di Android o con il gesto "indietro" di VoiceOver.
// Con "riduci movimento" non scorre: compare e scompare in dissolvenza.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  KeyboardAwareScrollView,
  KeyboardEvents,
  type KeyboardAwareScrollViewRef,
} from 'react-native-keyboard-controller';
import { scheduleOnRN } from 'react-native-worklets';

import { ariaSito } from '@/components/accessibilita';
import { ColoreSkeleton } from '@/components/skeleton';
import { Titolo } from '@/components/testo';
import { useMarginiDelloSchermo } from '@/components/zona-sicura';
import { tema, useLarghezza } from '@/theme';

import { ProviderDentroPannello } from './tono';

/** Si chiude se trascinato oltre un terzo della sua altezza, o con un colpo deciso verso il basso. */
export const sogliaChiusura = 1 / 3;
export const velocitaChiusura = 800;
/** Misure della maniglia: un segno, non un controllo. */
const maniglia = { larghezza: 36, altezza: 4 };
/** Una finestra `pieno` su schermo largo: alta una volta e mezza la sua larghezza, se ci sta. */
const altezzaFinestraPiena = tema.misura.finestra * 1.5;
/** Lo spazio in vista sotto il campo in cui si scrive: il suo aiuto e il pulsante che lo usa. */
const sottoAlCampo = tema.misura.pulsantePrincipale * 2 + tema.spazio.l;
const curva = Easing.bezier(...tema.movimento.curva);

export type PropsPannello = {
  visibile: boolean;
  onChiudi: () => void;
  titolo?: string;
  /** Nome del pannello per lo screen reader, se non ha `titolo` (il dettaglio dell'agenda). */
  nome?: string;
  /** Nome del velo per lo screen reader, che lo usa per chiudere. */
  etichettaChiudi?: string;
  /**
   * false mentre un'azione del pannello è in corso (per esempio la disdetta): velo, tasto indietro,
   * gesto di VoiceOver e trascinamento non lo chiudono. Predefinito true.
   */
  chiudibile?: boolean;
  /**
   * Dopo l'animazione di chiusura, a pannello sparito: per un pannello che è una schermata
   * (dettaglio dell'agenda), che torna indietro solo ora, senza tagliare l'animazione.
   */
  onChiuso?: () => void;
  /**
   * Alto quanto lo schermo permette, qualunque sia il contenuto: per un pannello in cui una scelta
   * cambia ciò che c'è sotto (il giorno e i suoi orari), così quello che si tocca resta fermo.
   */
  pieno?: boolean;
  children: ReactNode;
};

export function PannelloDalBasso({
  visibile,
  onChiudi,
  titolo,
  nome = titolo,
  etichettaChiudi = 'Chiudi',
  chiudibile = true,
  onChiuso,
  pieno = false,
  children,
}: PropsPannello) {
  // Su schermo largo (da 900, DESIGN.md "Sito web e schermi larghi") è una finestra centrata larga
  // `misura.finestra`, con gli angoli tutti tondi e senza maniglia: compare in dissolvenza e non
  // si trascina. Il velo, Esc (sul sito lo passa il Modal a `onRequestClose`) e i pulsanti la chiudono.
  const finestra = useLarghezza() === 'larga';
  const riduciMovimento = useReducedMotion() || finestra;
  // Si apre sopra l'app: margini di tutto lo schermo, anche quelli laterali.
  const margini = useMarginiDelloSchermo();
  // Mai più alto dello schermo sotto la barra di stato: con il testo molto grande (o col telefono
  // girato) il contenuto scorre dentro il pannello, e trascinarlo giù non lo chiude più (il dito
  // fa scorrere); restano il velo, il tasto indietro e i pulsanti.
  const { height: altezzaFinestra } = useWindowDimensions();
  const alMassimo = finestra ? altezzaFinestra - tema.spazio.xl * 2 : altezzaFinestra - margini.top;
  // Le misure stanno in un riferimento e non nello stato: mentre la tastiera sale il contenuto
  // cresce a ogni fotogramma, e il pannello si ridisegna solo quando comincia o smette di scorrere.
  const misure = useRef({ vista: 0, contenuto: 0 });
  const [scorre, setScorre] = useState(false);
  function misura(nuova: Partial<typeof misure.current>) {
    const { vista, contenuto } = Object.assign(misure.current, nuova);
    setScorre(vista > 0 && contenuto > vista + 1);
  }
  // Lo scorrevole porta in vista il campo mentre la tastiera sale, ma su iPhone, dentro un pannello,
  // a volte non lo faceva: il campo restava coperto fino alla prima lettera (0.3.0-P19). A tastiera
  // aperta, e di nuovo quando il contenuto si è allungato, si misura e si scorre di quanto manca.
  const scorrevole = useRef<KeyboardAwareScrollViewRef>(null);
  const scorsoDi = useRef(0);
  const tastiera = useRef(0);
  const mostraCampo = useCallback(() => {
    // Prima la tastiera: sul sito non si annuncia mai, e lì `currentlyFocusedInput` non esiste.
    if (tastiera.current === 0) return;
    const campo = TextInput.State.currentlyFocusedInput();
    if (!campo) return;
    campo.measureInWindow((_x, y, _larghezza, alto) => {
      const manca = y + alto + sottoAlCampo - (altezzaFinestra - tastiera.current);
      // Con poco spazio (telefono girato, testo grande) prima di tutto si vede il campo.
      const spazioSopra = y - margini.top - tema.misura.campo;
      const quanto = Math.min(manca, spazioSopra);
      if (quanto > 1) scorrevole.current?.scrollTo({ y: scorsoDi.current + quanto });
    });
  }, [altezzaFinestra, margini.top]);
  useEffect(() => {
    if (!visibile) return;
    const aperta = KeyboardEvents.addListener('keyboardDidShow', (evento) => {
      tastiera.current = evento.height;
      mostraCampo();
    });
    const chiusa = KeyboardEvents.addListener('keyboardWillHide', () => {
      tastiera.current = 0;
    });
    return () => {
      aperta.remove();
      chiusa.remove();
      tastiera.current = 0;
    };
  }, [visibile, mostraCampo]);
  // Resta montato anche durante l'animazione di chiusura; si smonta quando è finita.
  const [montato, setMontato] = useState(visibile);
  if (visibile && !montato) setMontato(true);
  const dopoChiusura = useRef(onChiuso);
  useEffect(() => {
    dopoChiusura.current = onChiuso;
  }, [onChiuso]);
  const aperto = useSharedValue(0);
  const trascinato = useSharedValue(0);
  const altezza = useSharedValue(0);

  useEffect(() => {
    if (visibile) {
      trascinato.set(0);
      aperto.set(withTiming(1, { duration: tema.movimento.normale, easing: curva }));
    } else {
      const smonta = () => {
        setMontato(false);
        dopoChiusura.current?.();
      };
      aperto.set(
        withTiming(0, { duration: tema.movimento.rapido, easing: curva }, (finito) => {
          if (finito) scheduleOnRN(smonta);
        }),
      );
    }
  }, [visibile, aperto, trascinato]);

  function chiudi() {
    if (chiudibile) onChiudi();
  }

  // Trascinato oltre la soglia si chiede la chiusura; se dopo il pannello è ancora aperto (non
  // chiudibile, o chi lo usa ha deciso di tenerlo) torna al suo posto, mai fermo a metà.
  const [richieste, setRichieste] = useState(0);
  function chiudiTrascinando() {
    chiudi();
    setRichieste((n) => n + 1);
  }
  useEffect(() => {
    if (richieste > 0 && visibile) {
      trascinato.set(withTiming(0, { duration: tema.movimento.rapido, easing: curva }));
    }
  }, [richieste, visibile, trascinato]);

  const trascina = Gesture.Pan()
    .enabled(!riduciMovimento && !scorre && chiudibile)
    .withTestId('pannello-trascina')
    .onUpdate((evento) => {
      trascinato.set(Math.max(0, evento.translationY));
    })
    .onEnd((evento) => {
      const lontano = evento.translationY > altezza.get() * sogliaChiusura;
      if (lontano || evento.velocityY > velocitaChiusura) {
        scheduleOnRN(chiudiTrascinando);
      } else {
        trascinato.set(withTiming(0, { duration: tema.movimento.rapido, easing: curva }));
      }
    });

  const stileVelo = useAnimatedStyle(() => ({ opacity: aperto.get() }));
  // Finché non si conosce l'altezza il pannello resta invisibile: con altezza 0 lo spostamento
  // sarebbe 0 e per qualche fotogramma comparirebbe già al suo posto, prima di salire dal basso.
  const stilePannello = useAnimatedStyle(() =>
    riduciMovimento
      ? { opacity: aperto.get() }
      : {
          opacity: altezza.get() > 0 ? 1 : 0,
          transform: [{ translateY: (1 - aperto.get()) * altezza.get() + trascinato.get() }],
        },
  );

  return (
    <Modal
      {...ariaSito({ 'aria-label': nome })}
      visible={montato}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={chiudi}
    >
      <GestureHandlerRootView
        style={{
          flex: 1,
          justifyContent: finestra ? 'center' : 'flex-end',
          alignItems: finestra ? 'center' : 'stretch',
          padding: finestra ? tema.spazio.xl : 0,
        }}
      >
        <Animated.View style={[StyleSheet.absoluteFill, stileVelo]}>
          <Pressable
            testID="pannello-velo"
            onPress={chiudi}
            accessibilityRole="button"
            accessibilityLabel={etichettaChiudi}
            aria-disabled={!chiudibile}
            style={{ flex: 1, backgroundColor: tema.colori.velo }}
          />
        </Animated.View>
        <GestureDetector gesture={trascina}>
          <Animated.View
            testID="pannello"
            accessibilityViewIsModal
            onAccessibilityEscape={chiudi}
            onLayout={(evento) => {
              altezza.set(evento.nativeEvent.layout.height);
            }}
            style={[
              finestra
                ? {
                    backgroundColor: tema.colori.superficie,
                    borderRadius: tema.raggio.pannello,
                    width: '100%',
                    maxWidth: tema.misura.finestra,
                    padding: tema.spazio.l,
                    gap: tema.spazio.m,
                    maxHeight: alMassimo,
                    ...(pieno && { height: Math.min(alMassimo, altezzaFinestraPiena) }),
                  }
                : {
                    backgroundColor: tema.colori.superficie,
                    borderTopLeftRadius: tema.raggio.pannello,
                    borderTopRightRadius: tema.raggio.pannello,
                    paddingTop: tema.spazio.s,
                    paddingBottom: margini.bottom + tema.spazio.l,
                    gap: tema.spazio.m,
                    maxHeight: alMassimo,
                    ...(pieno && { height: alMassimo }),
                  },
              stilePannello,
            ]}
          >
            {finestra ? null : (
              <View
                aria-hidden
                importantForAccessibility="no-hide-descendants"
                accessibilityElementsHidden
                style={{
                  alignSelf: 'center',
                  width: maniglia.larghezza,
                  height: maniglia.altezza,
                  borderRadius: tema.raggio.pillola,
                  backgroundColor: tema.colori.bordoForte,
                }}
              />
            )}
            {/* Con la tastiera aperta il contenuto si allunga di quanto è alta: il pannello sale
                finché può, poi scorre, e il campo in cui si scrive resta in vista con quello che ha
                sotto (0.3.0-P19). `layout` perché lo spazio deve contare nell'altezza del pannello. */}
            <KeyboardAwareScrollView
              ref={scorrevole}
              testID="pannello-contenuto"
              onScroll={(e) => {
                scorsoDi.current = e.nativeEvent.contentOffset.y;
              }}
              mode="layout"
              bottomOffset={sottoAlCampo}
              keyboardShouldPersistTaps="handled"
              // Lo spazio per l'accento di una maiuscola (È, À) nel titolo: esce sopra la riga e la
              // zona che scorre lo taglierebbe, di più con il testo grande. Il margine negativo lascia
              // tutto dov'era.
              style={{ flexShrink: 1, marginTop: -tema.spazio.s }}
              // I margini ai lati stanno dentro la zona che scorre, non intorno: così un contenuto
              // che va fino ai bordi (il calendario sotto i 240 punti) non viene tagliato. Col
              // telefono girato il testo resta fuori dalla tacca e dai tasti ai lati.
              contentContainerStyle={{
                gap: tema.spazio.m,
                paddingTop: tema.spazio.s,
                paddingLeft: finestra ? 0 : margini.left + tema.spazio.margineSchermata,
                paddingRight: finestra ? 0 : margini.right + tema.spazio.margineSchermata,
              }}
              scrollEnabled={scorre}
              bounces={false}
              onLayout={(e) => misura({ vista: e.nativeEvent.layout.height })}
              onContentSizeChange={(_, alta) => {
                misura({ contenuto: alta });
                mostraCampo();
              }}
            >
              {titolo ? <Titolo livello="s">{titolo}</Titolo> : null}
              <ColoreSkeleton value="superficieAlta">
                <ProviderDentroPannello value={true}>{children}</ProviderDentroPannello>
              </ColoreSkeleton>
            </KeyboardAwareScrollView>
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}
