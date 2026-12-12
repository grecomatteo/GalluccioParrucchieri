// Apertura: il logo si compone sul fondo `sfondo-profondo`, copre l'avvio dell'app e alla fine sale
// fino al logo dell'intestazione della Home, che prende il suo posto (DESIGN.md, "Logo all'apertura";
// docs/guida/apertura.md). Montata una volta sola, sopra la navigazione, in src/app/_layout.tsx.
import * as SplashScreen from 'expo-splash-screen';
import {
  type ComponentRef,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { misuraLogo } from '@/components/logo';
import {
  attesaDatiMs,
  attesaMassimaMs,
  attesaSicurezzaMs,
  avanzamentoAvvio,
  impostaAperturaInCorso,
  leggiVersioneVista,
  misuraArrivo,
  misuraEntro,
  puoUscire,
  ricordaVersioneVista,
  sceltaApertura,
  usePassiAvvio,
  versioneAttuale,
  type Rettangolo,
  type TipoApertura,
} from '@/lib/avvio';
import { tema } from '@/theme';

import { Caricamento } from './caricamento';
import { LogoAnimato } from './logo-animato';
import { avanzamento, curve, durataUscita, inizioUscita, velocitaMedia } from './regia';

const { larghezza: LARGHEZZA, altezza: ALTEZZA } = misuraLogo('apertura');
/** Con "riduci movimento" il logo fermo resta almeno questo tempo, poi la dissolvenza. */
const SOSTA_FERMA = 600;
/** Se le immagini dei pezzi tardano, l'orologio parte comunque dopo questo tempo. */
export const ATTESA_PEZZI = 800;
/** Senza logo d'arrivo: la prima parte dell'uscita è solo salita, poi il logo svanisce. */
const QUOTA_SALITA = 0.3;
const fineAnimazione: Record<TipoApertura, number> = {
  completa: inizioUscita.completa,
  media: inizioUscita.media,
  ferma: SOSTA_FERMA,
};

const nessunCambio = () => () => undefined;

/**
 * Quale apertura mostrare, scelta una volta sola (poi la versione vista cambia, la scelta no).
 * Sul sito l'HTML statico non la sceglie, perché non conosce la memoria del browser: mostra solo il
 * fondo, e la scelta arriva appena la pagina si monta.
 */
function useTipoApertura(): TipoApertura | null {
  const riduciMovimento = useReducedMotion();
  const nelBrowser = useSyncExternalStore(
    nessunCambio,
    () => true,
    () => false,
  );
  const [scelta] = useState(() =>
    sceltaApertura({
      riduciMovimento,
      versioneVista: leggiVersioneVista(),
      versioneAttuale: versioneAttuale(),
    }),
  );
  return nelBrowser ? scelta : null;
}

type Spostamento = { dx: number; dy: number; scala: number } | null;

export function Apertura() {
  const tipo = useTipoApertura();
  const passi = usePassiAvvio();
  const [finita, setFinita] = useState(false);
  const [inUscita, setInUscita] = useState(false);
  const [animazioneFinita, setAnimazioneFinita] = useState(false);
  const [scaduta, setScaduta] = useState(false);
  const [datiScaduti, setDatiScaduti] = useState(false);
  const [pezziPronti, setPezziPronti] = useState(false);
  const uscitaPartita = useRef(false);
  const scatola = useRef<ComponentRef<typeof View>>(null);

  /** Orologio della regia e dell'uscita, in ms; avanzamento vero dell'avvio, da 0 a 1. */
  const t = useSharedValue(0);
  const u = useSharedValue(0);
  const reale = useSharedValue(0);
  const verso = useSharedValue<Spostamento>(null);

  // Il logo d'arrivo resta nascosto finché l'apertura copre la schermata.
  useLayoutEffect(() => {
    impostaAperturaInCorso(true);
    return () => impostaAperturaInCorso(false);
  }, []);

  const valore = avanzamentoAvvio(passi);
  useEffect(() => {
    reale.set(
      withTiming(valore, { duration: tema.movimento.normale, reduceMotion: ReduceMotion.Never }),
    );
  }, [reale, valore]);

  // Al primo fotogramma disegnato si toglie la schermata di sistema (stesso fondo). L'orologio parte
  // quando i pezzi del logo sono pronti da mostrare (sul telefono le immagini decodificate), al più
  // tardi dopo `ATTESA_PEZZI`, e un fotogramma dopo: così i lavori del primo disegno non cadono
  // dentro l'animazione (ADR 0004). Sul sito `tipo` arriva solo dopo l'idratazione: si parte da lì.
  useEffect(() => {
    if (tipo === null) return;
    const primo = requestAnimationFrame(() => {
      void SplashScreen.hideAsync().catch(() => undefined);
    });
    const tardi = setTimeout(() => setPezziPronti(true), ATTESA_PEZZI);
    return () => {
      cancelAnimationFrame(primo);
      clearTimeout(tardi);
    };
  }, [tipo]);

  useEffect(() => {
    if (tipo === null || !pezziPronti) return;
    let attesa: ReturnType<typeof setTimeout> | undefined;
    const fotogramma = requestAnimationFrame(() => {
      ricordaVersioneVista(versioneAttuale());
      const fine = fineAnimazione[tipo];
      t.set(
        withTiming(
          fine,
          { duration: fine, easing: Easing.linear, reduceMotion: ReduceMotion.Never },
          () => scheduleOnRN(setAnimazioneFinita, true),
        ),
      );
      attesa = setTimeout(() => setScaduta(true), attesaMassimaMs);
    });
    return () => {
      cancelAnimationFrame(fotogramma);
      clearTimeout(attesa);
    };
  }, [tipo, pezziPronti, t]);

  // Rete di sicurezza: qualunque cosa vada storta (un fotogramma che non arriva, un'animazione
  // interrotta), dopo `attesaSicurezzaMs` la schermata di sistema e l'apertura si tolgono.
  useEffect(() => {
    const sicurezza = setTimeout(() => {
      void SplashScreen.hideAsync().catch(() => undefined);
      impostaAperturaInCorso(false);
      setFinita(true);
    }, attesaSicurezzaMs);
    return () => clearTimeout(sicurezza);
  }, []);

  // Finita l'animazione, i dati della Home si aspettano al massimo `attesaDatiMs`.
  useEffect(() => {
    if (!animazioneFinita) return;
    const attesa = setTimeout(() => setDatiScaduti(true), attesaDatiMs);
    return () => clearTimeout(attesa);
  }, [animazioneFinita]);

  const pronta = puoUscire({
    animazioneFinita,
    passi,
    trascorsoMs: scaduta ? attesaMassimaMs : 0,
    dopoFineMs: datiScaduti ? attesaDatiMs : 0,
  });

  useEffect(() => {
    if (!pronta || uscitaPartita.current) return;
    uscitaPartita.current = true;
    function chiudi() {
      impostaAperturaInCorso(false);
      setFinita(true);
    }
    void (async () => {
      const arrivo = tipo === 'ferma' ? null : await misuraArrivo();
      const partenza = await misuraScatola(scatola.current);
      verso.set(
        arrivo && partenza
          ? {
              dx: arrivo.x - partenza.x,
              dy: arrivo.y - partenza.y,
              scala: arrivo.larghezza / partenza.larghezza,
            }
          : null,
      );
      setInUscita(true);
      u.set(
        withTiming(
          durataUscita,
          { duration: durataUscita, easing: Easing.linear, reduceMotion: ReduceMotion.Never },
          // Anche se l'uscita viene interrotta, l'apertura si chiude e il logo d'arrivo ricompare.
          () => scheduleOnRN(chiudi),
        ),
      );
    })();
  }, [pronta, tipo, u, verso]);

  const velo = useAnimatedStyle(() => ({
    opacity: 1 - curve.uscitaDolce(avanzamento(u.get(), 64, durataUscita - 72)),
  }));

  const logo = useAnimatedStyle(() => {
    const uu = u.get();
    const p = curve.uscita(avanzamento(uu, 0, durataUscita));
    const v = verso.get();
    if (tipo === 'ferma') {
      return { opacity: 1 - curve.uscitaDolce(avanzamento(uu, 0, durataUscita)), transform: [] };
    }
    if (v) {
      return {
        opacity: 1,
        transform: [
          { translateX: v.dx * p },
          { translateY: v.dy * p },
          { scale: 1 + (v.scala - 1) * p },
        ],
      };
    }
    // Nessun logo d'arrivo (si è aperta un'altra pagina): il logo sale un poco e svanisce.
    const svanisce = avanzamento(
      uu,
      durataUscita * QUOTA_SALITA,
      durataUscita * (1 - QUOTA_SALITA),
    );
    return {
      opacity: 1 - svanisce,
      transform: [{ translateY: -40 * p }, { scale: 1 - 0.3 * p }],
    };
  });

  if (finita) return null;

  return (
    <View
      testID="apertura"
      style={StyleSheet.absoluteFill}
      pointerEvents={inUscita ? 'none' : 'auto'}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Animated.View style={[StyleSheet.absoluteFill, stili.velo, velo]} />
      {tipo === null ? null : (
        <View style={stili.centro} pointerEvents="none">
          <Animated.View
            ref={scatola}
            style={[{ width: LARGHEZZA, height: ALTEZZA, transformOrigin: 'top left' }, logo]}
          >
            <LogoAnimato
              t={t}
              tipo={tipo}
              larghezza={LARGHEZZA}
              onPronto={() => setPezziPronti(true)}
            />
          </Animated.View>
          <View style={stili.posto}>
            {tipo === 'ferma' ? null : (
              <Caricamento
                t={t}
                reale={reale}
                u={u}
                velocita={tipo === 'media' ? velocitaMedia : 1}
              />
            )}
          </View>
        </View>
      )}
    </View>
  );
}

function misuraScatola(vista: ComponentRef<typeof View> | null): Promise<Rettangolo | null> {
  return misuraEntro(
    () =>
      new Promise((risolvi) => {
        if (!vista) return risolvi(null);
        vista.measureInWindow((x, y, larghezza, altezza) =>
          risolvi(larghezza > 0 ? { x, y, larghezza, altezza } : null),
        );
      }),
  );
}

const c = tema.movimento.apertura.caricamento as { distanzaDalLogo: number; misuraIcona: number };

const stili = StyleSheet.create({
  velo: { backgroundColor: tema.colori.sfondoProfondo },
  // Il logo sta un poco sopra il centro, il caricamento sotto: insieme restano centrati.
  centro: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  posto: { marginTop: c.distanzaDalLogo, height: c.misuraIcona },
});
