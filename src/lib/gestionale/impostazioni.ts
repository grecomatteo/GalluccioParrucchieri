// Contatti e regole delle prenotazioni del salone (`impostazioni_salone`, una riga sola) letti e
// cambiati dal gestionale. Lo `update` va per colonna (grant della 0003 e seguenti) e la policy lo
// concede solo al proprietario. Si scrivono solo le colonne cambiate, e solo se nessuno le ha
// cambiate dopo la lettura (`aggiornato_il` fa da versione): due proprietari che salvano insieme
// non si cancellano il lavoro a vicenda. Guida: docs/guida/gestionale.md, "Contatti e regole".
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { riprovaSeServe } from '@/lib/appuntamenti';
import type { Database } from '@/lib/database.types';
import { chiaviRuolo } from '@/lib/ruolo';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { salvaCarta, type CampoCarta, type ValoriCarta } from './carta';
import { chiaviGestionale } from './chiavi';
import { rifiutoLocale } from './errori';
import { segnaEsitoLettura, soloLettura } from './operazioni';
import type { ValoriContatti, ValoriRegole } from './valori-salone';

export type ImpostazioniSalone = {
  /** `aggiornato_il`: cambia a ogni salvataggio, la scrittura lo confronta. */
  versione: string;
  /** Solo lettura: il fuso non si cambia dall'app. */
  fuso: string;
  contatti: ValoriContatti;
  regole: ValoriRegole;
  carta: ValoriCarta;
};

const colonne =
  'aggiornato_il, fuso_orario, indirizzo, citta, telefono, whatsapp, instagram, latitudine, longitudine, passo_minuti, giorni_prenotabili, minuti_preavviso, ore_limite_modifica, max_modifiche_giornaliere, ora_promemoria_giorno_prima, minuti_promemoria_prima, patrono_nome, patrono_giorno, patrono_mese, carta_timbri, carta_sconto_percento, carta_premio_testo, giorni_conferma, ora_promemoria_conferma';

export async function leggiImpostazioni(client: ClientSupabase): Promise<ImpostazioniSalone> {
  const { data, error } = await client.from('impostazioni_salone').select(colonne).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Impostazioni del salone mancanti');
  return {
    versione: data.aggiornato_il,
    fuso: data.fuso_orario,
    contatti: {
      indirizzo: data.indirizzo,
      citta: data.citta,
      telefono: data.telefono,
      whatsapp: data.whatsapp,
      instagram: data.instagram,
      latitudine: data.latitudine,
      longitudine: data.longitudine,
      patronoNome: data.patrono_nome,
      patronoGiorno: data.patrono_giorno,
      patronoMese: data.patrono_mese,
    },
    regole: {
      passoMinuti: data.passo_minuti,
      giorniPrenotabili: data.giorni_prenotabili,
      minutiPreavviso: data.minuti_preavviso,
      oreLimiteModifica: data.ore_limite_modifica,
      maxModificheGiornaliere: data.max_modifiche_giornaliere,
      // Il database la dà con i secondi ("18:00:00").
      oraPromemoriaGiornoPrima: data.ora_promemoria_giorno_prima.slice(0, 5),
      minutiPromemoriaPrima: data.minuti_promemoria_prima,
    },
    carta: {
      timbri: data.carta_timbri,
      sconto: data.carta_sconto_percento,
      premio: data.carta_premio_testo,
      giorniConferma: data.giorni_conferma,
      oraPromemoria: data.ora_promemoria_conferma.slice(0, 5),
    },
  };
}

const colonnaDi = {
  indirizzo: 'indirizzo',
  citta: 'citta',
  telefono: 'telefono',
  whatsapp: 'whatsapp',
  instagram: 'instagram',
  latitudine: 'latitudine',
  longitudine: 'longitudine',
  patronoNome: 'patrono_nome',
  patronoGiorno: 'patrono_giorno',
  patronoMese: 'patrono_mese',
  passoMinuti: 'passo_minuti',
  giorniPrenotabili: 'giorni_prenotabili',
  minutiPreavviso: 'minuti_preavviso',
  oreLimiteModifica: 'ore_limite_modifica',
  maxModificheGiornaliere: 'max_modifiche_giornaliere',
  oraPromemoriaGiornoPrima: 'ora_promemoria_giorno_prima',
  minutiPromemoriaPrima: 'minuti_promemoria_prima',
} as const;

type Chiave = keyof typeof colonnaDi;
export type CambiImpostazioni = Partial<ValoriContatti & ValoriRegole>;
type Riga = Database['public']['Tables']['impostazioni_salone']['Update'];

/** Solo i valori diversi da quelli letti, con i nomi delle colonne. */
export function cambiDaScrivere(prima: CambiImpostazioni, dopo: CambiImpostazioni): Riga {
  const riga: Riga = {};
  for (const chiave of Object.keys(dopo) as Chiave[]) {
    const valore = dopo[chiave];
    if (valore === undefined || valore === prima[chiave]) continue;
    // Il tipo di ogni colonna è quello del suo campo (valori-salone.ts): un solo modo di scriverla.
    (riga as Record<string, unknown>)[colonnaDi[chiave]] = valore;
  }
  return riga;
}

/** Il salvataggio di un modulo per colonne; `null` se non è cambiato niente. */
export function salvataggioDi(
  versione: string,
  prima: CambiImpostazioni,
  dopo: CambiImpostazioni,
): { versione: string; riga: Riga } | null {
  const riga = cambiDaScrivere(prima, dopo);
  return Object.keys(riga).length > 0 ? { versione, riga } : null;
}

/**
 * Scrive le colonne cambiate se la riga è ancora quella letta (`versione`). Restituisce la
 * versione nuova (o quella di prima se non c'era niente da scrivere). Nessuna riga toccata vuol
 * dire due cose diverse, che si distinguono rileggendo: un altro ha salvato nel frattempo
 * (`impostazioni_cambiate`) o la policy ha detto no perché il ruolo non c'è più (42501).
 */
export async function salvaImpostazioni(
  client: ClientSupabase,
  versione: string,
  riga: Riga,
): Promise<string> {
  if (Object.keys(riga).length === 0) return versione;
  const { data, error } = await client
    .from('impostazioni_salone')
    .update(riga)
    .eq('aggiornato_il', versione)
    .select('aggiornato_il');
  if (error) throw error;
  const nuova = data?.[0]?.aggiornato_il;
  if (nuova) return nuova;
  const adesso = await client.from('impostazioni_salone').select('aggiornato_il').maybeSingle();
  if (adesso.error) throw adesso.error;
  if (adesso.data && adesso.data.aggiornato_il !== versione) {
    throw rifiutoLocale('impostazioni_cambiate', 'Impostazioni cambiate da un altro');
  }
  throw Object.assign(new Error('Solo il proprietario'), { code: '42501' });
}

const campiCarta: Record<string, CampoCarta> = {
  timbri_non_validi: 'timbri',
  sconto_non_valido: 'sconto',
  premio_non_valido: 'premio',
  giorni_non_validi: 'giorniConferma',
  ora_non_valida: 'oraPromemoria',
};

/** Il campo della carta rifiutato da `salva_carta_fedelta` (0066), dal suggerimento dell'errore. */
export function campoDellaCarta(errore: unknown): CampoCarta | null {
  const hint = (errore as { hint?: unknown } | null)?.hint;
  return typeof hint === 'string' && Object.hasOwn(campiCarta, hint)
    ? (campiCarta[hint] ?? null)
    : null;
}

/** Il campo del modulo di un controllo del database violato (23514), per l'errore sotto il campo. */
export function campoDelVincolo(errore: unknown): Chiave | 'posizione' | null {
  const e = (errore ?? {}) as { code?: unknown; message?: unknown; details?: unknown };
  if (e.code !== '23514') return null;
  const testo = [e.message, e.details].filter((t) => typeof t === 'string').join(' ');
  const vincoli: [RegExp, Chiave | 'posizione'][] = [
    [/indirizzo_valido/, 'indirizzo'],
    [/citta_valida/, 'citta'],
    [/telefono_valido/, 'telefono'],
    [/whatsapp_valido/, 'whatsapp'],
    [/instagram_valido/, 'instagram'],
    [/latitudine_valida|longitudine_valida|coordinate_insieme/, 'posizione'],
    [/patrono_nome_valido/, 'patronoNome'],
    [/patrono_data_valida|patrono_completo/, 'patronoGiorno'],
    [/preavviso_entro_giorni_prenotabili|minuti_preavviso/, 'minutiPreavviso'],
    [/passo_minuti/, 'passoMinuti'],
    [/giorni_prenotabili/, 'giorniPrenotabili'],
    [/ore_limite_modifica/, 'oreLimiteModifica'],
    [/max_modifiche_giornaliere/, 'maxModificheGiornaliere'],
    [/ora_promemoria/, 'oraPromemoriaGiornoPrima'],
    [/minuti_promemoria_prima/, 'minutiPromemoriaPrima'],
  ];
  return vincoli.find(([re]) => re.test(testo))?.[1] ?? null;
}

// --- Con TanStack Query ------------------------------------------------------------------

/** Si rilegge a ogni apertura: si modifica partendo da com'è adesso. */
export function useImpostazioniSalone() {
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviGestionale.impostazioni(idUtente ?? ''),
    queryFn: async () => {
      try {
        const dati = await leggiImpostazioni(supabase());
        segnaEsitoLettura(null);
        return dati;
      } catch (errore) {
        segnaEsitoLettura(errore);
        throw errore;
      }
    },
    enabled: idUtente !== null,
    staleTime: 0,
    retry: riprovaSeServe,
  });
}

/** Le letture del salone da rifare dopo un salvataggio: la Home, la prenotazione, il gestionale. */
function rileggiSalone(client: QueryClient, idUtente: string, errore: unknown, carta: boolean) {
  void client.invalidateQueries({ queryKey: chiaviGestionale.impostazioni(idUtente) });
  void client.invalidateQueries({ queryKey: ['salone'] });
  // Cambiando la carta nascono premi e si muovono i timbri di molti clienti; la fine giornata ne
  // dipende per chi prende il timbro e per i giorni rimasti.
  if (carta) {
    void client.invalidateQueries({ queryKey: chiaviGestionale.anteprimeCarta(idUtente) });
    void client.invalidateQueries({ queryKey: chiaviGestionale.agende(idUtente) });
    void client.invalidateQueries({ queryKey: chiaviGestionale.elenchiClienti(idUtente) });
    void client.invalidateQueries({ queryKey: chiaviGestionale.schede(idUtente) });
  }
  void client.invalidateQueries({ queryKey: ['prenotazione'] });
  if ((errore as { code?: unknown } | null)?.code === '42501') {
    void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
  }
}

/** Le colonne cambiate, o tutta la carta (che ha la sua funzione). */
export type SalvataggioImpostazioni = { versione: string } & (
  { riga: Riga; carta?: undefined } | { carta: ValoriCarta }
);

export function useSalvaImpostazioni() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    /** L'esito della carta; `null` per i salvataggi per colonne. */
    mutationFn: async (s: SalvataggioImpostazioni) => {
      // Senza rete nessuna scrittura in coda: si salva quando la connessione c'è.
      if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
      if (s.carta) return salvaCarta(supabase(), s.versione, s.carta);
      await salvaImpostazioni(supabase(), s.versione, s.riga);
      return null;
    },
    onSettled: (_r, errore, s) => {
      if (idUtente) rileggiSalone(client, idUtente, errore ?? null, s.carta !== undefined);
    },
  });
}
