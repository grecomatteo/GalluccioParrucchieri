// Il codice del premio letto in salone (schermata 32, migrazione 0055): dal QR della carta o scritto
// a mano. `salone_leggi_codice` dice di chi è e che sconto dà, `salone_usa_codice` lo applica.
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { chiaviRuolo } from '@/lib/ruolo';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { insisti } from './insisti';
import { segnaEsitoLettura, useOperazione } from './operazioni';

/** Lo stesso alfabeto del database: 32 caratteri, senza 0, O, 1 e I. */
const FORMA = /^[2-9A-HJ-NP-Z]{8}$/;
const PREFISSO = 'GALLUCCIO:';

/** Il codice dentro un QR; null se non è una carta del salone. Il prefisso è obbligatorio. */
export function codiceDalQr(contenuto: string): string | null {
  const t = contenuto.trim().toUpperCase();
  return t.startsWith(PREFISSO) ? codiceScritto(t.slice(PREFISSO.length)) : null;
}

/** Il codice scritto a mano: minuscole, spazi e trattini vanno bene. Null se non è completo. */
export function codiceScritto(testo: string): string | null {
  const c = testo.toUpperCase().replace(/[\s-]/g, '');
  return FORMA.test(c) ? c : null;
}

export type PremioLetto = { codice: string; cliente: string; sconto: number; testo: string };

export async function leggiCodicePremio(
  client: ClientSupabase,
  p: { codice: string },
): Promise<PremioLetto> {
  const { data, error } = await client.rpc('salone_leggi_codice', { codice: p.codice });
  if (error) throw error;
  const o = (data ?? {}) as Record<string, unknown>;
  const sconto = o.sconto_percento;
  if (typeof sconto !== 'number' || !(sconto > 0 && sconto <= 100) || typeof o.testo !== 'string') {
    throw new Error('salone_leggi_codice: risposta illeggibile');
  }
  const cliente = typeof o.cliente === 'string' && o.cliente.trim() ? o.cliente.trim() : 'Cliente';
  return { codice: p.codice, cliente, sconto, testo: o.testo };
}

/**
 * Applica il premio. Se la risposta si perde ripete da sola la stessa chiamata: chi l'ha appena
 * usato riceve lo stesso esito (`ripetuta`), non "già usato".
 */
export function usaCodicePremio(client: ClientSupabase, p: { codice: string }): Promise<void> {
  return insisti(async (segnale) => {
    const { error } = await client
      .rpc('salone_usa_codice', { codice: p.codice })
      .abortSignal(segnale);
    if (error) throw error;
  });
}

/**
 * È una lettura: parte anche con "senza rete" acceso, che qui nessun'altra lettura spegnerebbe, e
 * non rilegge le agende (la fotocamera riprova da sola ogni pochi secondi).
 */
export function useLeggiCodicePremio() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    networkMode: 'always',
    mutationFn: (p: { codice: string }) => leggiCodicePremio(supabase(), p),
    onSuccess: () => segnaEsitoLettura(null),
    onError: (errore) => {
      segnaEsitoLettura(errore);
      // Non è più dello staff: riletto il ruolo, la guardia porta al menu del cliente.
      if (idUtente && (errore as { code?: unknown }).code === '42501') {
        void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
      }
    },
  });
}
export function useUsaCodicePremio() {
  return useOperazione(usaCodicePremio, { id: () => null });
}
