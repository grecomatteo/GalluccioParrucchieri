// Il logo dell'apertura, a strati: ogni pezzo è un disegno fermo (un'immagine già pronta sul
// telefono, i tracciati SVG sul sito) dentro una View che si muove. Il telefono compone le View
// senza ridisegnare nulla: sull'emulatore Android questa costruzione va al doppio dei fotogrammi di
// quella con i tracciati animati (ADR 0004).
import { useCallback, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { datiLogo } from '@/components/logo/logo-dati';

import { Disegno } from './disegno';
import {
  avanzamento,
  curve,
  fineComposizione,
  pezziApertura,
  riflesso,
  velocitaMedia,
  type Parte,
  type Pezzo,
} from './regia';

/**
 * Un pezzo che si muove. La View è grande quanto il logo intero, così il perno si esprime in
 * unità del disegno; dentro, il disegno resta fermo.
 */
function Strato({
  pezzo,
  k,
  t,
  velocita,
  onPronto,
}: {
  pezzo: Pezzo;
  k: number;
  t: SharedValue<number>;
  /**
   * Quante volte più veloce della regia si compone il pezzo: 1 nella completa, `velocitaMedia`
   * nella media, 0 con "riduci movimento", dove il logo è già composto.
   */
  velocita: number;
  onPronto: () => void;
}) {
  const { moto } = pezzo;
  const stile = useAnimatedStyle(() =>
    moto(velocita === 0 ? fineComposizione : t.get() * velocita, k),
  );
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        { transformOrigin: [pezzo.perno[0] * k, pezzo.perno[1] * k, 0] },
        stile,
      ]}
    >
      <Disegno parti={pezzo.parti} k={k} immagine={pezzo.immagine} onPronto={onPronto} />
    </Animated.View>
  );
}

const TUTTO = Object.values(datiLogo.gruppi).flat() as readonly Parte[];

/**
 * Il riflesso: tre bande inclinate, dalla più larga e tenue alla più stretta e chiara, che insieme
 * fanno la sfumatura. Ogni banda ritaglia una copia chiara del logo che scorre al contrario, così
 * il chiaro compare solo dentro le forme del logo e mai fuori (DESIGN.md, "Riflesso").
 * Larghezze in unità del disegno: la più larga è circa un terzo del logo, come nel prototipo.
 */
const BANDE = [
  { larghezza: 300, opacita: 0.22 },
  { larghezza: 170, opacita: 0.32 },
  { larghezza: 70, opacita: 0.5 },
] as const;

function Banda({
  t,
  tipo,
  k,
  larghezza,
  opacita,
  onPronto,
}: {
  t: SharedValue<number>;
  tipo: 'completa' | 'media';
  k: number;
  larghezza: number;
  opacita: number;
  onPronto: () => void;
}) {
  const w = larghezza * k;
  const { inizio, durata } = {
    completa: { inizio: riflesso.inizioCompleta, durata: riflesso.durata },
    media: { inizio: riflesso.inizioMedia, durata: riflesso.durataMedia },
  }[tipo];
  const inclinazione = `${riflesso.inclinazione}deg`;
  // Il centro della banda va da -320 a 1280 unità del disegno, come la sfumatura del prototipo.
  const posizione = (tt: number) => {
    'worklet';
    const p = curve.riflesso(avanzamento(tt, inizio, durata));
    return (-320 + 1600 * p) * k - w / 2;
  };
  const fuori = useAnimatedStyle(() => {
    const tt = t.get();
    const attiva = tt > inizio && tt < inizio + durata;
    return {
      opacity: attiva ? opacita : 0,
      transform: [{ translateX: posizione(tt) }, { skewX: `-${inclinazione}` }],
    };
  });
  const dentro = useAnimatedStyle(() => ({
    transform: [{ skewX: inclinazione }, { translateX: -posizione(t.get()) }],
  }));
  return (
    <Animated.View style={[stili.banda, { width: w }, fuori]}>
      <Animated.View style={[stili.copia, { width: datiLogo.larghezza * k }, dentro]}>
        <Disegno parti={TUTTO} k={k} immagine="riflesso" onPronto={onPronto} />
      </Animated.View>
    </Animated.View>
  );
}

export function LogoAnimato({
  t,
  tipo,
  larghezza,
  onPronto,
}: {
  /** Orologio dell'apertura, in ms. */
  t: SharedValue<number>;
  tipo: 'completa' | 'media' | 'ferma';
  larghezza: number;
  /** Chiamata una volta, quando tutti i pezzi sono pronti da mostrare. */
  onPronto: () => void;
}) {
  const k = larghezza / datiLogo.larghezza;
  const bande = tipo === 'ferma' ? [] : BANDE;
  const velocita = { completa: 1, media: velocitaMedia, ferma: 0 }[tipo];
  const totale = pezziApertura.length + bande.length;
  const pronti = useRef(0);
  const avvisato = useRef(false);
  const segnaPronto = useCallback(() => {
    pronti.current += 1;
    if (!avvisato.current && pronti.current >= totale) {
      avvisato.current = true;
      onPronto();
    }
  }, [onPronto, totale]);
  return (
    <View style={{ width: larghezza, height: datiLogo.altezza * k }}>
      {pezziApertura.map((pezzo) => (
        <Strato
          key={pezzo.chiave}
          pezzo={pezzo}
          k={k}
          t={t}
          velocita={velocita}
          onPronto={segnaPronto}
        />
      ))}
      {bande.map((banda) => (
        <Banda
          key={banda.larghezza}
          t={t}
          tipo={tipo === 'ferma' ? 'media' : tipo}
          k={k}
          onPronto={segnaPronto}
          {...banda}
        />
      ))}
    </View>
  );
}

const stili = StyleSheet.create({
  banda: { position: 'absolute', top: 0, bottom: 0, left: 0, overflow: 'hidden' },
  copia: { position: 'absolute', top: 0, bottom: 0, left: 0 },
});
