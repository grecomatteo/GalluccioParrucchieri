// Il lavoro del postino: un giro prende i messaggi pronti, li spedisce e chiude ogni riga;
// ogni tanto controlla le ricevute del servizio push. Non sa niente di timer e collegamenti:
// quelli stanno in ciclo.ts e main.ts.

import type { Coda, Messaggio, RigaSconosciuta } from './coda.ts';
import {
  decidi,
  ERRORI_DI_CONFIGURAZIONE,
  messaggiPush,
  type EsitoEmail,
  type EsitoPush,
} from './esiti.ts';
import {
  MASSIMO_PER_INVIO,
  MASSIMO_PER_RICEVUTE,
  type MessaggioPush,
  type ServizioPush,
} from './expo.ts';
import { pulisciErrore, type Log } from './log.ts';

/** Righe per presa. Un salone ne ha poche: 100 bastano e tengono corta la finestra tra presa e invio. */
export const LOTTO = 100;
/** Prese di fila al massimo in un giro, se la coda è lunga (poi si continua al giro dopo). */
const PRESE_PER_GIRO = 20;
/**
 * Tempo massimo per le email di un giro: oltre, quelle rimaste si rimandano al giro dopo. Tiene il
 * giro sotto i 25 secondi della chiusura e i 90 del controllo di salute anche con Sweego lento.
 */
const BUDGET_EMAIL_MS = 20_000;

/** Quanti messaggi ha preso un giro, e se la coda ne ha ancora pronti (giro pieno). */
export type Giro = { presi: number; ancora: boolean };

export type Dipendenze = {
  coda: Coda;
  push: ServizioPush;
  log: Log;
  /** Spedizione email (PR 4b). Senza, un messaggio che va per email non può partire. */
  email?: (n: Messaggio, adesso: Date) => Promise<EsitoEmail>;
  /** Perché un'email non può partire, se è così: si guarda prima di contarla nel tetto. */
  emailImpossibile?: (n: Messaggio) => string | null;
  adesso?: () => Date;
  /** Per i test: tempo massimo delle email di un giro e attesa tra i nuovi tentativi sul database. */
  budgetEmailMs?: number;
  attesaRitentativi?: (ms: number) => Promise<void>;
};

/** Divide i messaggi in gruppi di al massimo 100 notifiche push, senza spezzare un messaggio. */
export function aGruppi(lotto: Messaggio[], massimo = MASSIMO_PER_INVIO): Messaggio[][] {
  const gruppi: Messaggio[][] = [];
  let gruppo: Messaggio[] = [];
  let conteggio = 0;
  for (const n of lotto) {
    const quanti = n.dispositivi.length;
    if (gruppo.length > 0 && conteggio + quanti > massimo) {
      gruppi.push(gruppo);
      gruppo = [];
      conteggio = 0;
    }
    gruppo.push(n);
    conteggio += quanti;
  }
  if (gruppo.length > 0) gruppi.push(gruppo);
  return gruppi;
}

export function creaPostino(dip: Dipendenze) {
  const { coda, push, log } = dip;
  const adesso = dip.adesso ?? (() => new Date());
  const budgetEmailMs = dip.budgetEmailMs ?? BUDGET_EMAIL_MS;
  const ritenta = dip.attesaRitentativi ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));

  async function spedisciEmail(n: Messaggio, ora: Date): Promise<EsitoEmail> {
    if (n.email === null) return { tipo: 'non_richiesta' };
    if (!dip.email) return { tipo: 'definitivo', errore: 'email non configurata' };
    try {
      return await dip.email(n, ora);
    } catch (e) {
      return { tipo: 'temporaneo', errore: pulisciErrore(e) };
    }
  }

  /**
   * Una chiamata al database per chiudere una riga, con due nuovi tentativi (dopo 1 e 3 secondi)
   * se il collegamento ha un singhiozzo: altrimenti la riga resta "in invio" e dopo 10 minuti il
   * messaggio riparte, già consegnato. Le chiamate sono sicure da ripetere (la presa le protegge).
   */
  async function conRitentativi<T>(chiamata: () => Promise<T>): Promise<T> {
    for (const attesa of [1000, 3000]) {
      try {
        return await chiamata();
      } catch {
        await ritenta(attesa);
      }
    }
    return chiamata();
  }

  /** Chiude una riga. Un errore qui non ferma le altre: la riga resta in invio e torna dopo 10 minuti. */
  async function chiudi(n: Messaggio, esitoPush: EsitoPush, esitoEmail: EsitoEmail) {
    const d = decidi(n, esitoPush, esitoEmail);
    if (d.configurazionePush) {
      // Credenziali push del progetto sbagliate: va sistemato subito, è l'evento su cui allarmarsi.
      log('errore', 'push_configurazione', { id: n.id, tipo: n.tipo });
    }
    try {
      // Prima i telefoni, poi la riga della coda: è l'ordine dei lock del database (0025).
      for (const token of d.tokenDaTogliere) await conRitentativi(() => coda.togliToken(token));
      if (d.tokenDaTogliere.length > 0) {
        log('info', 'telefoni_tolti', { id: n.id, quanti: d.tokenDaTogliere.length });
      }
      if (d.azione === 'inviata') {
        const ok = await conRitentativi(() => coda.segnaInviata(n.id, n.presa, d.ricevute));
        log(ok ? 'info' : 'avviso', ok ? 'inviata' : 'presa_non_valida', {
          id: n.id,
          tipo: n.tipo,
          telefoni: d.ricevute.length,
          email: esitoEmail.tipo === 'inviata',
        });
      } else if (d.azione === 'rimandata') {
        const stato = await conRitentativi(() =>
          coda.rimanda(n.id, n.presa, d.ricevute, d.pushRiuscita, d.dopo),
        );
        log('info', stato === null ? 'presa_non_valida' : 'email_rimandata', {
          id: n.id,
          tipo: n.tipo,
          telefoni: d.ricevute.length,
          ...(d.dopo ? { tetto: true } : {}),
        });
      } else if (d.azione === 'parziale') {
        const stato = await conRitentativi(() =>
          coda.segnaParziale(n.id, n.presa, d.ricevute, d.pushRiuscita, d.errore),
        );
        log('avviso', stato === null ? 'presa_non_valida' : 'inviata_in_parte', {
          id: n.id,
          tipo: n.tipo,
          stato,
          riuscita: d.pushRiuscita ? 'push' : 'email',
          errore: pulisciErrore(d.errore),
        });
      } else {
        const stato = await conRitentativi(() =>
          coda.segnaFallita(n.id, n.presa, d.errore, d.riprova),
        );
        log('avviso', stato === null ? 'presa_non_valida' : 'non_inviata', {
          id: n.id,
          tipo: n.tipo,
          stato,
          tentativi: n.tentativi + 1,
          errore: pulisciErrore(d.errore),
        });
      }
    } catch (e) {
      log('errore', 'chiusura_non_riuscita', { id: n.id, errore: pulisciErrore(e) });
    }
  }

  async function chiudiSconosciuta(r: RigaSconosciuta) {
    try {
      await coda.segnaFallita(r.id, r.presa, `tipo sconosciuto: ${r.tipoSconosciuto}`, false);
      log('errore', 'tipo_sconosciuto', { id: r.id, tipo: r.tipoSconosciuto.slice(0, 60) });
    } catch (e) {
      log('errore', 'chiusura_non_riuscita', { id: r.id, errore: pulisciErrore(e) });
    }
  }

  /** Le email di un giro: un tempo massimo, e niente più tentativi dopo un errore temporaneo. */
  type Email = {
    scadenza: number;
    rimandate: string | null;
    provate: number;
    /** Email rimandate a domani per il tetto del giorno: una riga di registro per giro. */
    oltreTetto: number;
    fermato: () => boolean;
  };

  async function emailDelGiro(n: Messaggio, ora: Date, giro: Email): Promise<EsitoEmail> {
    if (n.email === null) return { tipo: 'non_richiesta' };
    // Con il server lento o giù, le email rimaste del giro si rimandano senza provarle: ognuna
    // costerebbe fino a un minuto, e intanto le push degli altri aspetterebbero.
    // Le rimandate tornano in coda senza consumare un tentativo; almeno una email per giro si
    // prova comunque, così la coda avanza anche quando le push hanno preso tutto il tempo.
    if (giro.rimandate !== null) return { tipo: 'rimandata', errore: giro.rimandate };
    if (giro.fermato()) return { tipo: 'rimandata', errore: 'email rimandata: chiusura' };
    if (giro.provate > 0 && Date.now() >= giro.scadenza)
      return { tipo: 'rimandata', errore: 'email rimandata: giro lungo' };
    const impossibile = dip.emailImpossibile?.(n) ?? null;
    if (impossibile !== null) return { tipo: 'definitivo', errore: impossibile };
    // Il tetto del giorno (0042): l'email si conta subito prima di partire, sotto il lock del
    // database. Se il database non risponde, l'email aspetta il giro dopo senza tentativo.
    let prenotazione: Awaited<ReturnType<Coda['prenotaEmail']>>;
    try {
      prenotazione = await coda.prenotaEmail(n.id, n.presa);
    } catch (e) {
      return {
        tipo: 'rimandata',
        errore: `email rimandata: tetto non letto (${pulisciErrore(e)})`,
      };
    }
    if (prenotazione.esito === 'domani') {
      giro.oltreTetto += 1;
      return {
        tipo: 'rimandata',
        errore: 'email rimandata: tetto del giorno',
        dopo: prenotazione.riprovaIl,
      };
    }
    // Rinuncia: il messaggio aspetta da tre giorni, o domani alle 8 l'appuntamento sarà già
    // iniziato (un avviso in ritardo consumerebbe il tetto di domani).
    if (prenotazione.esito === 'rinuncia')
      return { tipo: 'definitivo', errore: 'email non spedita: tetto del giorno pieno' };
    if (prenotazione.esito === 'presa_non_valida')
      return { tipo: 'rimandata', errore: 'email rimandata: presa non valida' };
    giro.provate += 1;
    const esito = await spedisciEmail(n, ora);
    if (esito.tipo === 'temporaneo') giro.rimandate = `email rimandata: ${esito.errore}`;
    return esito;
  }

  async function spedisciGruppo(gruppo: Messaggio[], giro: (n: Messaggio) => Email) {
    const ora = adesso();
    // Un messaggio che non si riesce a comporre (dati strani) non ferma il gruppo: si chiude da
    // solo, senza nuovi tentativi, e gli altri partono.
    const validi: Messaggio[] = [];
    const perNotifica: MessaggioPush[][] = [];
    for (const n of gruppo) {
      try {
        perNotifica.push(messaggiPush(n, ora));
        validi.push(n);
      } catch (e) {
        const errore = `testo non componibile: ${pulisciErrore(e)}`;
        log('errore', 'testo_non_componibile', { id: n.id, tipo: n.tipo, errore });
        await chiudi(n, { tipo: 'definitivo', errore }, { tipo: 'definitivo', errore });
      }
    }
    const messaggi: MessaggioPush[] = perNotifica.flat();
    let risposta: Awaited<ReturnType<ServizioPush['invia']>> = { tipo: 'ok', ticket: [] };
    try {
      if (messaggi.length > 0) risposta = await push.invia(messaggi);
    } catch (e) {
      risposta = { tipo: 'temporaneo', errore: pulisciErrore(e) };
    }
    // Un rifiuto dell'intera richiesta (400) può dipendere da un solo messaggio: prima di perdere
    // anche quelli degli altri clienti, li si rimanda uno per volta.
    if (risposta.tipo === 'definitivo' && validi.length > 1) {
      log('avviso', 'gruppo_rifiutato', { messaggi: validi.length, errore: risposta.errore });
      for (const n of validi) await spedisciGruppo([n], giro);
      return;
    }

    const esitiPush: EsitoPush[] = [];
    let posizione = 0;
    for (const [i] of validi.entries()) {
      const quanti = perNotifica[i]?.length ?? 0;
      if (quanti === 0) esitiPush.push({ tipo: 'ticket', ticket: [] });
      else if (risposta.tipo === 'ok') {
        esitiPush.push({
          tipo: 'ticket',
          ticket: risposta.ticket.slice(posizione, posizione + quanti),
        });
      } else esitiPush.push(risposta);
      posizione += quanti;
    }

    // Prima si chiudono le righe senza email: le push sono già partite, e una riga lasciata in
    // invio mentre si aspettano le email altrui verrebbe rispedita dopo un'uscita forzata.
    for (const [i, n] of validi.entries()) {
      if (n.email === null) await chiudi(n, esitiPush[i]!, { tipo: 'non_richiesta' });
    }
    // Poi le email, una per volta: sono poche e Sweego ha limiti suoi.
    for (const [i, n] of validi.entries()) {
      if (n.email !== null) await chiudi(n, esitiPush[i]!, await emailDelGiro(n, ora, giro(n)));
    }
  }

  return {
    /** Spedisce quello che è pronto. Restituisce quanti messaggi ha preso. */
    async giro(fermato: () => boolean = () => false): Promise<Giro> {
      let totale = 0;
      let pieno = false;
      const nuovo = (): Email => ({
        scadenza: Date.now() + budgetEmailMs,
        rimandate: null,
        provate: 0,
        oltreTetto: 0,
        fermato,
      });
      // Conti separati (0086): un avviso lento o rifiutato non deve rimandare le conferme dei lotti
      // seguenti. Al contrario sì: con il server in difficoltà sulle conferme, gli avvisi aspettano.
      const servizio = nuovo();
      const avvisi = nuovo();
      const email = (n: Messaggio): Email => {
        if (n.tipo !== 'avviso') return servizio;
        avvisi.rimandate ??= servizio.rimandate;
        return avvisi;
      };
      // Con la chiusura in corso (SIGTERM) non si prendono altri lotti: si finisce solo quello preso.
      for (let presa = 0; presa < PRESE_PER_GIRO && !fermato(); presa += 1) {
        const lotto = await coda.prendiLotto(LOTTO);
        totale += lotto.length;
        const note: Messaggio[] = [];
        for (const r of lotto) {
          if ('tipoSconosciuto' in r) await chiudiSconosciuta(r);
          else note.push(r);
        }
        for (const gruppo of aGruppi(note)) await spedisciGruppo(gruppo, email);
        pieno = lotto.length === LOTTO && presa === PRESE_PER_GIRO - 1;
        if (lotto.length < LOTTO) break;
      }
      // Un avviso per giro, senza dati personali: dice che il tetto è pieno (allarmi della PR 9).
      if (servizio.oltreTetto > 0) log('avviso', 'tetto_email', { rimandate: servizio.oltreTetto });
      // Un evento suo, che non fa suonare l'allarme: il tetto degli avvisi è basso apposta (T5-04).
      if (avvisi.oltreTetto > 0)
        log('info', 'tetto_email_avvisi', { rimandate: avvisi.oltreTetto });
      // Coda lunga: il giro dopo parte subito, senza aspettare il timer.
      return { presi: totale, ancora: pieno && !fermato() };
    },

    /** Legge le ricevute dei ticket spediti da almeno 15 minuti e toglie i telefoni non più validi. */
    async controllaRicevute(): Promise<number> {
      const ticket = await coda.ricevuteDaControllare(MASSIMO_PER_RICEVUTE);
      if (ticket.length === 0) return 0;
      const esito = await push.ricevute(ticket);
      if (esito.tipo === 'errore') {
        log('avviso', 'ricevute_non_lette', { errore: esito.errore });
        return 0;
      }
      let chiuse = 0;
      for (const t of ticket) {
        const r = esito.ricevute.get(t);
        // Non ancora pronta: si riprova al controllo dopo, fino a 24 ore.
        if (!r) continue;
        const nonRegistrato = r.stato === 'errore' && r.codice === 'DeviceNotRegistered';
        if (r.stato === 'errore' && r.codice !== null && ERRORI_DI_CONFIGURAZIONE.has(r.codice)) {
          log('errore', 'push_configurazione', { codice: r.codice });
        } else if (r.stato === 'errore') {
          log('avviso', 'ricevuta_con_errore', { codice: r.codice, telefono_tolto: nonRegistrato });
        }
        try {
          await coda.chiudiRicevuta(t, nonRegistrato);
          chiuse += 1;
        } catch (e) {
          log('errore', 'ricevuta_non_chiusa', { errore: pulisciErrore(e) });
        }
      }
      return chiuse;
    },
  };
}

export type Postino = ReturnType<typeof creaPostino>;
