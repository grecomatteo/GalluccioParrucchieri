// Prova di fluidità dell'apertura (branch di prova, non si unisce).
// Regia del prototipo design/prototipi/movimento/ con react-native-svg e Reanimated:
// un solo orologio sul thread dell'interfaccia, ogni parte del logo calcola il suo stato da lì.
import * as Device from 'expo-device';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, {
  Defs,
  G,
  LinearGradient,
  Path,
  Stop,
  type GProps,
  type LinearGradientProps,
  type PathProps,
} from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { LogoAStrati } from '@/components/apertura/apertura-strati';
import { datiLogo } from '@/components/logo/logo-dati';

const ORO = '#EBB526';
const RIFLESSO = '#FFF4CC';
const FONDO = '#000000';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedGradient = Animated.createAnimatedComponent(LinearGradient);

const WEB = Platform.OS === 'web';

// Tempi in ms, dalla tabella di DESIGN.md (prototipo × 0,8).
const USCITA = 2360;
const DURATA_USCITA = 520;
const USCITA_BREVE = 640;
const FINE = USCITA + DURATA_USCITA + 560;
// controllo: un quadrato che si muove (base dell'apparecchio); completa: l'apertura con i
// tracciati SVG animati (prima versione); strati e stratiBreve: pezzi SVG fermi dentro View animate.
type Tipo = 'controllo' | 'completa' | 'strati' | 'stratiBreve';
const SERIE: Tipo[] = ['controllo', 'completa', 'strati', 'strati', 'stratiBreve', 'stratiBreve'];
const NOMI: Tipo[] = ['controllo', 'completa', 'strati', 'stratiBreve'];
const MODI = { completa: 0, strati: 0, stratiBreve: 0, controllo: 1 } as const;

const eStandard = Easing.bezier(0.2, 0.8, 0.2, 1).factory();
const eOut = Easing.bezier(0, 0, 0.58, 1).factory();
const eRiflesso = Easing.bezier(0.4, 0, 0.2, 1).factory();
const eUscita = Easing.bezier(0.65, 0, 0.2, 1).factory();
const eInOut = Easing.bezier(0.42, 0, 0.58, 1).factory();

function avanzamento(t: number, inizio: number, durata: number) {
  'worklet';
  return Math.min(1, Math.max(0, (t - inizio) / durata));
}

// Interpolazione a tratti tra fotogrammi chiave [posizione, valore].
function chiavi(p: number, punti: readonly (readonly [number, number])[]) {
  'worklet';
  for (let i = 1; i < punti.length; i++) {
    const [p1, v1] = punti[i]!;
    const [p0, v0] = punti[i - 1]!;
    if (p <= p1) return v0 + ((v1 - v0) * (p - p0)) / (p1 - p0 || 1);
  }
  return punti[punti.length - 1]![1];
}

// Matrice SVG [a b c d e f] per: sposta, ruota e scala attorno al perno (cx, cy).
function matrice(
  cx: number,
  cy: number,
  sx: number,
  sy: number,
  gradi: number,
  tx: number,
  ty: number,
) {
  'worklet';
  const r = (gradi * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const a = cos * sx;
  const b = sin * sx;
  const c = -sin * sy;
  const d = cos * sy;
  return [a, b, c, d, cx + tx - a * cx - c * cy, cy + ty - b * cx - d * cy];
}

// Sul telefono React Native SVG vuole `matrix`, sul sito `transform` con sei numeri.
function propTrasformazione(m: number[]): object {
  'worklet';
  return WEB ? { transform: m } : { matrix: m };
}

type Riquadro = { x: number; y: number; larghezza: number; altezza: number };
type Parte = { d: string; riquadro: Riquadro };
type Regia = (t: number, r: Riquadro, indice: number) => { opacita: number; m: number[] };

function ParteAnimata({
  parte,
  indice,
  t,
  regia,
}: {
  parte: Parte;
  indice: number;
  t: SharedValue<number>;
  regia: Regia;
}) {
  const props = useAnimatedProps(() => {
    const { opacita, m } = regia(t.get(), parte.riquadro, indice);
    return { opacity: opacita, ...propTrasformazione(m) } as PathProps;
  });
  return <AnimatedPath d={parte.d} animatedProps={props} />;
}

const centro = (r: Riquadro) => {
  'worklet';
  return [r.x + r.larghezza / 2, r.y + r.altezza / 2] as const;
};

const regie: Record<string, Regia> = {
  'elementi-5': (t, r, i) => {
    'worklet';
    if (i === 0) {
      const p = eStandard(avanzamento(t, 0, 368));
      return {
        opacita: p,
        m: matrice(
          r.x + r.larghezza / 2,
          r.y + r.altezza,
          0.84 + 0.16 * p,
          0.84 + 0.16 * p,
          0,
          0,
          26 * (1 - p),
        ),
      };
    }
    const p = eOut(avanzamento(t, 224, 576));
    const segno = i === 1 ? 1 : -1;
    const gradi =
      chiavi(p, [
        [0, 40],
        [0.6, -6],
        [0.82, 2],
        [1, 0],
      ]) * segno;
    return { opacita: Math.min(1, p / 0.6), m: matrice(480, 286, 1, 1, gradi, 0, 0) };
  },
  'elementi-1': (t, r) => {
    'worklet';
    const p = eStandard(avanzamento(t, 656, 320));
    const [cx, cy] = centro(r);
    return { opacita: 1, m: matrice(cx, cy, Math.max(p, 0.001), 1, 0, 0, 0) };
  },
  'elementi-2': (t, _r, i) => {
    'worklet';
    const p = eStandard(avanzamento(t, 760 + i * 21, 304));
    return { opacita: p, m: [1, 0, 0, 1, 0, 20 * (1 - p)] };
  },
  'elementi-3': (t, r, i) => {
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
    const [cx, cy] = centro(r);
    return { opacita: 1, m: matrice(cx, cy, s, s, 0, 0, 0) };
  },
  'elementi-4': (t, r) => {
    'worklet';
    const p = eStandard(avanzamento(t, 1440, 320));
    const [cx, cy] = centro(r);
    return { opacita: 1, m: matrice(cx, cy, Math.max(p, 0.001), 1, 0, 0, 0) };
  },
};

function GruppoAnimato({
  nome,
  t,
}: {
  nome: keyof typeof datiLogo.gruppi;
  t: SharedValue<number>;
}) {
  const parti = datiLogo.gruppi[nome] as readonly Parte[];
  const regia = regie[nome];
  if (!regia) return null;
  return (
    <G>
      {parti.map((parte, i) => (
        <ParteAnimata key={i} parte={parte} indice={i} t={t} regia={regia} />
      ))}
    </G>
  );
}

// "L.G. Hair Style" entra tutto insieme: un solo gruppo animato.
function Sottotitolo({ t }: { t: SharedValue<number> }) {
  const props = useAnimatedProps(() => {
    const p = eStandard(avanzamento(t.get(), 1360, 320));
    return { opacity: p, ...propTrasformazione([1, 0, 0, 1, 0, 10 * (1 - p)]) } as GProps;
  });
  return (
    <AnimatedG animatedProps={props}>
      {datiLogo.gruppi['elementi-6'].map((parte, i) => (
        <Path key={i} d={parte.d} />
      ))}
    </AnimatedG>
  );
}

const TAN = Math.tan((-20 * Math.PI) / 180);

function Logo({
  t,
  breve,
  larghezza,
}: {
  t: SharedValue<number>;
  breve: SharedValue<number>;
  larghezza: number;
}) {
  const gradiente = useAnimatedProps(() => {
    const inizio = breve.get() ? 144 : 1720;
    const p = eRiflesso(avanzamento(t.get(), inizio, 576));
    return {
      gradientTransform: [1, 0, TAN, 1, -320 + 1600 * p, 0],
    } as unknown as LinearGradientProps;
  });
  return (
    <Svg
      width={larghezza}
      height={(larghezza * datiLogo.altezza) / datiLogo.larghezza}
      viewBox={`0 0 ${datiLogo.larghezza} ${datiLogo.altezza}`}
    >
      <Defs>
        <AnimatedGradient
          id="oro"
          gradientUnits="userSpaceOnUse"
          x1={0}
          y1={0}
          x2={300}
          y2={0}
          animatedProps={gradiente}
        >
          <Stop offset={0} stopColor={ORO} />
          <Stop offset={0.5} stopColor={RIFLESSO} />
          <Stop offset={1} stopColor={ORO} />
        </AnimatedGradient>
      </Defs>
      <G fill="url(#oro)">
        <GruppoAnimato nome="elementi-1" t={t} />
        <GruppoAnimato nome="elementi-2" t={t} />
        <GruppoAnimato nome="elementi-3" t={t} />
        <GruppoAnimato nome="elementi-4" t={t} />
        <GruppoAnimato nome="elementi-5" t={t} />
        <Sottotitolo t={t} />
      </G>
    </Svg>
  );
}

const FORBICI =
  'M238.78,183.79,98.28,87.65A40.18,40.18,0,0,0,100,76a40,40,0,1,0-15.29,31.45l30,20.56-30,20.56a40,40,0,1,0,3.57,59.74h0A39.73,39.73,0,0,0,100,180a40.18,40.18,0,0,0-1.72-11.66L136,142.54l89.22,61.06a12,12,0,0,0,13.56-19.81ZM71.31,191.33h0A16,16,0,1,1,76,180,16,16,0,0,1,71.31,191.33ZM48.69,87.3a16,16,0,1,1,22.62,0h0A16,16,0,0,1,48.69,87.3Zm112.82,23.24a12,12,0,0,1,3.13-16.68L225.22,52.4a12,12,0,0,1,13.56,19.81l-60.59,41.46a12,12,0,0,1-16.68-3.13Z';

const LARGHEZZA_TAGLIO = 140;
const TRATTI = Array.from({ length: Math.ceil(LARGHEZZA_TAGLIO / 11) }, (_, i) => i * 11);

function Caricamento({ t, breve }: { t: SharedValue<number>; breve: SharedValue<number> }) {
  const contenitore = useAnimatedStyle(() => {
    if (breve.get()) return { opacity: 0 };
    const p = avanzamento(t.get(), 280, USCITA - 280);
    return {
      opacity: chiavi(p, [
        [0, 0],
        [0.1, 1],
        [0.9, 1],
        [1, 0],
      ]),
    };
  });
  const passi = useAnimatedStyle(() => {
    const p = eInOut(avanzamento(t.get(), 280, USCITA - 400));
    return {
      transform: [
        {
          scaleX: Math.max(
            chiavi(p, [
              [0, 0],
              [0.3, 0.35],
              [0.65, 0.6],
              [1, 1],
            ]),
            0.001,
          ),
        },
      ],
    };
  });
  const forbici = useAnimatedStyle(() => {
    const tt = t.get();
    const p = eInOut(avanzamento(tt, 280, USCITA - 400));
    const x =
      chiavi(p, [
        [0, 0],
        [0.3, 0.35],
        [0.65, 0.6],
        [1, 1],
      ]) * LARGHEZZA_TAGLIO;
    const fase = ((tt - 280) / 136) % 2;
    const oscilla = fase < 1 ? -9 + 16 * fase : 7 - 16 * (fase - 1);
    return { transform: [{ translateX: x - 4 }, { rotate: `${oscilla}deg` }] };
  });
  return (
    <Animated.View style={[stili.taglio, contenitore]}>
      {TRATTI.map((x) => (
        <View key={x} style={[stili.tratto, { left: x }]} />
      ))}
      <Animated.View style={[stili.pieno, passi]} />
      <Animated.View style={[stili.forbici, forbici]}>
        <Svg width={22} height={22} viewBox="0 0 256 256">
          <Path d={FORBICI} fill={ORO} />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

type Misura = {
  quando: number;
  fotogrammi: number;
  media: number;
  peggiore: number;
  oltre32: number;
  fps: number;
};

export function ProvaApertura() {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const t = useSharedValue(0);
  const breve = useSharedValue(0);
  const somma = useSharedValue(0);
  const conta = useSharedValue(0);
  const peggiore = useSharedValue(0);
  const oltre = useSharedValue(0);
  const quando = useSharedValue(0);
  const modo = useSharedValue(0);
  const c = useSharedValue(0);
  const indiceTipo = useSharedValue(0);
  const [versioneManuale, setVersione] = useState<'svg' | 'strati'>('strati');
  const [misure, setMisure] = useState<(Misura & { tipo: string })[]>([]);

  const LARGHEZZA_LOGO = 230;
  const altezzaLogo = (LARGHEZZA_LOGO * datiLogo.altezza) / datiLogo.larghezza;
  const scalaFinale = 64 / altezzaLogo;
  const yIniziale = height / 2 - altezzaLogo / 2 - 40;
  const yFinale = insets.top + 12;

  const finito = useSharedValue(1);
  const [serieAttiva, setSerieAttiva] = useState(true);

  const finisci = (m: Misura & { tipo: string }) => {
    setMisure((prima) => [...prima, m]);
    console.log(
      `MISURA_APERTURA ${JSON.stringify({ ...m, modello: Device.modelName, os: Platform.OS, versione: Platform.Version })}`,
    );
    if (WEB) (globalThis as { __misuraApertura?: Misura }).__misuraApertura = m;
  };

  // Conta i fotogrammi sul thread dell'interfaccia mentre l'orologio corre.
  useFrameCallback((info) => {
    'worklet';
    if (finito.get()) return;
    const dt = info.timeSincePreviousFrame;
    const orologio = modo.get() === 0 ? t.get() : c.get();
    if (dt != null && orologio > 0) {
      somma.set(somma.get() + dt);
      conta.set(conta.get() + 1);
      if (dt > peggiore.get()) {
        peggiore.set(dt);
        quando.set(orologio);
      }
      if (dt > 32) oltre.set(oltre.get() + 1);
    }
    const fine = modo.get() === 0 && breve.get() ? USCITA_BREVE + DURATA_USCITA : FINE;
    if (orologio >= fine) {
      finito.set(1);
      const n = conta.get();
      const media = n ? somma.get() / n : 0;
      scheduleOnRN(finisci, {
        tipo: NOMI[indiceTipo.get()] ?? '?',
        fotogrammi: n,
        media,
        peggiore: peggiore.get(),
        oltre32: oltre.get(),
        quando: Math.round(quando.get()),
        fps: media ? 1000 / media : 0,
      });
    }
  });

  const parti = (tipo: Tipo) => {
    if (WEB) (globalThis as { __misuraApertura?: Misura | null }).__misuraApertura = null;
    cancelAnimation(t);
    cancelAnimation(c);
    const corta = tipo === 'stratiBreve';
    modo.set(MODI[tipo]);
    indiceTipo.set(NOMI.indexOf(tipo));
    t.set(0);
    c.set(0);
    breve.set(corta ? 1 : 0);
    somma.set(0);
    conta.set(0);
    peggiore.set(0);
    oltre.set(0);
    quando.set(0);
    finito.set(0);
    const durata = (corta ? USCITA_BREVE + DURATA_USCITA : FINE) + 10;
    const corsa = withTiming(durata, { duration: durata, easing: Easing.linear });
    if (MODI[tipo] === 0) t.set(corsa);
    else c.set(corsa);
  };

  const avviaSerie = () => {
    setMisure([]);
    setSerieAttiva(true);
  };

  // Serie automatica: tre complete e due brevi, così i numeri arrivano senza toccare nulla.
  useEffect(() => {
    if (!serieAttiva) return;
    if (misure.length >= SERIE.length) {
      console.log('MISURA_APERTURA_FINE');
      return;
    }
    const prossima = SERIE[misure.length]!;
    const attesa = setTimeout(() => parti(prossima), misure.length === 0 ? 600 : 900);
    return () => clearTimeout(attesa);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serieAttiva, misure.length]);

  const inSerie = serieAttiva && misure.length < SERIE.length;
  const versione = inSerie
    ? SERIE[misure.length]!.startsWith('strati')
      ? 'strati'
      : 'svg'
    : versioneManuale;

  const logo = useAnimatedStyle(() => {
    const inizio = breve.get() ? USCITA_BREVE : USCITA;
    const p = eUscita(avanzamento(t.get(), inizio, DURATA_USCITA));
    const dissolvenza = breve.get() ? eOut(avanzamento(t.get(), 0, 192)) : 1;
    const s = 1 + (scalaFinale - 1) * p;
    return {
      opacity: dissolvenza,
      transform: [{ translateY: yIniziale + (yFinale - yIniziale) * p }, { scale: s }],
    };
  });
  const velo = useAnimatedStyle(() => {
    const inizio = (breve.get() ? USCITA_BREVE : USCITA) + 64;
    return { opacity: 1 - eOut(avanzamento(t.get(), inizio, 448)) };
  });
  const quadrato = useAnimatedStyle(() => ({
    opacity: modo.get() === 1 ? 1 : 0,
    transform: [
      { translateY: yIniziale },
      { translateX: Math.sin(c.get() / 160) * 100 },
      { rotate: `${c.get() / 8}deg` },
    ],
  }));
  const caricamento = useAnimatedStyle(() => ({
    transform: [{ translateY: yIniziale + altezzaLogo + 52 }],
  }));

  return (
    <View style={stili.schermo}>
      <View style={[stili.home, { paddingTop: insets.top + 100 }]}>
        <Text style={stili.titolo}>Home (finta)</Text>
        <View style={stili.misura} testID="misura">
          <Text style={stili.riga}>
            {Device.modelName ?? Platform.OS} · {Platform.OS} {String(Platform.Version)}
          </Text>
          {misure.map((m, i) => (
            <Text
              key={i}
              style={[stili.riga, m.fps >= 55 && m.peggiore <= 32 ? stili.ok : stili.ko]}
            >
              {i + 1}. {m.tipo}: {m.fps.toFixed(1)} fps · peggiore {m.peggiore.toFixed(1)} ms ·
              oltre 32 ms: {m.oltre32}
            </Text>
          ))}
          <Text style={stili.nota}>
            Soglia: almeno 55 fps di media e nessun fotogramma oltre 32 ms.
          </Text>
        </View>
        <View style={stili.comandi}>
          <Pressable style={stili.pulsante} onPress={avviaSerie} accessibilityRole="button">
            <Text style={stili.testoPulsante}>Serie</Text>
          </Pressable>
          <Pressable
            style={stili.pulsante}
            onPress={() => {
              setSerieAttiva(false);
              setVersione('strati');
              parti('strati');
            }}
            accessibilityRole="button"
          >
            <Text style={stili.testoPulsante}>Strati</Text>
          </Pressable>
          <Pressable
            style={stili.pulsante}
            onPress={() => {
              setSerieAttiva(false);
              setVersione('strati');
              parti('stratiBreve');
            }}
            accessibilityRole="button"
          >
            <Text style={stili.testoPulsante}>Breve</Text>
          </Pressable>
        </View>
      </View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, stili.velo, velo]} />
      <Animated.View pointerEvents="none" style={[stili.quadrato, quadrato]} />
      <Animated.View pointerEvents="none" style={[stili.caricamento, caricamento]}>
        <Caricamento t={t} breve={breve} />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[
          stili.logo,
          {
            width: LARGHEZZA_LOGO,
            height: altezzaLogo,
            transformOrigin: 'top center',
          },
          logo,
        ]}
      >
        {versione === 'strati' ? (
          <LogoAStrati t={t} breve={breve} larghezza={LARGHEZZA_LOGO} />
        ) : (
          <Logo t={t} breve={breve} larghezza={LARGHEZZA_LOGO} />
        )}
      </Animated.View>
    </View>
  );
}

const stili = StyleSheet.create({
  schermo: { flex: 1, backgroundColor: '#0E0E0E' },
  home: { flex: 1, alignItems: 'center', gap: 16, paddingHorizontal: 20 },
  titolo: { color: '#F4F1EA', fontSize: 22, fontWeight: '800' },
  misura: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#1A1A1A',
    gap: 4,
    alignSelf: 'stretch',
  },
  riga: { color: '#F4F1EA', fontSize: 15 },
  ok: { color: '#7BD88F' },
  nota: { color: '#A8A6A0', fontSize: 13 },
  ko: { color: '#FF7A6B' },
  comandi: { flexDirection: 'row', gap: 12 },
  pulsante: {
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: 14,
    backgroundColor: ORO,
    justifyContent: 'center',
  },
  testoPulsante: { color: '#0E0E0E', fontWeight: '800', fontSize: 15 },
  velo: { backgroundColor: FONDO },
  quadrato: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    width: 80,
    height: 80,
    borderRadius: 16,
    backgroundColor: ORO,
  },
  logo: { position: 'absolute', top: 0, alignSelf: 'center' },
  caricamento: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
  taglio: { width: LARGHEZZA_TAGLIO, height: 24 },
  tratto: { position: 'absolute', top: 11, width: 6, height: 2, backgroundColor: '#4A4A4A' },
  pieno: {
    position: 'absolute',
    top: 11,
    left: 0,
    width: LARGHEZZA_TAGLIO,
    height: 2,
    backgroundColor: ORO,
    transformOrigin: 'left center',
  },
  forbici: { position: 'absolute', left: 0, top: 1, width: 22, height: 22 },
});
