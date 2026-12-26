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
/**
 * Lo stesso per le notifiche, contando solo le attese del servizio push: oltre non parte un'altra
 * richiesta (ognuna può durarne 15) e non si prendono altri lotti.
 */
const BUDGET_PUSH_MS = 15_000;
/**
 * Con il servizio push guasto, ogni quanto un avviso fa da prova se non ci sono messaggi di servizio
 * a farla. Gli altri aspettano in coda senza consumare tentativi: hanno già una scadenza loro.
 */
const PROVA_AVVISI_MS = 5 * 60_000;
/**
 * Un guasto più lungo di così è di livello "errore", e i controlli della VPS avvisano. Le righe
 * rimandate cambiano ora di continuo: guardando solo la coda, il ritardo non si vedrebbe.
 */
const GUASTO_LUNGO_MS = 10 * 60_000;
/** Due errori più lontani di così sono due guasti: tra i tentativi di un messaggio passano al più 15 minuti. */
const GUASTO_FINITO_MS = 20 * 60_000;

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
  /** Per i test: i millisecondi con cui si misura quanto dura un giro. */
  orologio?: () => number;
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
  const orologio = dip.orologio ?? (() => Date.now());
  /** Il servizio push non risponde: vale tra un giro e l'altro, finché una richiesta non passa. */
  let guastaDal: number | null = null;
  let ultimoErrorePush = 0;
  let provaAvvisiDa = 0;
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
        // Le notifiche rimandate insieme fanno una riga sola, a fine giro (push_rimandate).
        if (stato === null || esitoPush.tipo !== 'rimandata') {
          log('info', stato === null ? 'presa_non_valida' : 'email_rimandata', {
            id: n.id,
            tipo: n.tipo,
            telefoni: d.ricevute.length,
            ...(d.dopo ? { tetto: true } : {}),
          });
        }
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
    if (giro.provate > 0 && orologio() >= giro.scadenza)
      return { tipo: 'rimandata', errore: 'email rimandata: giro lungo' };
    const impossibile = dip.emailImpossibile?.(n) ?? null;
    if (impossibile !== null) return { tipo: 'definitivo', errore: impossibile, nonProvata: true };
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
      return {
        tipo: 'definitivo',
        errore: 'email non spedita: tetto del giorno pieno',
        nonProvata: true,
      };
    if (prenotazione.esito === 'presa_non_valida')
      return { tipo: 'rimandata', errore: 'email rimandata: presa non valida' };
    giro.provate += 1;
    const esito = await spedisciEmail(n, ora);
    if (esito.tipo === 'temporaneo') giro.rimandate = `email rimandata: ${esito.errore}`;
    return esito;
  }

  /** Le notifiche di un giro: un tempo massimo, e basta richieste dopo un errore del servizio. */
  type Push = {
    /** Millisecondi passati ad aspettare il servizio push. */
    durata: number;
    richieste: number;
    guasto: string | null;
    rimandate: number;
    fermato: () => boolean;
  };
  type Composto = { n: Messaggio; messaggi: MessaggioPush[] };

  /** Una richiesta al servizio push. Dice anche se il servizio risponde o è guasto. */
  async function richiestaPush(composti: Composto[], giro: Push): Promise<EsitoPush[]> {
    giro.richieste += 1;
    const inizio = orologio();
    let risposta: Awaited<ReturnType<ServizioPush['invia']>>;
    try {
      risposta = await push.invia(composti.flatMap((c) => c.messaggi));
    } catch (e) {
      risposta = { tipo: 'temporaneo', errore: pulisciErrore(e) };
    }
    const ora = orologio();
    giro.durata += ora - inizio;
    if (risposta.tipo === 'temporaneo') {
      if (guastaDal === null || ora - ultimoErrorePush > GUASTO_FINITO_MS) guastaDal = ora;
      ultimoErrorePush = ora;
      giro.guasto = risposta.errore;
      provaAvvisiDa = ora + PROVA_AVVISI_MS;
    } else {
      guastaDal = null;
    }
    // Un rifiuto dell'intera richiesta (400) può dipendere da un solo messaggio: prima di perdere
    // anche quelli degli altri clienti, li si rimanda uno per volta.
    if (risposta.tipo === 'definitivo' && composti.length > 1) {
      log('avviso', 'gruppo_rifiutato', { messaggi: composti.length, errore: risposta.errore });
      const esiti: EsitoPush[] = [];
      for (const c of composti) esiti.push(...(await pushSePossibile([c], giro)));
      return esiti;
    }
    if (risposta.tipo !== 'ok') return composti.map(() => risposta);
    let posizione = 0;
    const { ticket } = risposta;
    return composti.map(({ messaggi }) => ({
      tipo: 'ticket',
      ticket: ticket.slice(posizione, (posizione += messaggi.length)),
    }));
  }

  /** Come sopra, se il giro ha ancora tempo e il servizio risponde: altrimenti si rimandano. */
  async function pushSePossibile(composti: Composto[], giro: Push): Promise<EsitoPush[]> {
    if (composti.length === 0) return [];
    const lungo = giro.richieste > 0 && (giro.fermato() || giro.durata >= BUDGET_PUSH_MS);
    const motivo = giro.guasto ?? (lungo ? 'giro lungo' : null);
    if (motivo === null) return richiestaPush(composti, giro);
    return rimandaPush(composti, giro, motivo);
  }

  function rimandaPush(composti: Composto[], giro: Push, motivo: string): EsitoPush[] {
    giro.rimandate += composti.length;
    return composti.map(() => ({ tipo: 'rimandata', errore: `rimandata: ${motivo}` }));
  }

  async function pushDelGruppo(composti: Composto[], giro: Push): Promise<EsitoPush[]> {
    const esiti = new Map<Composto, EsitoPush>(
      composti.map((c) => [c, { tipo: 'ticket', ticket: [] }]),
    );
    let daSpedire = composti.filter((c) => c.messaggi.length > 0);
    // Servizio guasto dal giro prima: prova un messaggio solo, così un guasto lungo non consuma i
    // tentativi di tutta la coda. Se passa, gli altri partono subito dietro.
    if (guastaDal !== null && giro.guasto === null && daSpedire.length > 0) {
      // Quello con meno tentativi alle spalle: sempre lo stesso, dopo quattro prove andrebbe perso.
      const prova = daSpedire
        .filter((c) => c.n.tipo !== 'avviso' || orologio() >= provaAvvisiDa)
        .reduce<Composto | null>(
          (min, c) => (min === null || c.n.tentativi < min.n.tentativi ? c : min),
          null,
        );
      if (prova) {
        const [esito] = await pushSePossibile([prova], giro);
        esiti.set(prova, esito!);
        daSpedire = daSpedire.filter((c) => c !== prova);
      } else {
        // Solo avvisi, e non è ancora ora di provare: aspettano loro. Una conferma nel lotto dopo prova.
        const inPausa = rimandaPush(daSpedire, giro, 'servizio push in pausa');
        for (const [i, c] of daSpedire.entries()) esiti.set(c, inPausa[i]!);
        daSpedire = [];
      }
    }
    const altri = await pushSePossibile(daSpedire, giro);
    for (const [i, c] of daSpedire.entries()) esiti.set(c, altri[i]!);
    return composti.map((c) => esiti.get(c)!);
  }

  async function spedisciGruppo(
    gruppo: Messaggio[],
    giroPush: Push,
    giro: (n: Messaggio) => Email,
  ) {
    const ora = adesso();
    // Un messaggio che non si riesce a comporre (dati strani) non ferma il gruppo: si chiude da
    // solo, senza nuovi tentativi, e gli altri partono.
    const composti: Composto[] = [];
    for (const n of gruppo) {
      try {
        composti.push({ n, messaggi: messaggiPush(n, ora) });
      } catch (e) {
        const errore = `testo non componibile: ${pulisciErrore(e)}`;
        log('errore', 'testo_non_componibile', { id: n.id, tipo: n.tipo, errore });
        await chiudi(n, { tipo: 'definitivo', errore }, { tipo: 'definitivo', errore });
      }
    }
    const validi = composti.map((c) => c.n);
    const esitiPush = await pushDelGruppo(composti, giroPush);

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
        scadenza: orologio() + budgetEmailMs,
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
      const notifiche: Push = {
        durata: 0,
        richieste: 0,
        guasto: null,
        rimandate: 0,
        fermato,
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
        for (const gruppo of aGruppi(note)) await spedisciGruppo(gruppo, notifiche, email);
        // Con il servizio push guasto si va avanti lo stesso: in coda ci sono anche email.
        const lungo = notifiche.guasto === null && notifiche.durata >= BUDGET_PUSH_MS;
        pieno = lotto.length === LOTTO && (lungo || presa === PRESE_PER_GIRO - 1);
        if (lotto.length < LOTTO || lungo) break;
      }
      if (notifiche.rimandate > 0 || notifiche.guasto !== null) {
        const daTanto = guastaDal !== null && orologio() - guastaDal >= GUASTO_LUNGO_MS;
        log(daTanto ? 'errore' : 'avviso', 'push_rimandate', {
          rimandate: notifiche.rimandate,
          errore:
            notifiche.guasto ?? (guastaDal === null ? 'giro lungo' : 'servizio push in pausa'),
        });
      }
      // Un avviso per giro, senza dati personali: dice che il tetto è pieno (allarmi della PR 9).
      if (servizio.oltreTetto > 0) log('avviso', 'tetto_email', { rimandate: servizio.oltreTetto });
      // Un evento suo, che non fa suonare l'allarme: il tetto degli avvisi è basso apposta (T5-04).
      if (avvisi.oltreTetto > 0)
        log('info', 'tetto_email_avvisi', { rimandate: avvisi.oltreTetto });
      // Coda lunga: il giro dopo parte subito, senza aspettare il timer. Con il servizio push
      // guasto no: si riproverebbe di continuo.
      return { presi: totale, ancora: pieno && !fermato() && guastaDal === null };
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
