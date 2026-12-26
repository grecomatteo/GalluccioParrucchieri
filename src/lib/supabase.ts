// Il client Supabase dell'app. Si crea al primo uso, non all'import: così l'app (e la build
// statica del sito) parte anche senza backend configurato.
// Indirizzo e chiave pubblicabile arrivano da EXPO_PUBLIC_SUPABASE_URL e
// EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (vedi .env.example). Mai la chiave segreta nell'app.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { archivioSessione } from './archivio-sessione';
import type { Database } from './database.types';
import { chiaveSessione, leggiSessioneSalvata, seguiRinnovo } from './rinnovo-sessione';
import { fetchConTempoMassimo } from './tempo-massimo';

export type ClientSupabase = SupabaseClient<Database>;

export class BackendNonConfigurato extends Error {
  constructor() {
    super(
      'Backend non configurato: mancano EXPO_PUBLIC_SUPABASE_URL o EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    );
    this.name = 'BackendNonConfigurato';
  }
}

let client: ClientSupabase | null = null;

export function backendConfigurato(): boolean {
  return Boolean(
    process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}

/** Chi era dentro su questo dispositivo, quando la sessione non si riesce a rinnovare. */
export async function sessioneSalvata() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  return url ? leggiSessioneSalvata(url) : null;
}

export function supabase(): ClientSupabase {
  if (client) return client;

  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const chiave = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !chiave) throw new BackendNonConfigurato();

  const rinnovo = seguiRinnovo(fetchConTempoMassimo());
  const nuovo = createClient<Database>(url, chiave, {
    // I nuovi tentativi li fa già TanStack Query (src/lib/dati/): con anche quelli di PostgREST,
    // senza rete la sezione mostrerebbe "Riprova" dopo quasi mezzo minuto invece di pochi secondi.
    db: { retry: false },
    auth: {
      storage: archivioSessione(),
      storageKey: chiaveSessione(url),
      autoRefreshToken: true,
      persistSession: true,
      // Sul web il ritorno da Google/Apple arriva nell'indirizzo della pagina; in app no.
      detectSessionInUrl: Platform.OS === 'web',
      flowType: 'pkce',
    },
    // Senza un tempo massimo una richiesta a un server che non risponde lascerebbe il pulsante
    // "Accedi" in caricamento per minuti (src/lib/tempo-massimo.ts).
    global: { fetch: rinnovo.fetch },
  });
  // Anche le letture passano da qui: supabase-js chiede il token a `getSession` prima di ognuna.
  nuovo.auth.getSession = rinnovo.senzaAttesaInfinita(nuovo.auth.getSession.bind(nuovo.auth));

  // In app il rinnovo del token gira solo quando l'app è in primo piano.
  if (Platform.OS !== 'web') {
    AppState.addEventListener('change', (stato) => {
      if (stato === 'active') void nuovo.auth.startAutoRefresh();
      else void nuovo.auth.stopAutoRefresh();
    });
  }

  client = nuovo;
  return nuovo;
}
