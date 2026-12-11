// "Aggiungi al calendario" sul telefono (decisione T2-09): il modulo del sistema già compilato,
// che il cliente controlla e salva. L'app non legge mai il calendario.
// Si usa `createEventInCalendarAsync` di `expo-calendar/legacy`, che la versione 58 tiene accanto
// all'API a classi: è l'unica che apre il modulo senza permessi.
// - iPhone con iOS 17 o successivo: il modulo del sistema gira fuori dall'app e non chiede nulla.
//   Con iOS 16 il sistema vuole ancora il permesso del calendario: si chiede al tocco.
// - Android: l'intent ACTION_INSERT, senza permessi; i permessi del calendario che il plugin
//   aggiunge sono tolti dal manifest (`blockedPermissions` in app.config.ts).
// L'API a classi (`addEventWithForm`) chiederebbe sempre il permesso su iPhone e su Android vuole
// un calendario letto con il permesso di lettura: non si usa.
import * as Calendario from 'expo-calendar/legacy';
import { Platform } from 'react-native';

import type { EsitoCalendario, EventoCalendario } from './evento';

export * from './evento';

/** iOS prima della 17: il modulo del calendario vuole il permesso. */
function serveIlPermesso(): boolean {
  return Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) < 17;
}

/** `fuso` serve solo al sito (nome del file .ics): qui l'ora è un istante assoluto. */
export async function aggiungiAlCalendario(
  e: EventoCalendario,
  _fuso: string,
): Promise<EsitoCalendario> {
  try {
    if (serveIlPermesso()) {
      const permesso = await Calendario.requestCalendarPermissionsAsync();
      if (!permesso.granted) return 'negato';
    }
    const risultato = await Calendario.createEventInCalendarAsync(
      {
        title: e.titolo,
        startDate: e.inizio,
        endDate: e.fine,
        ...(e.luogo ? { location: e.luogo } : {}),
        ...(e.note ? { notes: e.note } : {}),
      },
      // Android: si aspetta che il cliente torni dal calendario, invece di aprirlo come
      // un'app a parte; Android non dice comunque se l'evento è stato salvato.
      { startNewActivityTask: false },
    );
    return risultato.action === 'canceled' ? 'annullato' : 'fatto';
  } catch {
    // Nessuna app di calendario su Android, modulo già aperto, Expo Go senza il modulo.
    return 'errore';
  }
}
