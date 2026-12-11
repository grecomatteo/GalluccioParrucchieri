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
  composto,
  onPronto,
}: {
  pezzo: Pezzo;
  k: number;
  t: SharedValue<number>;
  /** Nella versione breve e con "riduci movimento" il logo è già composto: nessun moto. */
  composto: boolean;
  onPronto: () => void;
}) {
  const { moto } = pezzo;
  const stile = useAnimatedStyle(() => moto(composto ? fineComposizione : t.get(), k));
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
  breve,
  k,
  larghezza,
  opacita,
  onPronto,
}: {
  t: SharedValue<number>;
  breve: boolean;
  k: number;
  larghezza: number;
  opacita: number;
  onPronto: () => void;
}) {
  const w = larghezza * k;
  const inizio = breve ? riflesso.inizioBreve : riflesso.inizioCompleta;
  const durata = breve ? riflesso.durataBreve : riflesso.durata;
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
  tipo: 'completa' | 'breve' | 'ferma';
  larghezza: number;
  /** Chiamata una volta, quando tutti i pezzi sono pronti da mostrare. */
  onPronto: () => void;
}) {
  const k = larghezza / datiLogo.larghezza;
  const bande = tipo === 'ferma' ? [] : BANDE;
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
          composto={tipo !== 'completa'}
          onPronto={segnaPronto}
        />
      ))}
      {bande.map((banda) => (
        <Banda
          key={banda.larghezza}
          t={t}
          breve={tipo === 'breve'}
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
