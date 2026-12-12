// Il lavoro del postino: un giro prende i messaggi pronti, li spedisce e chiude ogni riga;
// ogni tanto controlla le ricevute del servizio push. Non sa niente di timer e collegamenti:
// quelli stanno in ciclo.ts e main.ts.

import type { Coda, Notifica, RigaSconosciuta } from './coda.ts';
import { decidi, messaggiPush, type EsitoEmail, type EsitoPush } from './esiti.ts';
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

export type Dipendenze = {
  coda: Coda;
  push: ServizioPush;
  log: Log;
  /** Spedizione email (PR 4b). Senza, un messaggio che va per email non può partire. */
  email?: (n: Notifica, adesso: Date) => Promise<EsitoEmail>;
  adesso?: () => Date;
};

/** Divide i messaggi in gruppi di al massimo 100 notifiche push, senza spezzare un messaggio. */
export function aGruppi(lotto: Notifica[], massimo = MASSIMO_PER_INVIO): Notifica[][] {
  const gruppi: Notifica[][] = [];
  let gruppo: Notifica[] = [];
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

  async function spedisciEmail(n: Notifica, ora: Date): Promise<EsitoEmail> {
    if (n.email === null) return { tipo: 'non_richiesta' };
    if (!dip.email) return { tipo: 'definitivo', errore: 'email non ancora attiva' };
    try {
      return await dip.email(n, ora);
    } catch (e) {
      return { tipo: 'temporaneo', errore: pulisciErrore(e) };
    }
  }

  /** Chiude una riga. Un errore qui non ferma le altre: la riga resta in invio e torna dopo 10 minuti. */
  async function chiudi(n: Notifica, esitoPush: EsitoPush, esitoEmail: EsitoEmail) {
    const d = decidi(n, esitoPush, esitoEmail);
    try {
      // Prima i telefoni, poi la riga della coda: è l'ordine dei lock del database (0025).
      for (const token of d.tokenDaTogliere) await coda.togliToken(token);
      if (d.tokenDaTogliere.length > 0) {
        log('info', 'telefoni_tolti', { id: n.id, quanti: d.tokenDaTogliere.length });
      }
      if (d.azione === 'inviata') {
        const ok = await coda.segnaInviata(n.id, n.presa, d.ricevute);
        log(ok ? 'info' : 'avviso', ok ? 'inviata' : 'presa_non_valida', {
          id: n.id,
          tipo: n.tipo,
          telefoni: d.ricevute.length,
          email: esitoEmail.tipo === 'inviata',
        });
      } else {
        const stato = await coda.segnaFallita(n.id, n.presa, d.errore, d.riprova);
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

  async function spedisciGruppo(gruppo: Notifica[]) {
    const ora = adesso();
    const perNotifica = gruppo.map((n) => messaggiPush(n, ora));
    const messaggi: MessaggioPush[] = perNotifica.flat();
    let risposta: Awaited<ReturnType<ServizioPush['invia']>> = { tipo: 'ok', ticket: [] };
    try {
      if (messaggi.length > 0) risposta = await push.invia(messaggi);
    } catch (e) {
      risposta = { tipo: 'temporaneo', errore: pulisciErrore(e) };
    }
    // Un rifiuto dell'intera richiesta (400) può dipendere da un solo messaggio: prima di perdere
    // anche quelli degli altri clienti, li si rimanda uno per volta.
    if (risposta.tipo === 'definitivo' && gruppo.length > 1) {
      log('avviso', 'gruppo_rifiutato', { messaggi: gruppo.length, errore: risposta.errore });
      for (const n of gruppo) await spedisciGruppo([n]);
      return;
    }

    // Email in fila, una per volta: sono poche e Sweego ha limiti suoi.
    let posizione = 0;
    for (const [i, n] of gruppo.entries()) {
      const quanti = perNotifica[i]?.length ?? 0;
      let esitoPush: EsitoPush;
      if (quanti === 0) esitoPush = { tipo: 'ticket', ticket: [] };
      else if (risposta.tipo === 'ok') {
        esitoPush = {
          tipo: 'ticket',
          ticket: risposta.ticket.slice(posizione, posizione + quanti),
        };
      } else esitoPush = risposta;
      posizione += quanti;
      await chiudi(n, esitoPush, await spedisciEmail(n, ora));
    }
  }

  return {
    /** Spedisce quello che è pronto. Restituisce quanti messaggi ha preso. */
    async giro(fermato: () => boolean = () => false): Promise<number> {
      let totale = 0;
      // Con la chiusura in corso (SIGTERM) non si prendono altri lotti: si finisce solo quello preso.
      for (let presa = 0; presa < PRESE_PER_GIRO && !fermato(); presa += 1) {
        const lotto = await coda.prendiLotto(LOTTO);
        totale += lotto.length;
        const note: Notifica[] = [];
        for (const r of lotto) {
          if ('tipoSconosciuto' in r) await chiudiSconosciuta(r);
          else note.push(r);
        }
        for (const gruppo of aGruppi(note)) await spedisciGruppo(gruppo);
        if (lotto.length < LOTTO) break;
      }
      return totale;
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
        if (r.stato === 'errore') {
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
