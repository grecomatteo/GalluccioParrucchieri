// Su Android e sul sito una scritta con `accessibilityLiveRegion` si legge da sola quando cambia;
// su iPhone no, React Native non lo fa: si annuncia a mano. Da usare accanto a ogni
// `accessibilityLiveRegion="polite"`, con lo stesso testo.
import { NavigationContext } from 'expo-router/react-navigation';
import { useContext, useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Fa leggere a VoiceOver `testo` quando cambia, senza interrompere quello che sta dicendo. `null`
 * mentre si carica. Il primo testo non si annuncia, perché fa parte della schermata appena aperta;
 * con `appenaCompare` sì: è per ciò che prende il posto di un caricamento ("Nessun posto libero").
 * Una schermata rimasta sotto un'altra sta zitta.
 */
export function useAnnuncioSuIphone(testo: string | null, { appenaCompare = false } = {}) {
  const navigazione = useContext(NavigationContext);
  const letto = useRef<string | null>(null);
  useEffect(() => {
    if (testo === null || testo === letto.current) return;
    const primo = letto.current === null;
    letto.current = testo;
    if (Platform.OS !== 'ios' || (primo && !appenaCompare)) return;
    if (navigazione && !navigazione.isFocused()) return;
    AccessibilityInfo.announceForAccessibilityWithOptions(testo, { queue: true });
  }, [testo, appenaCompare, navigazione]);
}
