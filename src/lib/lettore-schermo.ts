// Lo screen reader (VoiceOver, TalkBack) è acceso? `null` finché non si sa: chi lo usa decide se
// aspettare o partire dal caso più comune. Sul sito il browser non lo dice e React Native Web
// risponde sempre `true`: lì vale `false`, altrimenti ogni pagina crederebbe di averlo acceso.
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

export function useLettoreSchermo(): boolean | null {
  const sulSito = Platform.OS === 'web';
  const [acceso, setAcceso] = useState<boolean | null>(sulSito ? false : null);
  useEffect(() => {
    if (sulSito) return;
    let vivo = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then((v) => {
        if (vivo) setAcceso(v);
      })
      .catch(() => {
        if (vivo) setAcceso(false);
      });
    const iscrizione = AccessibilityInfo.addEventListener('screenReaderChanged', setAcceso);
    return () => {
      vivo = false;
      iscrizione.remove();
    };
  }, [sulSito]);
  return acceso;
}
