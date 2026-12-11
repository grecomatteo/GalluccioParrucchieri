// Caricamento dell'apertura: sotto il logo le forbici tagliano il tratteggio, e dietro di loro la
// linea diventa piena (DESIGN.md, "Caricamento"). Le forbici avanzano col tempo della regia ma non
// oltre l'avanzamento vero dell'avvio: se i dati tardano, si fermano lì e oscillano sul posto.
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { Icona } from '@/components/icona';
import { tema } from '@/theme';

import { avanzamento, chiavi, curve, inizioCaricamento, inizioUscita } from './regia';

const voce = tema.movimento.apertura.caricamento;
const numero = (valore: unknown) => valore as number;
const c = {
  larghezza: numero(voce.larghezza),
  spessore: numero(voce.spessore),
  coloreTratteggio: voce.coloreTratteggio as string,
  tratto: numero(voce.tratto),
  vuoto: numero(voce.vuoto),
  misuraIcona: numero(voce.misuraIcona),
  durataOscillazione: numero(voce.durataOscillazione),
};
const [oscillaDa, oscillaA] = voce.oscillazioneGradi as unknown as readonly [number, number];
const TRATTI = Array.from(
  { length: Math.ceil(c.larghezza / (c.tratto + c.vuoto)) },
  (_, i) => i * (c.tratto + c.vuoto),
);
const durata = inizioUscita.completa - 400 - inizioCaricamento;

/** Quanto della linea è tagliato all'istante t, secondo la regia (con due pause, come le forbici vere). */
function tagliatoDallaRegia(t: number) {
  'worklet';
  const p = curve.avantiIndietro(avanzamento(t, inizioCaricamento, durata));
  return chiavi(p, [
    [0, 0],
    [0.3, 0.35],
    [0.65, 0.6],
    [1, 1],
  ]);
}

export function Caricamento({
  t,
  reale,
  u,
}: {
  /** Orologio dell'apertura, in ms. */
  t: SharedValue<number>;
  /** Avanzamento vero dell'avvio, da 0 a 1 (già ammorbidito). */
  reale: SharedValue<number>;
  /** Orologio dell'uscita, in ms. */
  u: SharedValue<number>;
}) {
  const contenitore = useAnimatedStyle(() => ({
    opacity: Math.min(
      avanzamento(t.get(), inizioCaricamento, 200),
      1 - avanzamento(u.get(), 0, 150),
    ),
  }));
  const pieno = useAnimatedStyle(() => ({
    transform: [{ scaleX: Math.max(Math.min(tagliatoDallaRegia(t.get()), reale.get()), 0.001) }],
  }));
  const forbici = useAnimatedStyle(() => {
    const tt = t.get();
    const x = Math.min(tagliatoDallaRegia(tt), reale.get()) * c.larghezza;
    const fase = (Math.max(0, tt - inizioCaricamento) / c.durataOscillazione) % 2;
    const ampiezza = oscillaA - oscillaDa;
    const gradi = fase < 1 ? oscillaDa + ampiezza * fase : oscillaA - ampiezza * (fase - 1);
    return { transform: [{ translateX: x - c.misuraIcona / 2 }, { rotate: `${gradi}deg` }] };
  });
  return (
    <Animated.View style={[stili.taglio, contenitore]}>
      {TRATTI.map((x) => (
        <View key={x} style={[stili.tratto, { left: x }]} />
      ))}
      <Animated.View style={[stili.pieno, pieno]} />
      <Animated.View style={[stili.forbici, forbici]}>
        <Icona nome="forbici" peso="bold" colore="oro" decorativa />
      </Animated.View>
    </Animated.View>
  );
}

const meta = (c.misuraIcona - c.spessore) / 2;

const stili = StyleSheet.create({
  taglio: { width: c.larghezza, height: c.misuraIcona },
  tratto: {
    position: 'absolute',
    top: meta,
    width: c.tratto,
    height: c.spessore,
    backgroundColor: c.coloreTratteggio,
  },
  pieno: {
    position: 'absolute',
    top: meta,
    left: 0,
    width: c.larghezza,
    height: c.spessore,
    backgroundColor: tema.colori.oro,
    transformOrigin: 'left center',
  },
  forbici: { position: 'absolute', left: 0, top: 0 },
});
