// Gli appuntamenti annullati di un giorno, da `annullati_salone(dal, giorni)` (migrazione 0039):
// servono solo al filtro "Annullati" dell'elenco dell'agenda, che li legge quando è scelto. Stessi
// campi minimi dell'agenda (nome breve, mai telefono o cognome intero) più il motivo come codice.
// Righe: un JSON solo, al più 1000 annullati per lettura (regola R6), quindi niente pagine.
import { leggiIstante } from '@/lib/salone/appuntamento';
import { formattaOra, partiNelFuso } from '@/lib/salone/fuso';
import type { Database } from '@/lib/database.types';
import type { ClientSupabase } from '@/lib/supabase';

import { dataValida, type TipoCliente } from './agenda';
import { rifiutoLocale } from './errori';

/** I motivi che l'elenco sa dire; uno nuovo arriva come `null`, "Annullato". */
export type MotivoAnnullato = Database['public']['Enums']['motivo_annullamento'];

export type AnnullatoAgenda = {
  id: string;
  barbiereId: string;
  /** Il nome del barbiere: anche uno disattivato, che l'agenda del giorno non elenca. */
  barbiere: string;
  servizio: string;
  inizio: Date;
  /** "9:30" nel fuso del salone. */
  ora: string;
  cliente: string | null;
  tipoCliente: TipoCliente;
  motivo: MotivoAnnullato | null;
};

export type Annullati = { dal: string; giorni: number; fuso: string; annullati: AnnullatoAgenda[] };

const motivi: readonly MotivoAnnullato[] = [
  'disdetta_cliente',
  'spostato',
  'salone',
  'chiusura',
  'serie',
  'account_eliminato',
];
const tipi: readonly TipoCliente[] = ['app', 'senza_app', 'anonimo'];

/** Come lo dice l'elenco: "Disdetto dal cliente", "Spostato"… */
export const testoMotivo: Record<MotivoAnnullato, string> = {
  disdetta_cliente: 'Disdetto dal cliente',
  spostato: 'Spostato',
  salone: 'Annullato dal salone',
  chiusura: 'Annullato per una chiusura',
  serie: 'Fisso tolto',
  account_eliminato: 'Account eliminato',
};

type Oggetto = Record<string, unknown>;
const oggetto = (v: unknown): Oggetto | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Oggetto) : null;
const testo = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

/**
 * Il JSON di `annullati_salone` nei tipi dell'app. Senza fuso o senza l'elenco è un guasto
 * ("Riprova"); una riga rovinata si scarta, ma se arrivano righe e nessuna si legge è un guasto
 * anche quello: mai "nessun annullato" per sbaglio.
 */
export function daJsonAnnullati(json: unknown): Annullati {
  const o = oggetto(json);
  const fuso = testo(o?.fuso_orario);
  if (!o || !fuso || !dataValida(o.dal) || !Array.isArray(o.annullati)) {
    throw new Error('annullati_salone: risposta illeggibile');
  }
  const annullati: AnnullatoAgenda[] = [];
  for (const v of o.annullati) {
    const r = oggetto(v);
    const id = testo(r?.id);
    const barbiereId = testo(r?.barbiere_id);
    const inizio = typeof r?.inizio === 'string' ? leggiIstante(r.inizio) : null;
    if (!r || !id || !barbiereId || !inizio) continue;
    const p = partiNelFuso(inizio, fuso);
    annullati.push({
      id,
      barbiereId,
      barbiere: testo(r.barbiere)?.trim() || 'Barbiere',
      servizio: testo(r.servizio)?.trim() || 'Servizio',
      inizio,
      ora: formattaOra(p.ore, p.minuti),
      cliente: testo(r.cliente)?.trim() || null,
      tipoCliente: tipi.find((t) => t === r.tipo_cliente) ?? 'anonimo',
      motivo: motivi.find((m) => m === r.motivo) ?? null,
    });
  }
  if (o.annullati.length > 0 && annullati.length === 0) {
    throw new Error('annullati_salone: nessuna riga leggibile');
  }
  annullati.sort((a, b) => a.inizio.getTime() - b.inizio.getTime());
  return {
    dal: o.dal,
    giorni: typeof o.giorni === 'number' ? o.giorni : 1,
    fuso,
    annullati,
  };
}

export async function leggiAnnullati(client: ClientSupabase, dal: string): Promise<Annullati> {
  if (!dataValida(dal)) throw rifiutoLocale('parametri_non_validi', 'Richiesta non valida');
  const { data, error } = await client.rpc('annullati_salone', { dal, giorni: 1 });
  if (error) throw error;
  return daJsonAnnullati(data);
}
