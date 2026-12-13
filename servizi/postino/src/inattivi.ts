// Avvisi agli account inattivi da quasi 24 mesi (migrazione 0029, T2-13). La pulizia notturna del
// database crea gli avvisi; il postino spedisce l'email che dice al cliente da quando l'account si
// elimina e come tenerlo. Un avviso per volta: preso, spedito, chiuso, ognuno nella sua transazione.
// L'account si elimina solo se l'email è partita, se il server ha rifiutato l'indirizzo tre volte
// in giorni diversi o se l'indirizzo non è confermato. Ogni altro errore (server giù, credenziali,
// rete, un esito che qui non si conosce) è temporaneo: si riprova, fino a una volta al giorno, e
// dopo cinque tentativi il registro lo segna come errore, per l'allarme. Con le email spente il
// postino non prende gli avvisi e restano in attesa. L'indirizzo non finisce mai nei log né negli
// errori.

import type { Pool } from 'pg';
import { pulisciErrore, type Log } from './log.ts';
import type { Salone } from './testi.ts';

/** Avvisi spediti al massimo in un giro: sono pochi al giorno, e Sweego ha limiti suoi. */
export const AVVISI_PER_GIRO = 10;

/**
 * Tempo massimo di un giro di avvisi: girano in fila con le notifiche, e i promemoria non devono
 * aspettare. Gli avvisi rimasti passano al giro dopo.
 */
export const TEMPO_AVVISI_MS = 30_000;

/** Dai cinque tentativi in su un errore temporaneo è quasi sempre un guasto nostro: allarme. */
export const TENTATIVI_ALLARME = 5;

export type AvvisoInattivita = {
  utenteId: string;
  presa: string;
  /** Null se manca o non è confermata: l'avviso si chiude senza email. */
  email: string | null;
  nome: string;
  /** Da quando l'account si elimina: almeno 30 giorni da adesso, scritta nell'email. */
  cancellazioneDal: Date;
  tentativi: number;
  fusoOrario: string;
  salone: Salone;
};

/**
 * Come è andata la spedizione di un avviso. Solo 'rifiutato' (5xx sul destinatario) e
 * 'senza_email' possono portare a eliminare un account senza che l'email sia arrivata.
 */
export type EsitoSpedizioneAvviso =
  | { tipo: 'inviata' }
  | { tipo: 'rifiutato'; errore: string }
  | { tipo: 'temporaneo'; errore: string };

export type EsitoAvviso = 'inviato' | 'temporaneo' | 'rifiutato' | 'senza_email';

export type CodaAvvisi = {
  prendi(quanti: number): Promise<AvvisoInattivita[]>;
  /** Il nuovo stato, o null se la presa non vale più (cliente tornato, account eliminato). */
  segna(
    utenteId: string,
    presa: string,
    esito: EsitoAvviso,
    errore: string | null,
  ): Promise<string | null>;
};

type RigaAvviso = {
  utente_id: string;
  presa: string;
  email: string | null;
  nome: string;
  cancellazione_dal: Date;
  tentativi: number;
  fuso_orario: string;
  salone_indirizzo: string | null;
  salone_citta: string | null;
  salone_telefono: string | null;
};

export function creaCodaAvvisi(pool: Pick<Pool, 'query'>): CodaAvvisi {
  return {
    async prendi(quanti) {
      const { rows } = await pool.query<RigaAvviso>(
        'select * from private.prendi_avvisi_inattivita($1::integer)',
        [quanti],
      );
      return rows.map((r) => ({
        utenteId: r.utente_id,
        presa: r.presa,
        email: r.email,
        nome: r.nome,
        cancellazioneDal: r.cancellazione_dal,
        tentativi: Number(r.tentativi),
        fusoOrario: r.fuso_orario,
        salone: {
          indirizzo: r.salone_indirizzo,
          citta: r.salone_citta,
          telefono: r.salone_telefono,
        },
      }));
    },
    async segna(utenteId, presa, esito, errore) {
      const { rows } = await pool.query<{ stato: string | null }>(
        'select private.segna_avviso_inattivita($1::uuid, $2::uuid, $3::text, $4::text) as stato',
        [utenteId, presa, esito, errore],
      );
      return rows[0]?.stato ?? null;
    },
  };
}

export type DipendenzeAvvisi = {
  coda: CodaAvvisi;
  /** Compone e spedisce l'email (email.ts, creaSpedizioneAvvisi). */
  invia: (a: AvvisoInattivita, adesso: Date) => Promise<EsitoSpedizioneAvviso>;
  log: Log;
  adesso?: () => Date;
};

export function creaAvvisiInattivita(dip: DipendenzeAvvisi) {
  const { coda, invia, log } = dip;
  const adesso = dip.adesso ?? (() => new Date());

  async function esito(
    a: AvvisoInattivita,
  ): Promise<{ esito: EsitoAvviso; errore: string | null }> {
    if (a.email === null) return { esito: 'senza_email', errore: 'email assente o mai confermata' };
    let e: EsitoSpedizioneAvviso;
    try {
      e = await invia(a, adesso());
    } catch (errore) {
      e = { tipo: 'temporaneo', errore: pulisciErrore(errore) };
    }
    switch (e.tipo) {
      case 'inviata':
        return { esito: 'inviato', errore: null };
      case 'rifiutato':
        return { esito: 'rifiutato', errore: e.errore };
      case 'temporaneo':
        return { esito: 'temporaneo', errore: e.errore };
      default:
        // Un esito che qui non si conosce non deve mai portare a un'eliminazione: si riprova.
        return { esito: 'temporaneo', errore: 'esito della spedizione sconosciuto' };
    }
  }

  return {
    /**
     * Spedisce gli avvisi pronti, al massimo AVVISI_PER_GIRO e finché `fermato` dice di no (chi
     * chiama ci mette anche il tempo massimo, TEMPO_AVVISI_MS). Dopo il primo errore temporaneo
     * del server email si ferma: gli altri aspettano il giro dopo senza consumare tentativi.
     * Restituisce quanti ne ha chiusi come inviati.
     */
    async spedisci(fermato: () => boolean = () => false): Promise<number> {
      let inviati = 0;
      for (let i = 0; i < AVVISI_PER_GIRO && !fermato(); i += 1) {
        const [a] = await coda.prendi(1);
        if (!a) break;
        const r = await esito(a);
        let stato: string | null = null;
        try {
          stato = await coda.segna(a.utenteId, a.presa, r.esito, r.errore);
        } catch (e) {
          // La riga resta in invio: dopo 10 minuti torna prendibile, con un tentativo in più.
          log('errore', 'avviso_inattivita_non_chiuso', { errore: pulisciErrore(e) });
        }
        if (r.esito === 'inviato' && stato === 'inviato') inviati += 1;
        // Errore nel registro (quindi allarme): un guasto che dura (cinque tentativi) o un
        // indirizzo rifiutato per la terza volta, che porta all'eliminazione senza email. In
        // entrambi i casi qualcuno deve guardare entro i 30 giorni dell'avviso.
        const livello =
          r.esito === 'inviato'
            ? 'info'
            : (r.esito === 'temporaneo' && a.tentativi >= TENTATIVI_ALLARME) ||
                stato === 'rifiutato'
              ? 'errore'
              : 'avviso';
        log(livello, 'avviso_inattivita', {
          esito: r.esito,
          stato,
          tentativi: a.tentativi,
          errore: r.errore,
        });
        if (r.esito === 'temporaneo') break;
      }
      return inviati;
    },
  };
}

export type AvvisiInattivita = ReturnType<typeof creaAvvisiInattivita>;
