// Lo screen reader (VoiceOver, TalkBack, sul sito quello che React Native Web sa dire) è acceso?
// `null` finché non si sa: chi lo usa decide se aspettare o partire dal caso più comune.
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export function useLettoreSchermo(): boolean | null {
  const [acceso, setAcceso] = useState<boolean | null>(null);
  useEffect(() => {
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
  }, []);
  return acceso;
}
