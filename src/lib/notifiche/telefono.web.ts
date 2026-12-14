// Sul sito niente notifiche push (T2-03): i messaggi di servizio arrivano per email.
import type { ClientSupabase } from '@/lib/supabase';

export type StatoPermesso = 'concesso' | 'da_chiedere' | 'negato';
export type EsitoRegistrazione = 'registrato' | 'tolto' | 'senza_token' | 'errore' | 'superato';

export const canaliAndroid = [] as const;

export async function preparaCanali(): Promise<void> {}

export async function preparaCanaleSalone(_staff: boolean): Promise<void> {}

export async function statoPermesso(): Promise<StatoPermesso> {
  return 'negato';
}

export async function chiediPermesso(): Promise<StatoPermesso> {
  return 'negato';
}

export async function registraTelefono(_client: ClientSupabase): Promise<EsitoRegistrazione> {
  return 'senza_token';
}

export async function togliTelefono(_client: ClientSupabase): Promise<void> {}

export async function dimenticaTelefono(): Promise<void> {}
