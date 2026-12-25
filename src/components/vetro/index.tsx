// Vetro della barra del menu: il fondo su cui si intravede il contenuto che scorre sotto.
// - iPhone con iOS 26 o più recente: il Liquid Glass del sistema (expo-glass-effect), che segue da
//   solo "Riduci trasparenza" e il contrasto scelti nelle impostazioni.
// - iPhone precedenti e Android da 12: sfocatura del sistema (expo-blur) con la stessa tinta.
// - Android fino a 11: fondo pieno. Lì la sfocatura passa da un'API lenta e la pagina scatterebbe.
// Sul sito c'è index.web.tsx. Su Android la sfocatura va detta: `SottoIlVetro` segna il contenuto
// di ogni scheda e `Vetro` sfoca quello della scheda aperta (`sopra`).
import { BlurTargetView, BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type ComponentRef,
  type ReactElement,
  type RefObject,
} from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { tema } from '@/theme';

export type PropsVetro = {
  /** Chiave della scheda che scorre sotto (`SottoIlVetro`); serve solo ad Android. */
  sopra?: string;
};

export type PropsSottoIlVetro = { chiave: string; children: ReactElement };

/** Android 12: la prima versione che sfoca con la scheda grafica. */
const androidCheSfoca = 31;
const sfocaSuAndroid = () =>
  Platform.OS === 'android' && Number(Platform.Version) >= androidCheSfoca;

// Le schede montate. La barra e le schede sono sorelle: si parlano da qui, senza ridisegnare le
// schede quando la barra cambia.
type Vista = ComponentRef<typeof View>;
type Bersaglio = RefObject<Vista | null>;
const bersagli = new Map<string, Bersaglio>();
const ascoltatori = new Set<() => void>();
const avvisa = () => ascoltatori.forEach((ascolta) => ascolta());
function iscrivi(ascolta: () => void) {
  ascoltatori.add(ascolta);
  return () => void ascoltatori.delete(ascolta);
}

/** Il contenuto di una scheda che passa sotto il vetro. Fuori da Android 12+ non aggiunge niente. */
export function SottoIlVetro({ chiave, children }: PropsSottoIlVetro): ReactElement {
  return sfocaSuAndroid() ? <Sfocabile chiave={chiave}>{children}</Sfocabile> : children;
}

function Sfocabile({ chiave, children }: PropsSottoIlVetro) {
  const vista = useRef<Vista>(null);
  useEffect(() => {
    bersagli.set(chiave, vista);
    avvisa();
    return () => {
      bersagli.delete(chiave);
      avvisa();
    };
  }, [chiave]);
  return (
    <BlurTargetView ref={vista} style={{ flex: 1 }}>
      {children}
    </BlurTargetView>
  );
}

const forma = [StyleSheet.absoluteFill, { borderRadius: tema.raggio.pillola }] as const;
const filo = { borderWidth: 1, borderColor: tema.colori.bordoVetro } as const;

/** Riempie il contenitore; sta dietro ai comandi, non prende tocchi e lo screen reader lo salta. */
export function Vetro({ sopra }: PropsVetro) {
  return (
    <View
      testID="vetro"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    >
      <Materiale sopra={sopra} />
    </View>
  );
}

function Materiale({ sopra }: PropsVetro) {
  const bersaglio = useSyncExternalStore(iscrivi, () => bersagli.get(sopra ?? ''));
  // Alcune beta di iOS 26 dicono di avere il vetro ma non l'API, e l'app si chiuderebbe.
  if (Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable()) {
    return (
      <GlassView
        testID="vetro-liquido"
        glassEffectStyle="regular"
        colorScheme="dark"
        tintColor={tema.colori.vetroLiquido}
        // Il raggio vero, non 999: qui la forma decide anche come il vetro piega la luce ai bordi.
        style={[StyleSheet.absoluteFill, { borderRadius: tema.misura.barraMenu / 2 }]}
      />
    );
  }
  if (Platform.OS === 'ios' || (sfocaSuAndroid() && bersaglio)) {
    return (
      <>
        <BlurView
          // Un'altra scheda è un altro contenuto da sfocare: la vista nativa riparte da quello.
          key={sopra}
          testID="vetro-sfocato"
          tint="dark"
          intensity={tema.vetro.sfocatura}
          blurTarget={bersaglio}
          blurMethod="dimezisBlurViewSdk31Plus"
          // Il raggio vero, come nel vetro di iOS 26: su Android taglia la sfocatura con questa forma.
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: tema.misura.barraMenu / 2, overflow: 'hidden' },
          ]}
        />
        <View style={[...forma, filo, { backgroundColor: tema.colori.vetro }]} />
      </>
    );
  }
  return (
    <View
      testID="vetro-pieno"
      style={[...forma, filo, { backgroundColor: tema.colori.superficie }]}
    />
  );
}
