// Dal messaggio della coda alle notifiche push, e dagli esiti dell'invio alla decisione su come
// chiudere la riga. Funzioni pure: tutte le regole di "inviata, fallita, riprova" stanno qui.

import type { Notifica, RicevutaDaSalvare } from './coda.ts';
import type { MessaggioPush, Ticket } from './expo.ts';
import { testoPush } from './testi.ts';

/** Canali Android: li crea l'app (PR 10) con questi id; un id sconosciuto non mostra niente. */
export const CANALE_APPUNTAMENTI = 'appuntamenti';
export const CANALE_PROMEMORIA = 'promemoria';

const TTL_MINIMO_S = 60;

export function messaggiPush(n: Notifica, adesso: Date): MessaggioPush[] {
  const testo = testoPush(
    {
      tipo: n.tipo,
      inizio: n.inizio,
      servizio: n.servizio,
      barbiere: n.barbiere,
      fusoOrario: n.fusoOrario,
    },
    adesso,
  );
  const promemoria = n.tipo === 'promemoria_giorno_prima' || n.tipo === 'promemoria_ora_prima';
  // Dopo l'inizio dell'appuntamento il messaggio non serve più: il servizio push non lo
  // consegna a un telefono rimasto spento fino ad allora.
  const ttl = Math.max(TTL_MINIMO_S, Math.floor((n.inizio.getTime() - adesso.getTime()) / 1000));
  return n.dispositivi.map((d) => ({
    to: d.token,
    title: testo.titolo,
    body: testo.corpo,
    // Solo tipo e appuntamento: l'app li riconosce da un elenco chiuso (spec, "Notifiche").
    data: { tipo: n.tipo, appuntamento_id: n.appuntamentoId },
    sound: 'default',
    channelId: promemoria ? CANALE_PROMEMORIA : CANALE_APPUNTAMENTI,
    // Un messaggio nuovo sullo stesso appuntamento sostituisce il precedente sul telefono.
    collapseId: n.appuntamentoId,
    ttl,
  }));
}

/** Come è andato l'invio push di un messaggio: un ticket per telefono, o un errore della richiesta. */
export type EsitoPush =
  | { tipo: 'ticket'; ticket: Ticket[] }
  | { tipo: 'temporaneo'; errore: string }
  | { tipo: 'definitivo'; errore: string };

export type EsitoEmail =
  | { tipo: 'non_richiesta' }
  | { tipo: 'inviata' }
  | { tipo: 'temporaneo'; errore: string }
  | { tipo: 'definitivo'; errore: string };

export type Decisione =
  | { azione: 'inviata'; ricevute: RicevutaDaSalvare[]; tokenDaTogliere: string[] }
  | { azione: 'fallita'; errore: string; riprova: boolean; tokenDaTogliere: string[] };

const NON_REGISTRATO = 'DeviceNotRegistered';
const TROPPI_MESSAGGI = 'MessageRateExceeded';

/**
 * Decide come chiudere un messaggio.
 * - Inviato se almeno un telefono ha avuto un ticket valido o l'email è partita (con push ed
 *   email insieme, un canale riuscito basta: riprovare rimanderebbe anche quello riuscito).
 * - Altrimenti fallito; si riprova (1, 5, 15 minuti) se l'errore è temporaneo o se sono stati
 *   tolti token non più validi: al giro dopo il database sceglie di nuovo il canale (email se non
 *   restano telefoni) o scarta il messaggio se non c'è più modo di consegnarlo.
 */
export function decidi(n: Notifica, push: EsitoPush, email: EsitoEmail): Decisione {
  const ricevute: RicevutaDaSalvare[] = [];
  const tokenDaTogliere: string[] = [];
  const errori: string[] = [];
  let temporaneo = false;

  if (push.tipo === 'ticket') {
    n.dispositivi.forEach((d, i) => {
      const t = push.ticket[i];
      if (!t) return;
      if (t.stato === 'ok') {
        ricevute.push({ dispositivo_id: d.dispositivoId, ticket: t.id });
        return;
      }
      if (t.codice === NON_REGISTRATO) tokenDaTogliere.push(d.token);
      if (t.codice === TROPPI_MESSAGGI) temporaneo = true;
      errori.push(`push: ${t.codice ?? t.messaggio}`);
    });
  } else {
    if (push.tipo === 'temporaneo') temporaneo = true;
    errori.push(`push: ${push.errore}`);
  }

  if (email.tipo === 'temporaneo' || email.tipo === 'definitivo') {
    if (email.tipo === 'temporaneo') temporaneo = true;
    errori.push(`email: ${email.errore}`);
  }

  if (ricevute.length > 0 || email.tipo === 'inviata') {
    return { azione: 'inviata', ricevute, tokenDaTogliere };
  }
  if (n.dispositivi.length === 0 && email.tipo === 'non_richiesta') {
    return { azione: 'fallita', errore: 'nessun destinatario', riprova: false, tokenDaTogliere };
  }
  return {
    azione: 'fallita',
    errore: [...new Set(errori)].join('; ') || 'invio non riuscito',
    riprova: temporaneo || tokenDaTogliere.length > 0,
    tokenDaTogliere,
  };
}
