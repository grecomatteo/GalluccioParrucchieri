// Sul sito `expo-calendar` non c'è: si scarica il file .ics, generato qui (nessun dato al
// server), che il computer apre con il suo calendario. Il Blob si revoca come per lo scarico dei
// dati del profilo (src/lib/profilo/consegna.web.ts).
import { attesaRevoca } from '@/lib/profilo/consegna.web';

import { fileIcs, nomeFileIcs, type EsitoCalendario, type EventoCalendario } from './evento';

export * from './evento';

export async function aggiungiAlCalendario(
  e: EventoCalendario,
  fuso: string,
  adesso: Date = new Date(),
): Promise<EsitoCalendario> {
  let url: string | null = null;
  try {
    url = URL.createObjectURL(
      new Blob([fileIcs(e, adesso)], { type: 'text/calendar;charset=utf-8' }),
    );
    const collegamento = document.createElement('a');
    collegamento.href = url;
    collegamento.download = nomeFileIcs(e, fuso);
    collegamento.rel = 'noopener';
    document.body.appendChild(collegamento);
    collegamento.click();
    collegamento.remove();
    return 'fatto';
  } catch {
    return 'errore';
  } finally {
    const daRevocare = url;
    if (daRevocare) setTimeout(() => URL.revokeObjectURL(daRevocare), attesaRevoca);
  }
}
