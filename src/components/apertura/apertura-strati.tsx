// Prova di fluidità, versione "a strati" (branch di prova, non si unisce).
// Ogni pezzo del logo è un disegno SVG fermo, disegnato una volta sola; si muovono solo le
// View che lo contengono (trasformazioni e opacità), che il telefono compone senza ridisegnare.
// Il riflesso è una banda che scorre con dentro una copia chiara del logo che scorre al contrario,
// così il logo resta fermo e si vede solo la parte dentro la banda.
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';

import { datiLogo } from '@/components/logo/logo-dati';

const ORO = '#EBB526';
const RIFLESSO = '#FFF4CC';
const MARGINE = 3;

const eStandard = Easing.bezier(0.2, 0.8, 0.2, 1).factory();
const eOut = Easing.bezier(0, 0, 0.58, 1).factory();
const eRiflesso = Easing.bezier(0.4, 0, 0.2, 1).factory();

function avanzamento(t: number, inizio: number, durata: number) {
  'worklet';
  return Math.min(1, Math.max(0, (t - inizio) / durata));
}

function chiavi(p: number, punti: readonly (readonly [number, number])[]) {
  'worklet';
  for (let i = 1; i < punti.length; i++) {
    const [p1, v1] = punti[i]!;
    const [p0, v0] = punti[i - 1]!;
    if (p <= p1) return v0 + ((v1 - v0) * (p - p0)) / (p1 - p0 || 1);
  }
  return punti[punti.length - 1]![1];
}

type Riquadro = { x: number; y: number; larghezza: number; altezza: number };
type Parte = { d: string; riquadro: Riquadro };
type Gruppo = keyof typeof datiLogo.gruppi;

// Disegno fermo di un pezzo: la sua scatola, un po' più larga per non tagliare i bordi.
const Pezzo = memo(function Pezzo({
  parti,
  k,
  colore,
}: {
  parti: Parte[];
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
        {parti.map((p, i) => (
          <Path key={i} d={p.d} />
        ))}
      </G>
    </Svg>
  );
});

type Stile = (t: number) => object;

// Un pezzo che si muove: la View ha le dimensioni del logo intero, così il perno si esprime
// in unità del logo, e il disegno dentro resta fermo.
function Strato({
  parti,
  k,
  t,
  breve,
  stile,
  perno,
}: {
  parti: Parte[];
  k: number;
  t: SharedValue<number>;
  breve: SharedValue<number>;
  stile: Stile;
  perno: readonly [number, number];
}) {
  // Nell'apertura breve il logo è già composto: entra solo con la dissolvenza.
  const animato = useAnimatedStyle(() => stile(breve.get() ? 5000 : t.get()));
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        { transformOrigin: [perno[0] * k, perno[1] * k, 0] },
        animato,
      ]}
    >
      <Pezzo parti={parti} k={k} colore={ORO} />
    </Animated.View>
  );
}

const centro = (r: Riquadro) => [r.x + r.larghezza / 2, r.y + r.altezza / 2] as const;
const g = (nome: Gruppo) => datiLogo.gruppi[nome] as unknown as Parte[];

function strati(k: number) {
  const lista: {
    chiave: string;
    parti: Parte[];
    perno: readonly [number, number];
    stile: Stile;
  }[] = [];
  const [manico, ...lame] = g('elementi-5');
  const r5 = manico!.riquadro;
  lista.push({
    chiave: 'forbici-0',
    parti: [manico!],
    perno: [r5.x + r5.larghezza / 2, r5.y + r5.altezza],
    stile: (t) => {
      'worklet';
      const p = eStandard(avanzamento(t, 0, 368));
      const s = 0.84 + 0.16 * p;
      return { opacity: p, transform: [{ translateY: 26 * (1 - p) * k }, { scale: s }] };
    },
  });
  lame.forEach((lama, i) => {
    const segno = i === 0 ? 1 : -1;
    lista.push({
      chiave: `forbici-${i + 1}`,
      parti: [lama],
      perno: [480, 286],
      stile: (t) => {
        'worklet';
        const p = eOut(avanzamento(t, 224, 576));
        const gradi =
          chiavi(p, [
            [0, 40],
            [0.6, -6],
            [0.82, 2],
            [1, 0],
          ]) * segno;
        return { opacity: Math.min(1, p / 0.6), transform: [{ rotate: `${gradi}deg` }] };
      },
    });
  });
  for (const nome of ['elementi-1', 'elementi-4'] as const) {
    const inizio = nome === 'elementi-1' ? 656 : 1440;
    g(nome).forEach((parte, i) => {
      lista.push({
        chiave: `${nome}-${i}`,
        parti: [parte],
        perno: centro(parte.riquadro),
        stile: (t) => {
          'worklet';
          const p = eStandard(avanzamento(t, inizio, 320));
          return { transform: [{ scaleX: Math.max(p, 0.001) }] };
        },
      });
    });
  }
  g('elementi-2').forEach((parte, i) => {
    lista.push({
      chiave: `lettera-${i}`,
      parti: [parte],
      perno: centro(parte.riquadro),
      stile: (t) => {
        'worklet';
        const p = eStandard(avanzamento(t, 760 + i * 21, 304));
        return { opacity: p, transform: [{ translateY: 20 * (1 - p) * k }] };
      },
    });
  });
  g('elementi-3').forEach((parte, i) => {
    lista.push({
      chiave: `stella-${i}`,
      parti: [parte],
      perno: centro(parte.riquadro),
      stile: (t) => {
        'worklet';
        const p = eOut(avanzamento(t, 1200 + i * 48, 256));
        const s = Math.max(
          chiavi(p, [
            [0, 0],
            [0.6, 1.5],
            [1, 1],
          ]),
          0.001,
        );
        return { transform: [{ scale: s }] };
      },
    });
  });
  lista.push({
    chiave: 'sottotitolo',
    parti: g('elementi-6'),
    perno: [0, 0],
    stile: (t) => {
      'worklet';
      const p = eStandard(avanzamento(t, 1360, 320));
      return { opacity: p, transform: [{ translateY: 10 * (1 - p) * k }] };
    },
  });
  return lista;
}

const TUTTO = Object.values(datiLogo.gruppi).flat() as unknown as Parte[];
// Tre bande sovrapposte, dalla più larga e tenue alla più stretta e chiara: un gradiente a gradini.
const BANDE = [
  { larghezza: 150, opacita: 0.22 },
  { larghezza: 90, opacita: 0.3 },
  { larghezza: 40, opacita: 0.45 },
] as const;

function Banda({
  t,
  breve,
  k,
  larghezza,
  opacita,
}: {
  t: SharedValue<number>;
  breve: SharedValue<number>;
  k: number;
  larghezza: number;
  opacita: number;
}) {
  const w = larghezza * k;
  // Il centro della banda va da -320 a 1280 unità del logo, come il gradiente del prototipo.
  const posizione = (tt: number) => {
    'worklet';
    const p = eRiflesso(avanzamento(tt, breve.get() ? 144 : 1720, 576));
    return (-320 + 1600 * p) * k - w / 2;
  };
  const fuori = useAnimatedStyle(() => {
    const tt = t.get();
    const attiva = tt > (breve.get() ? 144 : 1720) && tt < (breve.get() ? 720 : 2296);
    return {
      opacity: attiva ? opacita : 0,
      transform: [{ translateX: posizione(tt) }, { skewX: '-20deg' }],
    };
  });
  const dentro = useAnimatedStyle(() => ({
    transform: [{ skewX: '20deg' }, { translateX: -posizione(t.get()) }],
  }));
  return (
    <Animated.View style={[stili.banda, { width: w }, fuori]}>
      <Animated.View style={[stili.copia, { width: datiLogo.larghezza * k }, dentro]}>
        <Pezzo parti={TUTTO} k={k} colore={RIFLESSO} />
      </Animated.View>
    </Animated.View>
  );
}

export function LogoAStrati({
  t,
  breve,
  larghezza,
}: {
  t: SharedValue<number>;
  breve: SharedValue<number>;
  larghezza: number;
}) {
  const k = larghezza / datiLogo.larghezza;
  const lista = strati(k);
  return (
    <View style={{ width: larghezza, height: datiLogo.altezza * k }}>
      {lista.map((s) => (
        <Strato
          key={s.chiave}
          parti={s.parti}
          k={k}
          t={t}
          breve={breve}
          stile={s.stile}
          perno={s.perno}
        />
      ))}
      {BANDE.map((b) => (
        <Banda key={b.larghezza} t={t} breve={breve} k={k} {...b} />
      ))}
    </View>
  );
}

const stili = StyleSheet.create({
  banda: { position: 'absolute', top: 0, bottom: 0, left: 0, overflow: 'hidden' },
  copia: { position: 'absolute', top: 0, bottom: 0, left: 0 },
});
