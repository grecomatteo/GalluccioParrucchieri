// Stato dell'avvio letto dall'apertura: i passi fatti e la versione dell'app.
import Constants from 'expo-constants';

import { useBarbieri, useSalone } from '@/lib/salone';
import { useSessione } from '@/lib/sessione';
import { useFontPronti } from '@/theme/caricamento-font';

import type { PassiAvvio } from './scelta';

export { leggiVersioneVista, ricordaVersioneVista } from './memoria';
export * from './scelta';
export * from './arrivo';

/** La versione dell'app (quella di app.config.ts): cambia a ogni aggiornamento dallo store. */
export function versioneAttuale(): string {
  return Constants.expoConfig?.version ?? '0';
}

/**
 * I passi dell'avvio. I primi dati della Home si chiedono subito, con le stesse chiavi della Home:
 * mentre il logo si anima sono già in viaggio, e la Home li trova nella cache.
 */
export function usePassiAvvio(): PassiAvvio {
  const font = useFontPronti();
  const { caricamento } = useSessione();
  const salone = useSalone();
  const barbieri = useBarbieri();
  return {
    font,
    sessione: !caricamento,
    // Al primo tentativo fallito non si aspettano i nuovi tentativi (fino a ~3 s senza rete): la
    // Home entra e mostra skeleton o errore mentre riprova.
    dati: [salone, barbieri].every((q) => !q.isPending || q.failureCount > 0),
  };
}
