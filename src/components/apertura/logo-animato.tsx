// Il logo dell'apertura, a strati: ogni pezzo è un disegno SVG fermo, disegnato una volta sola, dentro
// una View che si muove. Il telefono compone le View senza ridisegnare i tracciati: sull'emulatore
// Android questa costruzione va al doppio dei fotogrammi di quella con i tracciati animati (ADR 0004).
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';

import { datiLogo } from '@/components/logo/logo-dati';
import { tema } from '@/theme';

import {
  avanzamento,
  curve,
  fineComposizione,
  pezziApertura,
  riflesso,
  type Parte,
  type Pezzo,
} from './regia';

/** Margine attorno a ogni pezzo, in unità del disegno: i bordi sfumati non si tagliano. */
const MARGINE = 3;

/** Disegno fermo di uno o più tracciati, nella loro scatola. */
const Disegno = memo(function Disegno({
  parti,
  k,
  colore,
}: {
  parti: readonly Parte[];
  k: number;
  colore: string;
}) {
  const x0 = Math.min(...parti.map((p) => p.riquadro.x)) - MARGINE;
  const y0 = Math.min(...parti.map((p) => p.riquadro.y)) - MARGINE;
  const x1 = Math.max(...parti.map((p) => p.riquadro.x + p.riquadro.larghezza)) + MARGINE;
  const y1 = Math.max(...parti.map((p) => p.riquadro.y + p.riquadro.altezza)) + MARGINE;
  return (
    <Svg
      width={(x1 - x0) * k}
      height={(y1 - y0) * k}
      viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`}
      style={{ position: 'absolute', left: x0 * k, top: y0 * k }}
    >
      <G fill={colore}>
        {parti.map((parte, i) => (
          <Path key={i} d={parte.d} />
        ))}
      </G>
    </Svg>
  );
});

/**
 * Un pezzo che si muove. La View è grande quanto il logo intero, così il perno si esprime in
 * unità del disegno; dentro, il disegno resta fermo.
 */
function Strato({
  pezzo,
  k,
  t,
  composto,
}: {
  pezzo: Pezzo;
  k: number;
  t: SharedValue<number>;
  /** Nella versione breve e con "riduci movimento" il logo è già composto: nessun moto. */
  composto: boolean;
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
      <Disegno parti={pezzo.parti} k={k} colore={tema.colori.oro} />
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
}: {
  t: SharedValue<number>;
  breve: boolean;
  k: number;
  larghezza: number;
  opacita: number;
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
        <Disegno parti={TUTTO} k={k} colore={riflesso.colore} />
      </Animated.View>
    </Animated.View>
  );
}

export function LogoAnimato({
  t,
  tipo,
  larghezza,
}: {
  /** Orologio dell'apertura, in ms. */
  t: SharedValue<number>;
  tipo: 'completa' | 'breve' | 'ferma';
  larghezza: number;
}) {
  const k = larghezza / datiLogo.larghezza;
  return (
    <View style={{ width: larghezza, height: datiLogo.altezza * k }}>
      {pezziApertura.map((pezzo) => (
        <Strato key={pezzo.chiave} pezzo={pezzo} k={k} t={t} composto={tipo !== 'completa'} />
      ))}
      {tipo === 'ferma'
        ? null
        : BANDE.map((banda) => (
            <Banda key={banda.larghezza} t={t} breve={tipo === 'breve'} k={k} {...banda} />
          ))}
    </View>
  );
}

const stili = StyleSheet.create({
  banda: { position: 'absolute', top: 0, bottom: 0, left: 0, overflow: 'hidden' },
  copia: { position: 'absolute', top: 0, bottom: 0, left: 0 },
});
