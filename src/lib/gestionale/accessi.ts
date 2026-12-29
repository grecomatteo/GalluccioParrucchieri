// Chi può entrare nel gestionale (T3-13, migrazione 0037): l'elenco dello staff e le funzioni che
// danno, cambiano e tolgono un accesso. Tutto solo dal database: `staff()`, `aggiungi_staff`,
// `togli_staff`, che controllano il proprietario, prendono il lock "staff" e scrivono il registro.
// L'email si cerca esatta: il server non suggerisce indirizzi. Guida: docs/guida/gestionale.md,
// "Chi può entrare".
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { riprovaSeServe } from '@/lib/appuntamenti';
import { chiaviRuolo } from '@/lib/ruolo';
import { nomeMese, partiNelFuso } from '@/lib/salone/fuso';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { chiaviGestionale } from './chiavi';
import { erroreDelSalone, rifiutoLocale, type ErroreSalone } from './errori';
import { segnaEsitoLettura, soloLettura } from './operazioni';

export type PersonaStaff = {
  utenteId: string;
  /** "Luigi Galluccio"; l'email se il profilo non ha il nome. */
  nome: string;
  email: string;
  proprietario: boolean;
  /** La scheda di barbiere collegata (anche per il proprietario che è anche barbiere). */
  barbiereId: string | null;
  barbiere: string | null;
  /** Da quando entra con il codice di accesso (istante ISO); vuoto se non lo ha attivato. */
  codiceDal: string | null;
};

export type SchedaBarbiere = { id: string; nome: string; attivo: boolean };

export type DatiAccessi = {
  persone: PersonaStaff[];
  /** Le schede dei barbieri attivi, da collegare a un account. */
  schede: SchedaBarbiere[];
};

/** "Proprietario e barbiere" per Luigi, che ha anche la sua colonna in agenda. */
export function nomeAccesso(p: { proprietario: boolean; barbiereId: string | null }): string {
  if (p.proprietario && p.barbiereId) return 'Proprietario e barbiere';
  return p.proprietario ? 'Proprietario' : 'Barbiere';
}

/**
 * "Proprietario e barbiere" e sotto l'email, con la scheda solo se non si capisce dal nome: "Luigi G." è
 * la scheda di Luigi Galluccio, "Emanuele I." di "Emanuele" va scritta.
 */
export function descrizionePersona(p: PersonaStaff): string {
  const ruolo = nomeAccesso(p);
  const radice = p.barbiere?.replace(/\.+$/, '').trim() ?? '';
  const ovvia =
    radice !== '' && p.nome.toLocaleLowerCase('it').startsWith(radice.toLocaleLowerCase('it'));
  const scheda = p.barbiere && !ovvia ? ` (scheda: ${p.barbiere})` : '';
  return `${ruolo}${scheda}\n${p.email}`;
}

/** "dal 3 gennaio 2027", "dall’8 gennaio 2027", "dal 1° gennaio 2027", nel calendario del salone. */
export function dalGiorno(istante: string, fuso: string): string {
  const { giorno, mese, anno } = partiNelFuso(new Date(istante), fuso);
  const preposizione = giorno === 8 || giorno === 11 ? 'dall’' : 'dal ';
  return `${preposizione}${giorno === 1 ? '1°' : giorno} ${nomeMese(mese)} ${anno}`;
}

/** Il codice di accesso di una persona. Senza il fuso (salone non ancora letto) manca la data. */
export function descrizioneCodice(p: PersonaStaff, fuso: string | undefined): string {
  if (!p.codiceDal) return 'Senza codice di accesso';
  return fuso ? `Codice di accesso ${dalGiorno(p.codiceDal, fuso)}` : 'Con il codice di accesso';
}

export async function leggiAccessi(client: ClientSupabase): Promise<DatiAccessi> {
  const [staff, barbieri] = await Promise.all([
    client.rpc('staff'),
    client
      .from('barbieri')
      .select('id, nome, attivo')
      .eq('attivo', true)
      .order('ordine')
      .order('nome'),
  ]);
  if (staff.error) throw staff.error;
  if (barbieri.error) throw barbieri.error;
  return {
    persone: (staff.data ?? []).map((r) => {
      const nome = [r.nome, r.cognome]
        .map((p) => p?.trim())
        .filter(Boolean)
        .join(' ');
      return {
        utenteId: r.utente_id,
        nome: nome || r.email,
        email: r.email,
        proprietario: r.proprietario,
        barbiereId: r.barbiere_id,
        barbiere: r.barbiere,
        codiceDal: r.secondo_fattore_dal ?? null,
      };
    }),
    schede: (barbieri.data ?? []).map((b) => ({ id: b.id, nome: b.nome.trim(), attivo: b.attivo })),
  };
}

export type NuovoAccesso = {
  email: string;
  proprietario: boolean;
  /** Obbligatoria per il barbiere; per il proprietario solo se è anche barbiere. */
  barbiereId: string | null;
};

export async function aggiungiStaff(client: ClientSupabase, a: NuovoAccesso): Promise<string> {
  const { data, error } = await client.rpc('aggiungi_staff', {
    email: a.email.trim(),
    proprietario: a.proprietario,
    barbiere: a.barbiereId ?? undefined,
  });
  if (error) throw error;
  return data;
}

export async function togliStaff(client: ClientSupabase, utenteId: string): Promise<void> {
  const { error } = await client.rpc('togli_staff', { utente: utenteId });
  if (error) throw error;
}

/**
 * Per un barbiere che ha perso il telefono: via i telefoni dei codici, tutti gli accessi aperti e la
 * password, tutto insieme. Rientra da "Password dimenticata".
 */
export async function azzeraCodice(client: ClientSupabase, utenteId: string): Promise<void> {
  const { error } = await client.rpc('azzera_secondo_fattore', { utente: utenteId });
  if (error) throw error;
}

/**
 * Gli errori di "Chi può entrare", con i testi per lo schermo. `campo` dice dove va l'errore:
 * sotto l'email, sotto la scheda del barbiere, o in un avviso.
 */
export function erroreAccessi(
  errore: unknown,
): ErroreSalone & { campo: 'email' | 'scheda' | null } {
  const e = (errore ?? {}) as { code?: unknown; hint?: unknown };
  const hint = e.code === 'P0001' && typeof e.hint === 'string' ? e.hint : null;
  const testo = (campo: 'email' | 'scheda' | null, titolo: string, spiegazione = '') => ({
    azione: 'generico' as const,
    titolo,
    testo: spiegazione,
    codice: hint ?? 'sconosciuto',
    campo,
  });
  switch (hint) {
    case 'account_non_trovato':
      return testo(
        'email',
        'Nessun account con questa email.',
        'Controlla che sia scritta uguale a quella con cui si è registrato nell’app.',
      );
    case 'email_non_confermata':
      return testo(
        'email',
        'Questo account non ha ancora confermato l’email.',
        'Chiedigli di inserire il codice che ha ricevuto, poi riprova.',
      );
    case 'scheda_collegata':
      return testo(
        'scheda',
        'Questa scheda è già collegata a un altro account.',
        'Prima togli l’accesso a chi la usa ora.',
      );
    case 'barbiere_non_valido':
      return testo('scheda', 'Questa scheda non c’è più o è disattivata.', 'Scegline un’altra.');
    case 'ultimo_proprietario':
      return testo(
        null,
        'È l’unico proprietario.',
        'Prima dai il ruolo di proprietario a un’altra persona, poi cambia o togli questo.',
      );
    case 'proprietario_dal_server':
      return testo(
        null,
        'Questa persona è un proprietario.',
        'Per un proprietario lo fa chi gestisce l’app: chiamalo.',
      );
    case 'non_trovato':
      return {
        ...testo(null, 'Questa persona non ha più un accesso.', 'Ricarichiamo l’elenco.'),
        azione: 'ricarica',
      };
    case 'parametri_non_validi':
      return testo('email', 'Scrivi l’email della persona.');
    default: {
      const generico = erroreDelSalone(errore);
      return {
        ...generico,
        testo:
          generico.azione === 'rete'
            ? 'Senza rete gli accessi si possono solo guardare. Riprova quando torna la connessione.'
            : generico.testo,
        campo: null,
      };
    }
  }
}

// --- Con TanStack Query ------------------------------------------------------------------

export function useAccessi() {
  const idUtente = useSessione().sessione?.user.id ?? null;
  const client = useQueryClient();
  return useQuery({
    queryKey: chiaviGestionale.accessi(idUtente ?? ''),
    queryFn: async () => {
      try {
        const dati = await leggiAccessi(supabase());
        segnaEsitoLettura(null);
        return dati;
      } catch (errore) {
        segnaEsitoLettura(errore);
        // `staff()` dice no a chi non è più proprietario: si rilegge il ruolo e la guardia porta
        // via dalla pagina, invece di lasciare "Riprova" su una lettura che non riuscirà mai.
        if ((errore as { code?: unknown } | null)?.code === '42501' && idUtente) {
          void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
        }
        throw errore;
      }
    },
    enabled: idUtente !== null,
    // Si rilegge a ogni apertura: un altro proprietario può aver cambiato qualcosa.
    staleTime: 0,
    retry: riprovaSeServe,
  });
}

function useModificaAccessi<P>(chiama: (c: ClientSupabase, p: P) => Promise<unknown>) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: async (p: P) => {
      if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
      await chiama(supabase(), p);
    },
    // Riuscita o no, l'elenco si rilegge (un rifiuto dice che era vecchio, una risposta persa
    // può nascondere una modifica arrivata). E il proprio ruolo: si può aver tolto o cambiato il
    // proprio accesso, o averlo perso nel frattempo.
    onSettled: () => {
      if (!idUtente) return;
      void client.invalidateQueries({ queryKey: chiaviGestionale.accessi(idUtente) });
      void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
    },
  });
}

export function useAggiungiStaff() {
  return useModificaAccessi(aggiungiStaff);
}

export function useTogliStaff() {
  return useModificaAccessi(togliStaff);
}

export function useAzzeraCodice() {
  return useModificaAccessi(azzeraCodice);
}
