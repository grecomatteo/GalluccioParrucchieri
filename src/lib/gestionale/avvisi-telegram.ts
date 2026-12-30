// Avvisi su Telegram del proprietario (T3-14, migrazione 0049): la sua chat riceve, con parole
// semplici, gli avvisi del salone su cui può fare qualcosa (notifiche ai clienti ferme, email del
// giorno quasi finite). Collegamento: un codice dal database, il link t.me/<bot>?start=<codice>
// aperto sul telefono, "Avvia" su Telegram; lo script della VPS legge il messaggio e collega la
// chat entro mezzo minuto, e questa pagina lo vede rileggendo lo stato (al più per la durata del
// codice, 15 minuti). Con la 0052 lo stato porta anche le ultime cifre della chat, che il
// proprietario confronta con quelle del messaggio "Fatto" su Telegram. Guida:
// docs/guida/gestionale.md, "Avvisi su Telegram"; il lato server in docs/guida/produzione.md.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Linking, Platform } from 'react-native';

import { riprovaSeServe } from '@/lib/appuntamenti';
import { chiaviRuolo } from '@/lib/ruolo';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { chiaviGestionale } from './chiavi';
import { erroreDelSalone, rifiutoLocale, type ErroreSalone } from './errori';
import { segnaEsitoLettura, soloLettura } from './operazioni';

export type StatoAvvisiTelegram = {
  /** Nome utente del bot; `null` se gli avvisi non sono ancora attivi sul server. */
  bot: string | null;
  /** Quando la propria chat è stata collegata; `null` se non lo è. */
  collegatoIl: string | null;
  /** Ultime cifre (al più quattro) della chat collegata, per riconoscerla. */
  chatFinale: string | null;
};

/** Quanto vale un link aperto: 15 minuti sul server, qui 14 per sicurezza. */
export const validitaLinkTelegram = 14 * 60 * 1000;

const nomeBot = /^[A-Za-z][A-Za-z0-9_]{3,30}[Bb][Oo][Tt]$/;
const codiceValido = /^[0-9a-f]{32}$/;
const cifreFinali = /^[0-9]{1,4}$/;

/** Lo stato come arriva da `avvisi_telegram()`, con ogni campo controllato. */
export function statoDa(json: unknown): StatoAvvisiTelegram {
  const o = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  return {
    bot: typeof o.bot === 'string' && nomeBot.test(o.bot) ? o.bot : null,
    collegatoIl: typeof o.collegato_il === 'string' ? o.collegato_il : null,
    chatFinale:
      typeof o.chat_finale === 'string' && cifreFinali.test(o.chat_finale) ? o.chat_finale : null,
  };
}

/** Il link che apre la chat con il bot e manda "/start <codice>" al tocco di "Avvia". */
export function linkTelegram(bot: string, codice: string): string | null {
  return nomeBot.test(bot) && codiceValido.test(codice)
    ? `https://t.me/${bot}?start=${codice}`
    : null;
}

/** "15 dicembre", nel fuso del telefono. */
export function giornoCollegamento(istante: string): string {
  const data = new Date(istante);
  return Number.isNaN(data.getTime())
    ? ''
    : data.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
}

export async function leggiAvvisiTelegram(client: ClientSupabase): Promise<StatoAvvisiTelegram> {
  const { data, error } = await client.rpc('avvisi_telegram');
  if (error) throw error;
  return statoDa(data);
}

/** Chiede un codice nuovo (quello di prima non vale più) e restituisce il link da aprire. */
export async function chiediLinkTelegram(client: ClientSupabase): Promise<string> {
  const { data, error } = await client.rpc('collega_avvisi_telegram');
  if (error) throw error;
  const o = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const link =
    typeof o.bot === 'string' && typeof o.codice === 'string'
      ? linkTelegram(o.bot, o.codice)
      : null;
  if (!link) throw new Error('Risposta del collegamento non valida');
  return link;
}

export async function scollegaTelegram(client: ClientSupabase): Promise<void> {
  const { error } = await client.rpc('scollega_avvisi_telegram');
  if (error) throw error;
}

/** Gli errori della pagina, con i testi per lo schermo. */
export function erroreAvvisiTelegram(errore: unknown): ErroreSalone {
  const e = (errore ?? {}) as { code?: unknown; hint?: unknown };
  if (e.code === 'P0001' && e.hint === 'avvisi_non_attivi') {
    return {
      azione: 'ricarica',
      titolo: 'Gli avvisi su Telegram non sono ancora attivi sul server.',
      testo: 'Riprova più tardi.',
      codice: 'avvisi_non_attivi',
    };
  }
  const generico = erroreDelSalone(errore);
  return generico.azione === 'rete'
    ? {
        ...generico,
        testo: 'Senza rete non si può collegare Telegram. Riprova quando torna la connessione.',
      }
    : generico;
}

// --- Con TanStack Query ------------------------------------------------------------------

/**
 * Lo stato della propria chat. `inAttesa`: dopo aver aperto Telegram si rilegge ogni 3 secondi,
 * finché il collegamento arriva (lo script della VPS lo fa entro mezzo minuto). Chi chiama lo
 * spegne quando il link scade; qui si ferma da sé appena la chat risulta collegata.
 */
export function useAvvisiTelegram({ inAttesa }: { inAttesa: boolean }) {
  const idUtente = useSessione().sessione?.user.id ?? null;
  const client = useQueryClient();
  return useQuery({
    queryKey: chiaviGestionale.avvisiTelegram(idUtente ?? ''),
    queryFn: async () => {
      try {
        const dati = await leggiAvvisiTelegram(supabase());
        segnaEsitoLettura(null);
        return dati;
      } catch (errore) {
        segnaEsitoLettura(errore);
        // Non più proprietario: si rilegge il ruolo e la guardia porta via dalla pagina.
        if ((errore as { code?: unknown } | null)?.code === '42501' && idUtente) {
          void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
        }
        throw errore;
      }
    },
    enabled: idUtente !== null,
    staleTime: 0,
    refetchInterval: (query) => (inAttesa && !query.state.data?.collegatoIl ? 3000 : false),
    retry: riprovaSeServe,
  });
}

/**
 * Il link si apre da solo solo nell'app: sul sito il browser blocca una finestra aperta dopo
 * l'attesa della risposta (non è più "il tocco" della persona), e il link si apre con un secondo
 * tocco su "Apri Telegram".
 */
export function apreDaSolo(): boolean {
  return Platform.OS !== 'web';
}

/** Chiede il codice e, nell'app, apre Telegram. Restituisce il link, da riaprire senza un codice nuovo. */
export function useCollegaTelegram() {
  return useMutation({
    mutationFn: async () => {
      if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
      const link = await chiediLinkTelegram(supabase());
      if (apreDaSolo()) await Linking.openURL(link).catch(() => undefined);
      return link;
    },
  });
}

export function useScollegaTelegram() {
  const idUtente = useSessione().sessione?.user.id ?? '';
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
      await scollegaTelegram(supabase());
    },
    onSettled: () =>
      client.invalidateQueries({ queryKey: chiaviGestionale.avvisiTelegram(idUtente) }),
  });
}
