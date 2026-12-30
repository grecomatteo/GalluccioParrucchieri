// Zone di sistema sopra e sotto le schermate che scorrono (DESIGN.md, "Zone di sistema").
// - In alto la zona che scorre comincia sotto la barra di stato (`useMargineInAlto`): il contenuto
//   sparisce al suo bordo invece di sovrapporsi all'ora e alle icone di sistema. Dove la schermata
//   ha l'intestazione del navigatore il margine è zero: la barra di stato la copre già lei.
// - In basso, dietro un elemento che galleggia (la barra del menu), `VeloInFondo`: fondo pieno dal
//   bordo dello schermo fino a metà dell'elemento e sopra una sfumatura che lo raccorda al
//   contenuto. Così tra l'elemento e il bordo, e ai suoi lati, non affiora mezzo contenuto.
// - Ai lati, con il telefono girato, la tacca, la fotocamera o i tasti di Android
//   (`MarginiLaterali`, alla radice dell'app): tutta l'app sta tra le due zone, il fondo arriva
//   fino al bordo.
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import { HeaderShownContext } from 'expo-router/react-navigation';
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
  type EdgeInsets,
} from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { tema, useLarghezza } from '@/theme';

/** Margine in alto per le schermate senza intestazione: l'altezza della barra di stato. */
export function useMargineInAlto(): number {
  const { top } = useSafeAreaInsets();
  const conIntestazione = useContext(HeaderShownContext) ?? false;
  return conIntestazione ? 0 : top;
}

/**
 * Spazio tra la cima della zona che scorre e il titolo, uguale in tutte le pagine del gestionale:
 * passando da una voce del menu all'altra il titolo resta alla stessa altezza. Un po' più ampio
 * senza intestazione su schermo medio e largo, dove sopra non c'è niente.
 */
export function useSpazioInCima(): number {
  const conIntestazione = useContext(HeaderShownContext) ?? false;
  const fascia = useLarghezza();
  return conIntestazione || fascia === 'compatta' ? tema.spazio.m : tema.spazio.xl;
}

// I margini veri dello schermo, per ciò che si apre sopra l'app (il pannello dal basso, in un
// `Modal`): fuori da `MarginiLaterali` i margini laterali vanno ancora tenuti.
const MarginiDelloSchermo = createContext<EdgeInsets | null>(null);

/** I margini di sistema di tutto lo schermo, anche dentro `MarginiLaterali`. */
export function useMarginiDelloSchermo(): EdgeInsets {
  const dentro = useSafeAreaInsets();
  return useContext(MarginiDelloSchermo) ?? dentro;
}

/**
 * Alla radice dell'app: tiene ogni schermata fuori dalle zone di sistema ai lati (telefono girato:
 * tacca, Dynamic Island, fotocamera, tasti di Android). In verticale i margini sono zero e non
 * cambia nulla.
 */
export function MarginiLaterali({ children }: { children: ReactNode }) {
  const margini = useSafeAreaInsets();
  const { left, right } = margini;
  // Dentro, i margini laterali sono già presi: schermate, barra in alto e intestazioni li
  // leggono a zero, così non li aggiungono una seconda volta.
  const dentro = useMemo(() => ({ ...margini, left: 0, right: 0 }), [margini]);
  return (
    <MarginiDelloSchermo.Provider value={margini}>
      <SafeAreaInsetsContext.Provider value={dentro}>
        <View
          style={{
            flex: 1,
            paddingLeft: left,
            paddingRight: right,
            backgroundColor: tema.colori.sfondo,
          }}
        >
          {children}
        </View>
      </SafeAreaInsetsContext.Provider>
    </MarginiDelloSchermo.Provider>
  );
}

/** Quanto sale la sfumatura sopra la metà dell'elemento che galleggia, oltre il suo bordo. */
export const sfumaturaVelo = tema.spazio.xl;

type PropsVelo = {
  /** Dal bordo dello schermo a metà dell'elemento che galleggia: qui il fondo è pieno. */
  pieno: number;
  /** Dalla metà dell'elemento a dove la sfumatura diventa trasparente. */
  sfumato: number;
};

/** Decorazione: nascosta ai lettori di schermo; la parte sfumata lascia passare i tocchi. */
export function VeloInFondo({ pieno, sfumato }: PropsVelo) {
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="box-none"
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: pieno + sfumato }}
    >
      <View pointerEvents="none" style={{ height: sfumato }}>
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="velo-in-fondo" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={tema.colori.sfondo} stopOpacity={0} />
              <Stop offset="1" stopColor={tema.colori.sfondo} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#velo-in-fondo)" />
        </Svg>
      </View>
      <View testID="velo-in-fondo" style={{ height: pieno, backgroundColor: tema.colori.sfondo }} />
    </View>
  );
}
