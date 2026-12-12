// Cosa si può prenotare: servizi attivi, quali barbieri li fanno e le regole del salone che l'app
// mostra (giorni prenotabili, limite per spostare o disdire). Tutto arriva dal database e si cambia
// dal gestionale: qui non c'è nessun valore del salone.
import type { ClientSupabase } from '@/lib/supabase';

export type Servizio = {
  id: string;
  nome: string;
  descrizione: string;
  durataMinuti: number;
  prezzoCentesimi: number;
};

export type RegolePrenotazione = {
  fuso: string;
  /**
   * Quanti giorni avanti si prenota: fino ad adesso più N giorni, alla stessa ora (il giorno
   * `oggi + N` è prenotabile in parte), contati nel calendario del salone.
   */
  giorniPrenotabili: number;
  /** Fino a quante ore prima si sposta o si disdice dall'app; null se non c'è limite. */
  oreLimiteModifica: number | null;
};

export async function leggiServizi(client: ClientSupabase): Promise<Servizio[]> {
  // Il filtro su `attivo` serve anche se la RLS nasconde già gli spenti: il proprietario li vede.
  const { data, error } = await client
    .from('servizi')
    .select('id, nome, descrizione, durata_minuti, prezzo_centesimi')
    .eq('attivo', true)
    .order('ordine')
    .order('nome');
  if (error) throw error;
  return (data ?? [])
    .filter((s) => s.nome.trim().length > 0)
    .map((s) => ({
      id: s.id,
      nome: s.nome.trim(),
      descrizione: s.descrizione.trim(),
      durataMinuti: s.durata_minuti,
      prezzoCentesimi: s.prezzo_centesimi,
    }));
}

/**
 * Coppie barbiere-servizio dei soli barbieri attivi: la tabella è piccola, si legge una volta per
 * tutti i servizi. La RLS di `barbieri_servizi` fa leggere anche le righe dei barbieri disattivati:
 * il join con `barbieri` (che ai clienti mostra solo gli attivi) e il filtro le tolgono, così un
 * servizio fatto solo da un disattivato non si prenota e un disattivato vale "Chiunque".
 */
export async function leggiBarbieriServizi(
  client: ClientSupabase,
): Promise<Map<string, Set<string>>> {
  const { data, error } = await client
    .from('barbieri_servizi')
    .select('barbiere_id, servizio_id, barbieri!inner(attivo)')
    .eq('barbieri.attivo', true);
  if (error) throw error;
  const perServizio = new Map<string, Set<string>>();
  for (const riga of data ?? []) {
    const barbieri = perServizio.get(riga.servizio_id) ?? new Set<string>();
    barbieri.add(riga.barbiere_id);
    perServizio.set(riga.servizio_id, barbieri);
  }
  return perServizio;
}

export async function leggiRegole(client: ClientSupabase): Promise<RegolePrenotazione> {
  const { data, error } = await client
    .from('impostazioni_salone')
    .select('fuso_orario, giorni_prenotabili, ore_limite_modifica')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Impostazioni del salone mancanti');
  return {
    fuso: data.fuso_orario,
    giorniPrenotabili: data.giorni_prenotabili,
    oreLimiteModifica: data.ore_limite_modifica,
  };
}

/** "22,00 €" per riepilogo e conferma (l'elenco usa `prezzoBreve`, "22€"). */
export function prezzoEsteso(centesimi: number): string {
  // Il segno a parte: con -50 centesimi gli euro sono 0 e il meno andrebbe perso.
  const segno = centesimi < 0 ? '-' : '';
  const assoluti = Math.abs(centesimi);
  const euro = Math.trunc(assoluti / 100);
  const cent = String(assoluti % 100).padStart(2, '0');
  const migliaia = String(euro).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${segno}${migliaia},${cent} €`;
}
