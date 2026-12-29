// Il lavoro del postino per la revoca di Apple (migrazione 0102): scambia i codici appena arrivati
// dall'app, tiene le chiavi cifrate, revoca quelle degli account eliminati. Codici, chiavi e
// identificativi non finiscono mai nei log.

import type { Pool } from 'pg';
import { cifra, decifra, type Apple, type Origine } from './apple.ts';
import { pulisciErrore, type Log } from './log.ts';

/** Per giro, così nessuno dei due passaggi tiene fermo l'altro. Il resto al giro dopo. */
export const CONSEGNE_PER_GIRO = 10;
export const REVOCHE_PER_GIRO = 10;

/** Tempo massimo di ognuno dei due passaggi: con Apple lento la chiusura non resta appesa. */
export const TEMPO_APPLE_MS = 15_000;

/** Dai cinque tentativi in su Apple non è solo lento: errore nel registro, quindi allarme. */
export const TENTATIVI_ALLARME = 5;

/**
 * Dopo quanti rifiuti una revoca si chiude senza un sì di Apple. Un rifiuto può voler dire che la
 * chiave non esiste più, ma anche che un id sul server è sbagliato (TN3107): dodici tentativi sono
 * circa venti ore, e dal quinto c'è l'allarme per correggerlo.
 */
export const TENTATIVI_CHIUSURA = 12;
const RIFIUTI = ['invalid_grant', 'invalid_request'];

export type Consegna = {
  utenteId: string;
  origine: Origine;
  presa: string;
  valore: string;
  soggetti: string[];
};

export type Revoca = {
  id: string;
  presa: string;
  origine: Origine;
  chiaveCifrata: string;
  tentativi: number;
};

export type CodaApple = {
  prendiConsegne(quante: number): Promise<Consegna[]>;
  /** Con la chiave cifrata la salva; senza, scarta la consegna o la rimanda di venti secondi. */
  chiudiConsegna(
    c: Consegna,
    chiaveCifrata: string | null,
    riprova?: boolean,
  ): Promise<string | null>;
  prendiRevoche(quante: number): Promise<Revoca[]>;
  segnaRevoca(r: Revoca, chiusa: boolean): Promise<void>;
};

type RigaConsegna = {
  utente_id: string;
  origine: Origine;
  presa: string;
  valore: string;
  soggetti: string[];
};
type RigaRevoca = {
  id: string;
  presa: string;
  origine: Origine;
  chiave_cifrata: string;
  tentativi: number;
};

export function creaCodaApple(pool: Pick<Pool, 'query'>): CodaApple {
  return {
    async prendiConsegne(quante) {
      const { rows } = await pool.query<RigaConsegna>(
        'select * from private.prendi_consegne_apple($1::integer)',
        [quante],
      );
      return rows.map(({ utente_id, ...r }) => ({ ...r, utenteId: utente_id }));
    },
    async chiudiConsegna(c, chiaveCifrata, riprova = false) {
      const { rows } = await pool.query<{ esito: string | null }>(
        'select private.chiudi_consegna_apple($1::uuid, $2::text, $3::uuid, $4::text, $5::boolean) as esito',
        [c.utenteId, c.origine, c.presa, chiaveCifrata, riprova],
      );
      return rows[0]?.esito ?? null;
    },
    async prendiRevoche(quante) {
      const { rows } = await pool.query<RigaRevoca>(
        'select * from private.prendi_revoche_apple($1::integer)',
        [quante],
      );
      return rows.map(({ chiave_cifrata, ...r }) => ({
        ...r,
        id: String(r.id),
        chiaveCifrata: chiave_cifrata,
      }));
    },
    async segnaRevoca(r, chiusa) {
      await pool.query('select private.segna_revoca_apple($1::bigint, $2::uuid, $3::boolean)', [
        r.id,
        r.presa,
        chiusa,
      ]);
    },
  };
}

export type DipendenzeRevoche = {
  coda: CodaApple;
  apple: Apple;
  chiaveCifratura: Buffer;
  log: Log;
};

export function creaRevocheApple({ coda, apple, chiaveCifratura, log }: DipendenzeRevoche) {
  /** Una consegna. Restituisce false se Apple non risponde: le altre aspettano il giro dopo. */
  async function scambiaUna(c: Consegna): Promise<boolean> {
    const chiudi = async (esito: string, chiave: string | null, errore?: string) => {
      const stato = await coda.chiudiConsegna(
        c,
        chiave && cifra(chiaveCifratura, c.origine, chiave),
      );
      log(chiave ? 'info' : 'avviso', 'apple_consegna', {
        origine: c.origine,
        esito,
        stato,
        errore,
      });
    };

    const r =
      c.origine === 'iphone'
        ? await apple.scambiaCodice(c.valore)
        : await apple.controllaChiave(c.valore);

    if (r.tipo === 'ok') {
      // La chiave di un'altra persona non si salva, e non si revoca: è sua.
      if (!c.soggetti.includes(r.soggetto)) await chiudi('di_un_altro', null);
      else await chiudi('valida', r.chiave);
      return true;
    }
    if (r.tipo === 'rifiutato') {
      await chiudi('rifiutata', null, r.errore);
      return true;
    }
    if (r.tipo === 'strano') {
      // Il codice è consumato: riprovare non serve. Se succede sempre, va cambiato il postino.
      await chiudi('strana', null, r.errore);
      log('errore', 'apple_risposta_strana', { origine: c.origine, errore: r.errore });
      return true;
    }
    if (r.configurazione)
      log('errore', 'apple_configurazione', { origine: c.origine, errore: r.errore });
    if (c.origine === 'browser') {
      // Senza risposta la chiave si tiene lo stesso: cifrata adesso, invece che in chiaro in attesa.
      // Se non valeva, la revoca non farà niente.
      await chiudi('non_controllata', c.valore, r.errore);
    } else {
      await coda.chiudiConsegna(c, null, true);
      log('avviso', 'apple_consegna', { origine: c.origine, esito: 'rimandata', errore: r.errore });
    }
    return false;
  }

  async function revocaUna(r: Revoca): Promise<boolean> {
    let chiave: string;
    try {
      chiave = decifra(chiaveCifratura, r.origine, r.chiaveCifrata);
    } catch {
      // Chiave di cifratura cambiata o persa: si riprova, perché si può rimettere quella giusta.
      await coda.segnaRevoca(r, false);
      log('errore', 'apple_chiave_illeggibile', { tentativi: r.tentativi });
      return true;
    }
    const esito = await apple.revoca(r.origine, chiave);
    // Per una chiave già revocata Apple risponde 200: un rifiuto non è mai una revoca riuscita.
    const chiusa =
      esito.tipo === 'ok' || (RIFIUTI.includes(esito.errore) && r.tentativi >= TENTATIVI_CHIUSURA);
    await coda.segnaRevoca(r, chiusa);
    if (esito.tipo === 'ok') {
      log('info', 'apple_revoca', { esito: 'fatta', tentativi: r.tentativi });
      return true;
    }
    const allarme = r.tentativi >= TENTATIVI_ALLARME;
    log(
      allarme || (esito.tipo === 'temporaneo' && esito.configurazione) ? 'errore' : 'avviso',
      'apple_revoca',
      {
        esito: chiusa ? 'abbandonata' : 'riprova',
        tentativi: r.tentativi,
        errore: esito.errore,
      },
    );
    // Un rifiuto riguarda questa chiave: le altre si provano lo stesso.
    return RIFIUTI.includes(esito.errore);
  }

  /**
   * Una riga per volta, finché ce n'è, c'è tempo e Apple risponde. Un errore del database ferma il
   * passaggio, non il giro: la riga presa torna libera da sola.
   */
  async function fila<T>(
    prendi: () => Promise<T[]>,
    fai: (riga: T) => Promise<boolean>,
    massimo: number,
    fermato: () => boolean,
  ): Promise<void> {
    const scadenza = Date.now() + TEMPO_APPLE_MS;
    try {
      for (let i = 0; i < massimo && !fermato() && Date.now() < scadenza; i += 1) {
        const [riga] = await prendi();
        if (!riga || !(await fai(riga))) return;
      }
    } catch (e) {
      log('errore', 'apple_non_riuscito', { errore: pulisciErrore(e) });
    }
  }

  return {
    /** Per primo: un codice di Apple dura cinque minuti. */
    scambia: (fermato: () => boolean = () => false) =>
      fila(() => coda.prendiConsegne(1), scambiaUna, CONSEGNE_PER_GIRO, fermato),
    /** Dopo: nessuno sta aspettando. */
    revoca: (fermato: () => boolean = () => false) =>
      fila(() => coda.prendiRevoche(1), revocaUna, REVOCHE_PER_GIRO, fermato),
  };
}
