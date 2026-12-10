// Livello dati dell'app: un solo client di TanStack Query, con la cache condivisa tra le schermate
// (Home e profilo leggono gli stessi dati del salone una volta sola).
import { focusManager, QueryClient } from '@tanstack/react-query';
import { AppState, Platform, type AppStateStatus } from 'react-native';

/** Per 5 minuti un dato letto vale come fresco: niente nuove letture cambiando schermata. */
export const durataFreschezza = 5 * 60 * 1000;

export function creaClientDati(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: durataFreschezza,
        // Due nuovi tentativi, poi la sezione mostra l'errore con "Riprova".
        retry: 2,
      },
    },
  });
}

/** Il client dell'app. I test ne creano uno loro con `creaClientDati()`. */
export const clientDati = creaClientDati();

/**
 * Sul telefono "in primo piano" vuol dire app attiva: al ritorno dallo sfondo i dati più vecchi
 * di 5 minuti si rileggono. Sul sito TanStack Query ascolta già la visibilità della pagina.
 * Restituisce la funzione che smette di ascoltare.
 */
export function collegaPrimoPiano(): () => void {
  if (Platform.OS === 'web') return () => undefined;
  const sottoscrizione = AppState.addEventListener('change', (stato: AppStateStatus) => {
    focusManager.setFocused(stato === 'active');
  });
  return () => sottoscrizione.remove();
}
