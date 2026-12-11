// Le funzioni del ruolo postino nel database (migrazioni 0023 e 0025). Il ruolo non legge né
// scrive tabelle: può solo chiamare queste. Ogni chiamata è una transazione a sé (autocommit):
// presa del lotto in una, poi ogni messaggio chiuso nella sua, come chiede la guida del backend.

import type { Pool } from 'pg';
import { TIPI_NOTIFICA, type TipoNotifica } from './testi.ts';

export type Dispositivo = { dispositivoId: string; token: string };

/** Una riga presa con prendi_lotto. */
export type Notifica = {
  id: string;
  presa: string;
  tipo: TipoNotifica;
  appuntamentoId: string;
  inizio: Date;
  fine: Date;
  servizio: string;
  barbiere: string;
  fusoOrario: string;
  tentativi: number;
  dispositivi: Dispositivo[];
  /** Presente solo se va mandata anche (o solo) per email. */
  email: string | null;
};

export type RicevutaDaSalvare = { dispositivo_id: string; ticket: string };
export type StatoNotifica = 'in_attesa' | 'in_invio' | 'inviata' | 'fallita' | 'annullata';

export type Coda = {
  prendiLotto(quanti: number): Promise<Notifica[]>;
  /** false se la presa non vale più (scaduta, o promemoria tolto perché l'appuntamento è cambiato). */
  segnaInviata(id: string, presa: string, ricevute: RicevutaDaSalvare[]): Promise<boolean>;
  /** Il nuovo stato, o null se la presa non vale più. */
  segnaFallita(
    id: string,
    presa: string,
    errore: string,
    riprova: boolean,
  ): Promise<StatoNotifica | null>;
  ricevuteDaControllare(quante: number): Promise<string[]>;
  chiudiRicevuta(ticket: string, togliDispositivo: boolean): Promise<void>;
  togliToken(token: string): Promise<boolean>;
};

type RigaLotto = {
  id: string;
  presa: string;
  tipo: string;
  appuntamento_id: string;
  inizio: Date;
  fine: Date;
  servizio: string;
  barbiere: string;
  fuso_orario: string;
  tentativi: number;
  dispositivi: unknown;
  email: string | null;
};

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

function tipo(valore: string): TipoNotifica {
  const trovato = TIPI_NOTIFICA.find((t) => t === valore);
  if (!trovato) throw new Error(`Tipo di notifica sconosciuto: ${valore}`);
  return trovato;
}

export function creaCoda(pool: Pick<Pool, 'query'>): Coda {
  return {
    async prendiLotto(quanti) {
      const { rows } = await pool.query<RigaLotto>(
        'select * from private.prendi_lotto($1::integer)',
        [quanti],
      );
      return rows.map((r) => ({
        id: String(r.id),
        presa: r.presa,
        tipo: tipo(r.tipo),
        appuntamentoId: r.appuntamento_id,
        inizio: r.inizio,
        fine: r.fine,
        servizio: r.servizio,
        barbiere: r.barbiere,
        fusoOrario: r.fuso_orario,
        tentativi: Number(r.tentativi),
        dispositivi: dispositivi(r.dispositivi),
        email: r.email,
      }));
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
