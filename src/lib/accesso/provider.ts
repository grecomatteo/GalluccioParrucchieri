// Quali modi di accesso mostrare oltre all'email: Google e Apple compaiono solo se il server li ha
// accesi. Lo dice l'endpoint pubblico delle impostazioni di Auth (`/auth/v1/settings`), letto con
// un tempo massimo e mai durante l'avvio: senza risposta il benvenuto mostra solo l'email.
// Accendere o spegnere un provider sul server cambia il benvenuto senza aggiornare l'app.
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { useSessione } from '../sessione';

export type ProviderAccesi = { apple: boolean; google: boolean };

export const nessunProvider: ProviderAccesi = { apple: false, google: false };

/** Oltre questo tempo la lettura si abbandona e si mostra solo l'email. */
export const tempoMassimoProvider = 4000;

/** Le impostazioni cambiano di rado: si rileggono dopo 10 minuti, non a ogni benvenuto. */
const durataProvider = 10 * 60 * 1000;

export const chiaveProvider = ['accesso', 'provider'] as const;

type OpzioniLettura = {
  url?: string;
  chiave?: string;
  tempoMassimo?: number;
  richiesta?: typeof fetch;
};

/**
 * Legge dal server quali provider sono accesi. Lancia un errore se il backend non è configurato,
 * se la risposta non arriva entro il tempo massimo o non è quella attesa: chi la usa ripiega
 * sull'email.
 */
export async function leggiProvider({
  url = process.env.EXPO_PUBLIC_SUPABASE_URL,
  chiave = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  tempoMassimo = tempoMassimoProvider,
  richiesta = fetch,
}: OpzioniLettura = {}): Promise<ProviderAccesi> {
  if (!url || !chiave) throw new Error('Backend non configurato');

  const interruttore = new AbortController();
  const timer = setTimeout(() => interruttore.abort(), tempoMassimo);
  try {
    const risposta = await richiesta(`${url.replace(/\/+$/, '')}/auth/v1/settings`, {
      headers: { apikey: chiave },
      signal: interruttore.signal,
    });
    if (!risposta.ok) throw new Error(`Impostazioni di Auth: HTTP ${risposta.status}`);
    return providerDalleImpostazioni(await risposta.json());
  } finally {
    clearTimeout(timer);
  }
}

/** Solo `true` accende un provider: un valore mancante o di un altro tipo lo lascia spento. */
export function providerDalleImpostazioni(impostazioni: unknown): ProviderAccesi {
  if (typeof impostazioni !== 'object' || impostazioni === null) {
    throw new Error('Impostazioni di Auth non leggibili');
  }
  const esterni = (impostazioni as { external?: unknown }).external;
  if (typeof esterni !== 'object' || esterni === null) return nessunProvider;
  const { apple, google } = esterni as Record<string, unknown>;
  return { apple: apple === true, google: google === true };
}

/**
 * I provider da mostrare su questa piattaforma. Su iPhone e iPad, se c'è Google deve esserci anche
 * Apple (App Store, linea guida 4.8): con il solo Google acceso, l'app non lo mostra.
 */
export function providerDaMostrare(
  accesi: ProviderAccesi,
  piattaforma: typeof Platform.OS = Platform.OS,
): ProviderAccesi {
  if (piattaforma === 'ios' && accesi.google && !accesi.apple) {
    if (__DEV__) {
      console.warn(
        'Accesso: sul server Google è acceso e Apple no. Su iPhone Google resta nascosto (linea guida 4.8 di App Store).',
      );
    }
    return { apple: false, google: false };
  }
  return accesi;
}

const opzioniProvider = {
  queryKey: chiaveProvider,
  queryFn: () => leggiProvider(),
  staleTime: durataProvider,
  // Un solo nuovo tentativo: il benvenuto non resta a lungo sugli skeleton.
  retry: 1,
} as const;

/**
 * I provider da mostrare nel benvenuto. `inLettura` mentre la prima lettura è in corso (il
 * benvenuto mostra gli skeleton dei pulsanti); dopo un errore, nessun provider: solo l'email.
 */
export function useProvider(): { provider: ProviderAccesi; inLettura: boolean } {
  const { data, isPending } = useQuery(opzioniProvider);
  if (isPending) return { provider: nessunProvider, inLettura: true };
  return { provider: providerDaMostrare(data ?? nessunProvider), inLettura: false };
}

/** Lettura anticipata, senza attese e senza errori: il benvenuto la trova già pronta. */
export function precaricaProvider(client: QueryClient): void {
  void client.prefetchQuery(opzioniProvider);
}

/**
 * Chi apre l'app senza account può toccare una scheda protetta e arrivare al benvenuto: i provider
 * si leggono subito dopo l'avvio, in sottofondo, così il benvenuto non mostra gli skeleton.
 */
export function usePrecaricaProvider(): void {
  const client = useQueryClient();
  const { sessione, caricamento, configurato } = useSessione();
  const senzaAccount = configurato && !caricamento && !sessione;
  useEffect(() => {
    if (senzaAccount) precaricaProvider(client);
  }, [client, senzaAccount]);
}
