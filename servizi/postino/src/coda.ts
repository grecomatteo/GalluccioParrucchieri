// Le funzioni del ruolo postino nel database (migrazioni 0023 e 0025). Il ruolo non legge né
// scrive tabelle: può solo chiamare queste. Ogni chiamata è una transazione a sé (autocommit):
// presa del lotto in una, poi ogni messaggio chiuso nella sua, come chiede la guida del backend.

import type { Pool } from 'pg';
import {
  TIPI_FEDELTA,
  TIPI_NOTIFICA,
  type Salone,
  type Serie,
  type TipoNotifica,
} from './testi.ts';

export type Dispositivo = { dispositivoId: string; token: string };

/** Quello che ha ogni riga presa con prendi_lotto. */
type RigaPresa = {
  id: string;
  presa: string;
  fusoOrario: string;
  tentativi: number;
  dispositivi: Dispositivo[];
  /** Presente solo se va mandata anche (o solo) per email. */
  email: string | null;
  /** Contatti del salone, per le email (migrazione 0027). */
  salone: Salone;
};

/** Un messaggio su un appuntamento. */
export type Notifica = RigaPresa & {
  tipo: TipoNotifica;
  appuntamentoId: string;
  inizio: Date;
  fine: Date;
  servizio: string;
  barbiere: string;
  /** Nome breve del cliente, solo negli avvisi ai barbieri (migrazione 0034). */
  cliente?: string | null;
  /** Cadenza e fine, solo nei messaggi degli appuntamenti fissi (migrazione 0036). */
  serie?: Serie | null;
};

/** La carta fedeltà è piena: al cliente, solo sul telefono (migrazione 0065). */
export type NotificaPremio = RigaPresa & {
  tipo: 'premio_pronto';
  premioId: string;
  /** Quanti timbri aveva la carta quando si è riempita. */
  timbri: number;
};

/** La giornata da confermare: al proprietario, telefono ed email (migrazione 0065). */
export type NotificaGiornata = RigaPresa & {
  tipo: 'fine_giornata';
  /** AAAA-MM-GG, giorno del salone. */
  giornata: string;
  daConfermare: number;
};

/** Un avviso del salone al cliente che ha detto sì a offerte e sorprese (migrazione 0086). */
export type NotificaAvviso = RigaPresa & {
  tipo: 'avviso';
  avvisoId: string;
  /** Già con il nome del cliente. */
  titolo: string;
  testo: string;
  azione: 'prenota' | 'vetrina' | null;
  /** Dopo quest'ora non serve più. */
  scadeIl: Date;
  /** Per il collegamento "Non riceverne più": senza, l'email non parte. */
  gettone: string | null;
};

/** Una riga presa con prendi_lotto. */
export type Messaggio = Notifica | NotificaPremio | NotificaGiornata | NotificaAvviso;

export type RicevutaDaSalvare = { dispositivo_id: string; ticket: string };
export type StatoNotifica = 'in_attesa' | 'in_invio' | 'inviata' | 'fallita' | 'annullata';

export type PrenotazioneEmail =
  | { esito: 'invia' }
  | { esito: 'domani'; riprovaIl: Date }
  | { esito: 'rinuncia' }
  | { esito: 'presa_non_valida' };

/** Una riga presa il cui tipo il postino non conosce (enum del database più nuovo del codice). */
export type RigaSconosciuta = { id: string; presa: string; tipoSconosciuto: string };

export type Coda = {
  prendiLotto(quanti: number): Promise<(Messaggio | RigaSconosciuta)[]>;
  /** false se la presa non vale più (scaduta, o promemoria tolto perché l'appuntamento è cambiato). */
  segnaInviata(id: string, presa: string, ricevute: RicevutaDaSalvare[]): Promise<boolean>;
  /** Il nuovo stato, o null se la presa non vale più. */
  segnaFallita(
    id: string,
    presa: string,
    errore: string,
    riprova: boolean,
  ): Promise<StatoNotifica | null>;
  /**
   * Un canale riuscito e l'altro da riprovare (avvisi su telefono ed email): il nuovo stato, o
   * null se la presa non vale più.
   */
  segnaParziale(
    id: string,
    presa: string,
    ricevute: RicevutaDaSalvare[],
    pushRiuscita: boolean,
    errore: string,
  ): Promise<StatoNotifica | null>;
  /**
   * Email non provata: in attesa senza contare un tentativo, fra un minuto o all'ora data (domani
   * mattina, per il tetto del giorno); null se la presa non vale più.
   */
  rimanda(
    id: string,
    presa: string,
    ricevute: RicevutaDaSalvare[],
    pushRiuscita: boolean,
    dopo?: Date | null,
  ): Promise<StatoNotifica | null>;
  /**
   * Conta l'email nel tetto del giorno subito prima di spedirla (migrazione 0042). 'domani' porta
   * l'ora a cui riprovare; 'rinuncia' vuol dire che il messaggio aspetta da tre giorni, che domani
   * alle 8 l'appuntamento sarà già iniziato o che l'avviso scadrà prima di quell'ora (0086, 0092).
   */
  prenotaEmail(id: string, presa: string): Promise<PrenotazioneEmail>;
  ricevuteDaControllare(quante: number): Promise<string[]>;
  chiudiRicevuta(ticket: string, togliDispositivo: boolean): Promise<void>;
  togliToken(token: string): Promise<boolean>;
};

type RigaLotto = {
  id: string;
  presa: string;
  tipo: string;
  // Vuoti nei messaggi senza appuntamento, come quelli da premio_id in poi negli altri.
  appuntamento_id: string | null;
  inizio: Date | null;
  fine: Date | null;
  servizio: string | null;
  barbiere: string | null;
  fuso_orario: string;
  tentativi: number;
  dispositivi: unknown;
  email: string | null;
  salone_indirizzo: string | null;
  salone_citta: string | null;
  salone_telefono: string | null;
  cliente: string | null;
  serie: unknown;
  premio_id: string | null;
  premio_timbri: number | null;
  giornata_testo: string | null;
  da_confermare: number | null;
  avviso_ricevuto_id: string | null;
  titolo: string | null;
  testo: string | null;
  azione: string | null;
  scade_il: Date | null;
  gettone: string | null;
};

function serie(valore: unknown): Serie | null {
  if (typeof valore !== 'object' || valore === null) return null;
  const { ogni_settimane, fino_al } = valore as Record<string, unknown>;
  if (
    typeof ogni_settimane !== 'number' ||
    !Number.isInteger(ogni_settimane) ||
    ogni_settimane < 1 ||
    ogni_settimane > 4 ||
    typeof fino_al !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(fino_al)
  ) {
    return null;
  }
  return { ogniSettimane: ogni_settimane, finoAl: fino_al };
}

function dispositivi(valore: unknown): Dispositivo[] {
  if (!Array.isArray(valore)) return [];
  const lista: Dispositivo[] = [];
  for (const d of valore) {
    if (
      typeof d === 'object' &&
      d !== null &&
      typeof d.dispositivo_id === 'string' &&
      typeof d.token === 'string'
    ) {
      lista.push({ dispositivoId: d.dispositivo_id, token: d.token });
    }
  }
  return lista;
}

/** Dalla riga del database al messaggio; un tipo sconosciuto torna a parte. */
function messaggio(r: RigaLotto): Messaggio | RigaSconosciuta {
  const riga: RigaPresa = {
    id: String(r.id),
    presa: r.presa,
    fusoOrario: r.fuso_orario,
    tentativi: Number(r.tentativi),
    dispositivi: dispositivi(r.dispositivi),
    email: r.email,
    salone: {
      indirizzo: r.salone_indirizzo,
      citta: r.salone_citta,
      telefono: r.salone_telefono,
    },
  };
  const fedelta = TIPI_FEDELTA.find((t) => t === r.tipo);
  // I "!" qui sotto li garantisce il vincolo oggetto_del_messaggio della coda.
  if (fedelta === 'premio_pronto') {
    return { ...riga, tipo: fedelta, premioId: r.premio_id!, timbri: Number(r.premio_timbri) };
  }
  if (fedelta === 'fine_giornata') {
    return {
      ...riga,
      tipo: fedelta,
      giornata: r.giornata_testo!,
      daConfermare: Number(r.da_confermare),
    };
  }
  if (r.tipo === 'avviso') {
    return {
      ...riga,
      tipo: 'avviso',
      avvisoId: r.avviso_ricevuto_id!,
      titolo: r.titolo!,
      testo: r.testo!,
      azione: r.azione === 'prenota' || r.azione === 'vetrina' ? r.azione : null,
      scadeIl: r.scade_il!,
      gettone: r.gettone,
    };
  }
  const tipo = TIPI_NOTIFICA.find((t) => t === r.tipo);
  if (!tipo) return { id: riga.id, presa: riga.presa, tipoSconosciuto: r.tipo };
  return {
    ...riga,
    tipo,
    appuntamentoId: r.appuntamento_id!,
    inizio: r.inizio!,
    fine: r.fine!,
    servizio: r.servizio!,
    barbiere: r.barbiere!,
    cliente: r.cliente,
    serie: serie(r.serie),
  };
}

/**
 * Mette in coda "Chi è venuto oggi?" per i proprietari, se la giornata è finita e resta qualcosa
 * da confermare (migrazione 0065). Si può chiamare quante volte si vuole: al massimo un messaggio
 * per persona e giorno. Restituisce quanti ne ha creati.
 */
export async function accodaPromemoriaConferma(pool: Pick<Pool, 'query'>): Promise<number> {
  const { rows } = await pool.query<{ quanti: number }>(
    'select private.accoda_promemoria_conferma() as quanti',
  );
  return Number(rows[0]?.quanti ?? 0);
}

/** Lotti del motore degli avvisi in un giro: 10.000 clienti. Il resto al giro dopo. */
const LOTTI_AVVISI = 20;

/**
 * Fa lavorare il motore degli avvisi finché ha clienti da guardare (migrazioni 0084 e 0086); ogni
 * lotto è una transazione. Restituisce quanti clienti ha guardato.
 */
export async function accodaAvvisi(
  pool: Pick<Pool, 'query'>,
  fermato: () => boolean = () => false,
): Promise<number> {
  let totale = 0;
  for (let lotto = 0; lotto < LOTTI_AVVISI && !fermato(); lotto += 1) {
    const { rows } = await pool.query<{ quanti: number }>(
      'select private.accoda_avvisi() as quanti',
    );
    const quanti = Number(rows[0]?.quanti ?? 0);
    if (quanti === 0) break;
    totale += quanti;
  }
  return totale;
}

export function creaCoda(pool: Pick<Pool, 'query'>): Coda {
  return {
    async prendiLotto(quanti) {
      const { rows } = await pool.query<RigaLotto>(
        // Il giorno come testo: il driver ne farebbe una data nel fuso del server.
        'select *, giornata::text as giornata_testo from private.prendi_lotto($1::integer)',
        [quanti],
      );
      // Un tipo sconosciuto non deve bloccare il lotto: la riga torna a parte e il postino la chiude.
      return rows.map(messaggio);
    },

    async segnaInviata(id, presa, ricevute) {
      const { rows } = await pool.query<{ ok: boolean }>(
        'select private.segna_inviata($1::bigint, $2::uuid, $3::jsonb) as ok',
        [id, presa, JSON.stringify(ricevute)],
      );
      return rows[0]?.ok === true;
    },

    async segnaFallita(id, presa, errore, riprova) {
      const { rows } = await pool.query<{ stato: StatoNotifica | null }>(
        'select private.segna_fallita($1::bigint, $2::uuid, $3::text, $4::boolean)::text as stato',
        [id, presa, errore, riprova],
      );
      return rows[0]?.stato ?? null;
    },

    async segnaParziale(id, presa, ricevute, pushRiuscita, errore) {
      const { rows } = await pool.query<{ stato: StatoNotifica | null }>(
        'select private.segna_parziale($1::bigint, $2::uuid, $3::jsonb, $4::boolean, $5::boolean, $6::text)::text as stato',
        [id, presa, JSON.stringify(ricevute), pushRiuscita, !pushRiuscita, errore],
      );
      return rows[0]?.stato ?? null;
    },

    async rimanda(id, presa, ricevute, pushRiuscita, dopo = null) {
      const { rows } = await pool.query<{ stato: StatoNotifica | null }>(
        'select private.rimanda($1::bigint, $2::uuid, $3::jsonb, $4::boolean, $5::timestamptz)::text as stato',
        [id, presa, JSON.stringify(ricevute), pushRiuscita, dopo],
      );
      return rows[0]?.stato ?? null;
    },

    async prenotaEmail(id, presa) {
      const { rows } = await pool.query<{ esito: string; riprova_il: Date | null }>(
        'select esito, riprova_il from private.prenota_email($1::bigint, $2::uuid)',
        [id, presa],
      );
      const r = rows[0];
      if (r?.esito === 'invia' || r?.esito === 'rinuncia') return { esito: r.esito };
      if (r?.esito === 'domani' && r.riprova_il instanceof Date)
        return { esito: 'domani', riprovaIl: r.riprova_il };
      return { esito: 'presa_non_valida' };
    },

    async ricevuteDaControllare(quante) {
      const { rows } = await pool.query<{ ticket: string }>(
        'select ticket from private.ricevute_da_controllare($1::integer)',
        [quante],
      );
      return rows.map((r) => r.ticket);
    },

    async chiudiRicevuta(ticket, togliDispositivo) {
      await pool.query('select private.chiudi_ricevuta($1::text, $2::boolean)', [
        ticket,
        togliDispositivo,
      ]);
    },

    async togliToken(token) {
      const { rows } = await pool.query<{ tolto: boolean }>(
        'select private.togli_token($1::text) as tolto',
        [token],
      );
      return rows[0]?.tolto === true;
    },
  };
}
