// "Aggiungi al calendario" sul telefono (decisione T2-09): il modulo del sistema già compilato,
// che il cliente controlla e salva. L'app non legge mai il calendario.
// - iPhone: `expo-calendar` con il permesso "solo aggiunta" (iOS 17+, `writeOnlyAccess` nel
//   plugin), chiesto al primo tocco; poi il modulo del calendario predefinito.
// - Android: l'intent di sistema ACTION_INSERT, che non chiede permessi. `expo-calendar` 58 apre
//   il modulo solo da un calendario letto (permesso di lettura): qui non serve, e i permessi del
//   calendario sono tolti dal manifest (`blockedPermissions` in app.config.ts).
import * as Calendar from 'expo-calendar';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';

import type { EsitoCalendario, EventoCalendario } from './evento';

export * from './evento';

/** `fuso` serve solo al sito (nome del file .ics): qui l'ora è un istante assoluto. */
export async function aggiungiAlCalendario(
  e: EventoCalendario,
  _fuso: string,
): Promise<EsitoCalendario> {
  try {
    if (Platform.OS === 'android') {
      await IntentLauncher.startActivityAsync('android.intent.action.INSERT', {
        data: 'content://com.android.calendar/events',
        extra: {
          title: e.titolo,
          beginTime: e.inizio.getTime(),
          endTime: e.fine.getTime(),
          ...(e.luogo ? { eventLocation: e.luogo } : {}),
          ...(e.note ? { description: e.note } : {}),
        },
      });
      // Android non dice se l'evento è stato salvato: il modulo si è aperto.
      return 'fatto';
    }
    const permesso = await Calendar.requestCalendarPermissions(true);
    if (!permesso.granted) return 'negato';
    const risultato = await Calendar.getDefaultCalendarSync().addEventWithForm({
      title: e.titolo,
      startDate: e.inizio,
      endDate: e.fine,
      ...(e.luogo ? { location: e.luogo } : {}),
      ...(e.note ? { notes: e.note } : {}),
    });
    return risultato.action === 'canceled' ? 'annullato' : 'fatto';
  } catch {
    return 'errore';
  }
}
