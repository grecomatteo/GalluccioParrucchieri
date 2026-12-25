// Le scelte delle notifiche nel profilo (schermata 18): i due promemoria del cliente (`profili`,
// colonne aperte all'`update` dalla migrazione 0022) e le loro ore, che decide il salone
// (`impostazioni_salone`, T2-07): le frasi le scrivono queste funzioni, mai ore fisse nel codice.
// Con loro la carta piena; per lo staff gli avvisi di "Il mio account" (T3-11, migrazione 0065).
import { useQuery } from '@tanstack/react-query';

import type { ClientSupabase } from '@/lib/supabase';
import { supabase } from '@/lib/supabase';

export type OrePromemoria = {
  /** "18:00", ora locale del salone del promemoria del giorno prima. */
  giornoPrima: string;
  /** Minuti prima dell'inizio del secondo promemoria. */
  minutiPrima: number;
};

/** I due promemoria e la carta piena (migrazione 0065). */
export type CampoPromemoria = 'promemoria_giorno_prima' | 'promemoria_ora_prima' | 'avviso_premio';
/**
 * Gli avvisi dello staff: cliente che prenota, cliente che sposta o disdice (migrazione 0034) e,
 * solo per il proprietario, la giornata da confermare (0065).
 */
export type CampoAvvisoStaff =
  'avvisi_staff_prenotazioni' | 'avvisi_staff_modifiche' | 'avvisi_staff_fine_giornata';
export type CampoPreferenza = CampoPromemoria | CampoAvvisoStaff;

export const chiaviPreferenze = { ore: ['notifiche', 'ore-promemoria'] as const };

/** "18:00:00" di Postgres (`time`) in "18:00"; null se non si legge. */
export function oraBreve(valore: string): string | null {
  const parti = /^(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(valore.trim());
  if (!parti) return null;
  const [, ore, minuti] = parti;
  if (Number(ore) > 23 || Number(minuti) > 59) return null;
  return `${ore}:${minuti}`;
}

export async function leggiOrePromemoria(client: ClientSupabase): Promise<OrePromemoria> {
  const { data, error } = await client
    .from('impostazioni_salone')
    .select('ora_promemoria_giorno_prima, minuti_promemoria_prima')
    .maybeSingle();
  if (error) throw error;
  const giornoPrima = data ? oraBreve(data.ora_promemoria_giorno_prima) : null;
  const minutiPrima = data?.minuti_promemoria_prima;
  if (giornoPrima === null || typeof minutiPrima !== 'number' || !(minutiPrima > 0)) {
    throw new Error('ore dei promemoria illeggibili');
  }
  return { giornoPrima, minutiPrima };
}

export function useOrePromemoria() {
  return useQuery({
    queryKey: chiaviPreferenze.ore,
    queryFn: () => leggiOrePromemoria(supabase()),
  });
}

/** "Alle 18:00 del giorno prima". */
export function testoGiornoPrima(ore: OrePromemoria): string {
  return `Alle ${ore.giornoPrima} del giorno prima`;
}

/** "Un’ora prima", "Due ore prima", "30 minuti prima", "1 ora e 30 minuti prima". */
export function titoloPrimaDellInizio(minuti: number): string {
  const ore = Math.floor(minuti / 60);
  const resto = minuti % 60;
  const nomiOre = ['', 'Un’ora', 'Due ore', 'Tre ore', 'Quattro ore'];
  if (resto === 0) return `${nomiOre[ore] ?? `${ore} ore`} prima`;
  const testoMinuti = `${resto} ${resto === 1 ? 'minuto' : 'minuti'}`;
  if (ore === 0) return `${testoMinuti} prima`;
  return `${ore} ${ore === 1 ? 'ora' : 'ore'} e ${testoMinuti} prima`;
}
