// Dal messaggio della coda alle notifiche push, e dagli esiti dell'invio alla decisione su come
// chiudere la riga. Funzioni pure: tutte le regole di "inviata, fallita, riprova" stanno qui.

import type {
  Messaggio,
  Notifica,
  NotificaAvviso,
  NotificaGiornata,
  NotificaPremio,
  RicevutaDaSalvare,
} from './coda.ts';
import type { MessaggioPush, Ticket } from './expo.ts';
import { inizioDelGiorno, testoGiornata, testoPremio, testoPush } from './testi.ts';

/** Canali Android: li crea l'app (PR 10) con questi id; un id sconosciuto non mostra niente. */
export const CANALE_APPUNTAMENTI = 'appuntamenti';
export const CANALE_PROMEMORIA = 'promemoria';
/** Gli avvisi ai barbieri: canale che l'app crea solo per lo staff (tappa 3, PR 15). */
export const CANALE_SALONE = 'salone';

/** Gli avvisi del salone: chi non li vuole spegne questo canale e tiene gli altri (tappa 5). */
export const CANALE_NOVITA = 'novita';

const TTL_MINIMO_S = 60;
/** Quanto vale un messaggio senza appuntamento per un telefono spento (migrazione 0065). */
const TTL_PREMIO_S = 24 * 3600;
const TTL_GIORNATA_S = 3 * 3600;

/** La carta piena e la giornata da confermare: nessun appuntamento da cui prendere chiave e scadenza. */
function messaggiFedelta(n: NotificaPremio | NotificaGiornata, adesso: Date): MessaggioPush[] {
  const premio = n.tipo === 'premio_pronto';
  const testo = premio ? testoPremio(n.timbri) : testoGiornata(n, adesso);
  const chiave = premio ? n.premioId : `fine-giornata-${n.giornata}`;
  return n.dispositivi.map((d) => ({
    to: d.token,
    title: testo.titolo,
    body: testo.corpo,
    data: premio ? { tipo: n.tipo } : { tipo: n.tipo, giornata: n.giornata },
    sound: 'default',
    channelId: premio ? CANALE_PROMEMORIA : CANALE_SALONE,
    collapseId: chiave,
    tag: chiave,
    priority: 'default',
    ttl: premio ? TTL_PREMIO_S : TTL_GIORNATA_S,
  }));
}

/** Secondi da adesso alle 21, ora del salone. Tra le 9 e le 21 l'ora legale non cambia. */
function secondiAlSilenzio(adesso: Date, fusoOrario: string): number {
  const parti = new Intl.DateTimeFormat('en-GB', {
    timeZone: fusoOrario,
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(adesso);
  const n = (tipo: string) => Number(parti.find((p) => p.type === tipo)?.value ?? 0);
  return 21 * 3600 - n('hour') * 3600 - n('minute') * 60 - n('second');
}

/**
 * Un avviso ai clienti: può aspettare il risparmio energetico. Vale fino alle 21: un telefono
 * riacceso di notte non deve suonare per una promozione, che resta nella campanella.
 */
function messaggiAvviso(n: NotificaAvviso, adesso: Date): MessaggioPush[] {
  const ttl = Math.min(
    Math.floor((n.scadeIl.getTime() - adesso.getTime()) / 1000),
    secondiAlSilenzio(adesso, n.fusoOrario),
  );
  return n.dispositivi.map((d) => ({
    to: d.token,
    title: n.titolo,
    body: n.testo,
    // Solo tipo e id: il resto l'app lo legge dalla campanella.
    data: { tipo: n.tipo, avviso_id: n.avvisoId },
    sound: 'default',
    channelId: CANALE_NOVITA,
    collapseId: n.avvisoId,
    tag: n.avvisoId,
    priority: 'normal',
    ttl: Math.max(TTL_MINIMO_S, ttl),
  }));
}

export function messaggiPush(n: Messaggio, adesso: Date): MessaggioPush[] {
  if (n.tipo === 'avviso') return messaggiAvviso(n, adesso);
  if (n.tipo === 'premio_pronto' || n.tipo === 'fine_giornata') return messaggiFedelta(n, adesso);
  return messaggiAppuntamento(n, adesso);
}

function messaggiAppuntamento(n: Notifica, adesso: Date): MessaggioPush[] {
  const testo = testoPush(
    {
      tipo: n.tipo,
      inizio: n.inizio,
      servizio: n.servizio,
      barbiere: n.barbiere,
      fusoOrario: n.fusoOrario,
      cliente: n.cliente ?? null,
      serie: n.serie ?? null,
    },
    adesso,
  );
  const promemoria = n.tipo === 'promemoria_giorno_prima' || n.tipo === 'promemoria_ora_prima';
  const staff =
    n.tipo === 'staff_nuova' || n.tipo === 'staff_spostata' || n.tipo === 'staff_disdetta';
  // Dopo l'inizio dell'appuntamento il messaggio non serve più: il servizio push non lo
  // consegna a un telefono rimasto spento fino ad allora. "Ci vediamo domani" scade a mezzanotte
  // del giorno prima: consegnato il giorno stesso direbbe il falso.
  const scade =
    n.tipo === 'promemoria_giorno_prima'
      ? Math.min(n.inizio.getTime(), inizioDelGiorno(n.inizio, n.fusoOrario).getTime())
      : n.inizio.getTime();
  const ttl = Math.max(TTL_MINIMO_S, Math.floor((scade - adesso.getTime()) / 1000));
  // Un'ora prima e gli annullamenti del salone non possono aspettare il risparmio energetico.
  const urgente =
    n.tipo === 'promemoria_ora_prima' ||
    n.tipo === 'annullata_dal_salone' ||
    n.tipo === 'annullata_per_chiusura';
  return n.dispositivi.map((d) => ({
    to: d.token,
    title: testo.titolo,
    body: testo.corpo,
    // Solo tipo e appuntamento: l'app li riconosce da un elenco chiuso (spec, "Notifiche").
    data: { tipo: n.tipo, appuntamento_id: n.appuntamentoId },
    sound: 'default',
    channelId: staff ? CANALE_SALONE : promemoria ? CANALE_PROMEMORIA : CANALE_APPUNTAMENTI,
    // Un messaggio nuovo sullo stesso appuntamento sostituisce il precedente: in viaggio
    // (collapseId) e, su Android, anche quello già mostrato (tag; su iPhone lo fa collapseId).
    collapseId: n.appuntamentoId,
    tag: n.appuntamentoId,
    priority: urgente ? 'high' : 'default',
    ttl,
  }));
}

/** Come è andato l'invio push di un messaggio: un ticket per telefono, o un errore della richiesta. */
export type EsitoPush =
  | { tipo: 'ticket'; ticket: Ticket[] }
  | { tipo: 'temporaneo'; errore: string }
  | { tipo: 'definitivo'; errore: string }
  /** Non provata: il servizio push non risponde, o il giro è già lungo. Non conta come tentativo. */
  | { tipo: 'rimandata'; errore: string };

export type EsitoEmail =
  | { tipo: 'non_richiesta' }
  | { tipo: 'inviata' }
  | { tipo: 'temporaneo'; errore: string }
  /** `nonProvata`: ci si è rinunciato (tetto pieno e domani è tardi), il server non l'ha mai vista. */
  | { tipo: 'definitivo'; errore: string; nonProvata?: true }
  /**
   * Non provata in questo giro (tempo finito, server email in difficoltà, chiusura) o oltre il
   * tetto del giorno: allora `dopo` è l'ora a cui riprovare (domani mattina).
   */
  | { tipo: 'rimandata'; errore: string; dopo?: Date };

export type Decisione = (
  | { azione: 'inviata'; ricevute: RicevutaDaSalvare[] }
  | {
      /** Avviso su due canali: uno è arrivato, l'altro si riprova da solo (segna_parziale). */
      azione: 'parziale';
      ricevute: RicevutaDaSalvare[];
      pushRiuscita: boolean;
      errore: string;
    }
  | { azione: 'fallita'; errore: string; riprova: boolean }
  | {
      /**
       * Email non provata e push riuscita (o senza telefoni): la riga torna in coda senza
       * consumare un tentativo (rimanda), altrimenti l'email si perderebbe senza mai partire.
       */
      azione: 'rimandata';
      ricevute: RicevutaDaSalvare[];
      pushRiuscita: boolean;
      /** Ora a cui riprovare (tetto del giorno); senza, fra un minuto. */
      dopo: Date | null;
    }
) & {
  tokenDaTogliere: string[];
  /** Credenziali push del progetto sbagliate o revocate: si sistema dalla configurazione. */
  configurazionePush: boolean;
};

const NON_REGISTRATO = 'DeviceNotRegistered';
const TROPPI_MESSAGGI = 'MessageRateExceeded';
/**
 * Credenziali FCM o APNs del progetto non valide (InvalidProviderToken arriva dentro
 * InvalidCredentials su iPhone). Non dipendono dal messaggio: si riprova, e il registro lo
 * segnala come errore perché qualcuno le sistemi prima che i tentativi finiscano.
 */
export const ERRORI_DI_CONFIGURAZIONE = new Set([
  'InvalidCredentials',
  'MismatchSenderId',
  'InvalidProviderToken',
]);

/**
 * Decide come chiudere un messaggio.
 * - Inviato se un canale è riuscito e l'altro non era richiesto, è riuscito anche lui o ha un
 *   errore definitivo.
 * - Parziale (solo gli avvisi su due canali) se un canale è riuscito e l'altro ha un errore
 *   temporaneo: si riprova solo quello.
 * - Altrimenti fallito; si riprova (1, 5, 15 minuti) se l'errore è temporaneo o se sono stati
 *   tolti token non più validi: al giro dopo il database sceglie di nuovo il canale (email se non
 *   restano telefoni) o scarta il messaggio se non c'è più modo di consegnarlo.
 */
export function decidi(n: Messaggio, push: EsitoPush, email: EsitoEmail): Decisione {
  const ricevute: RicevutaDaSalvare[] = [];
  const tokenDaTogliere: string[] = [];
  const errori: string[] = [];
  let temporaneo = false;
  let configurazionePush = false;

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
      if (t.codice !== null && ERRORI_DI_CONFIGURAZIONE.has(t.codice)) {
        temporaneo = true;
        configurazionePush = true;
      }
      errori.push(`push: ${t.codice ?? t.messaggio}`);
    });
  } else {
    if (push.tipo !== 'definitivo') temporaneo = true;
    if (/^HTTP 40[13]\b/.test(push.errore)) configurazionePush = true;
    errori.push(`push: ${push.errore}`);
  }
  // Errore temporaneo dalla parte push (quello da riprovare per un avviso su due canali).
  const pushDaRiprovare = n.dispositivi.length > 0 && ricevute.length === 0 && temporaneo;
  const comune = { tokenDaTogliere, configurazionePush };

  // Push non provata, e nessun altro canale che sia andato o fallito: si rimanda senza tentativo.
  // Tra un minuto anche se l'email aspetta domani: la notifica non ha tetto.
  const emailNonProvata =
    email.tipo === 'non_richiesta' ||
    email.tipo === 'rimandata' ||
    (email.tipo === 'definitivo' && email.nonProvata === true);
  if (push.tipo === 'rimandata' && emailNonProvata) {
    return { azione: 'rimandata', ricevute, pushRiuscita: false, dopo: null, ...comune };
  }

  // Email non provata: se la parte push è andata tutta bene (o non c'era), si rimanda senza
  // contare il tentativo. Con un errore push di mezzo si conta, come ogni altro errore.
  if (email.tipo === 'rimandata' && errori.length === 0) {
    return {
      azione: 'rimandata',
      ricevute,
      pushRiuscita: ricevute.length > 0,
      dopo: email.dopo ?? null,
      ...comune,
    };
  }

  let emailDaRiprovare = false;
  if (email.tipo === 'temporaneo' || email.tipo === 'definitivo' || email.tipo === 'rimandata') {
    if (email.tipo !== 'definitivo') {
      temporaneo = true;
      emailDaRiprovare = true;
    }
    errori.push(`email: ${email.errore}`);
  }
  const errore = [...new Set(errori)].join('; ') || 'invio non riuscito';

  if (ricevute.length > 0 && emailDaRiprovare && n.email !== null) {
    return { azione: 'parziale', ricevute, pushRiuscita: true, errore, ...comune };
  }
  if (email.tipo === 'inviata' && pushDaRiprovare && n.email !== null) {
    return { azione: 'parziale', ricevute, pushRiuscita: false, errore, ...comune };
  }
  if (ricevute.length > 0 || email.tipo === 'inviata') {
    return { azione: 'inviata', ricevute, ...comune };
  }
  if (n.dispositivi.length === 0 && email.tipo === 'non_richiesta') {
    return { azione: 'fallita', errore: 'nessun destinatario', riprova: false, ...comune };
  }
  return {
    azione: 'fallita',
    errore,
    riprova: temporaneo || tokenDaTogliere.length > 0,
    ...comune,
  };
}
