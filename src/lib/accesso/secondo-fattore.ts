// Il codice dello staff (tappa 6, T6-12): sei cifre di un'app sul telefono, chieste a ogni nuovo
// accesso di chi lavora nel salone. Se è obbligatorio lo decide il database (migrazione 0103);
// Auth tiene i telefoni collegati ("fattori") e controlla i codici. Dopo il codice giusto la
// sessione passa da `aal1` (sola password) ad `aal2`. Guida: docs/guida/accesso.md.
import { isAuthApiError, type Factor, type Session } from '@supabase/supabase-js';

import { registraTelefono } from '@/lib/notifiche/telefono';
import { nomeSalone } from '@/lib/salone/sito';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { fallito, OK, type Esito } from './azioni';
import { chiudiSessioneRifiutata, segnaTroppiCodici } from './uscita';

/** Un telefono che dà i codici. */
export type TelefonoDeiCodici = {
  id: string;
  nome: string;
  /** Quando è stato collegato (istante ISO). */
  dal: string;
};

/** Non riuscito; con `uscito` la sessione non c'è più e si torna all'accesso (`accessoDopoLaFine`). */
export type EsitoCodice = Esito & { uscito?: true };

// I nomi li dà l'app: niente da scrivere, e niente dati personali in un servizio di accesso.
const nomi = ['Telefono principale', 'Secondo telefono', 'Terzo telefono'] as const;
export const massimoTelefoni = nomi.length;

function confermati(fattori: readonly Factor[] | undefined): TelefonoDeiCodici[] {
  return (fattori ?? [])
    .filter((f) => f.status === 'verified' && f.factor_type === 'totp')
    .map((f) => ({ id: f.id, nome: f.friendly_name || nomi[0], dal: f.created_at }))
    .sort((a, b) => a.dal.localeCompare(b.dal));
}

/** I telefoni collegati secondo la sessione salvata, senza chiedere al server. */
export function telefoniDi(sessione: Session | null): TelefonoDeiCodici[] {
  return confermati(sessione?.user.factors);
}

/** Il codice di questa sessione è già stato scritto? Se il gettone non si legge, no. */
export function codiceGiaScritto(sessione: Session): boolean {
  try {
    const corpo = sessione.access_token.split('.')[1] ?? '';
    const testo = corpo.replace(/-/g, '+').replace(/_/g, '/');
    // Il gettone è senza gli "=" finali; non tutti i motori JavaScript li perdonano.
    const dati = atob(testo.padEnd(Math.ceil(testo.length / 4) * 4, '='));
    return (JSON.parse(dati) as { aal?: unknown }).aal === 'aal2';
  } catch {
    return false;
  }
}

/**
 * Chi ha collegato un telefono scrive il codice a ogni nuovo accesso, anche dove non è
 * obbligatorio. I clienti non hanno telefoni collegati (li rifiuta il database).
 */
export function serveCodice(sessione: Session | null): boolean {
  return sessione !== null && telefoniDi(sessione).length > 0 && !codiceGiaScritto(sessione);
}

/**
 * I telefoni a cui chiedere il codice prima di una cosa che Auth non lascia fare con la sola
 * password (cambiarla). Vuoto se non serve: i clienti, e chi lo ha già scritto.
 */
export async function telefoniDaChiedere(
  sb: ClientSupabase = supabase(),
): Promise<TelefonoDeiCodici[]> {
  // Se la sessione non si legge (rete), l'errore lo dà e lo spiega l'azione che viene dopo.
  const letta = await sb.auth.getSession().catch(() => null);
  const sessione = letta?.data.session ?? null;
  return serveCodice(sessione) ? telefoniDi(sessione) : [];
}

/**
 * Rinnova la sessione quando il database non riconosce più il codice già scritto. Se il server la
 * rifiuta (telefono azzerato, tutti i dispositivi fuori) la toglie da qui: supabase-js la terrebbe
 * finché il gettone non scade.
 */
export async function rinnovaSessione(sb: ClientSupabase = supabase()): Promise<void> {
  const esito = await sb.auth.refreshSession().catch(() => null);
  const rifiutata = isAuthApiError(esito?.error) && [400, 401, 403].includes(esito.error.status);
  if (rifiutata) await chiudiSessioneRifiutata(sb);
}

/** I telefoni collegati, dal server. Rilancia l'errore, per TanStack Query. */
export async function leggiTelefoni(sb: ClientSupabase): Promise<TelefonoDeiCodici[]> {
  const { data, error } = await sb.auth.mfa.listFactors();
  if (error) throw error;
  return confermati(data.all);
}

/** Dopo questi errori la sessione non serve più a niente: si toglie dal dispositivo. */
async function esitoFallito(errore: unknown, sb: ClientSupabase): Promise<EsitoCodice> {
  const esito = fallito(errore);
  // Il telefono è stato tolto da un altro dispositivo: la sessione rinnovata lo sa.
  if (esito.codice === 'mfa_factor_not_found') await sb.auth.refreshSession();
  const troppi = esito.codice === 'mfa_verification_rejected';
  const finita =
    (errore as { name?: unknown } | null)?.name === 'AuthSessionMissingError' ||
    esito.codice === 'session_not_found';
  if (!troppi && !finita) return esito;
  if (troppi) segnaTroppiCodici();
  await chiudiSessioneRifiutata(sb);
  return { ...esito, uscito: true };
}

/** Controlla il codice. Vale anche per confermare un telefono appena preparato. */
export async function superaCodice(
  idTelefono: string,
  codice: string,
  sb: ClientSupabase = supabase(),
): Promise<EsitoCodice> {
  try {
    const { data, error } = await sb.auth.mfa.challengeAndVerify({
      factorId: idTelefono,
      code: codice,
    });
    if (error) return await esitoFallito(error, sb);
    // supabase-js non passa al tempo reale il gettone nato dal codice: con quello di prima il
    // canale dell'agenda resterebbe rifiutato fino al rinnovo, un'ora dopo.
    await sb.realtime.setAuth(data.access_token).catch(() => undefined);
    // Al primo telefono collegato il database toglie le notifiche registrate prima (0107): questo
    // dispositivo si rimette subito, senza aspettare la prossima apertura.
    void registraTelefono(sb);
    return OK;
  } catch (errore) {
    return fallito(errore);
  }
}

export type TelefonoPreparato = {
  ok: true;
  id: string;
  /** Da scrivere a mano nell'app dei codici. */
  segreto: string;
  /** `otpauth://…`: per il QR e per aprire l'app dei codici su questo telefono. */
  indirizzo: string;
};

/**
 * Comincia a collegare un telefono: conta solo dopo `superaCodice`. Prima toglie quelli lasciati a
 * metà, che terrebbero occupato il nome.
 */
export async function preparaTelefono(
  sb: ClientSupabase = supabase(),
): Promise<TelefonoPreparato | Extract<EsitoCodice, { ok: false }>> {
  try {
    const { data: elenco, error } = await sb.auth.mfa.listFactors();
    if (error) return fallito(error);
    const aMeta = elenco.all.filter((f) => f.status !== 'verified');
    await Promise.all(aMeta.map((f) => sb.auth.mfa.unenroll({ factorId: f.id })));
    const presi = confermati(elenco.all).map((t) => t.nome);
    const nuovo = await sb.auth.mfa.enroll({
      factorType: 'totp',
      // Senza, Auth lo ricava dall'indirizzo di ritorno dell'app e risponde 500.
      issuer: nomeSalone,
      friendlyName: nomi.find((n) => !presi.includes(n)) ?? nomi[0],
    });
    if (nuovo.error) {
      // Intanto un altro dispositivo ne ha collegato uno: la sessione rinnovata lo sa e l'app
      // chiede il codice.
      if (nuovo.error.code === 'insufficient_aal') await sb.auth.refreshSession();
      return fallito(nuovo.error);
    }
    const { id, totp } = nuovo.data;
    return { ok: true, id, segreto: totp.secret, indirizzo: totp.uri };
  } catch (errore) {
    return fallito(errore);
  }
}

/**
 * Toglie un telefono. Se era quello usato per entrare, Auth riporta la sessione alla sola password:
 * la si rinnova subito, così l'app chiede il codice dell'altro invece di mostrare errori.
 */
export async function togliTelefono(
  idTelefono: string,
  sb: ClientSupabase = supabase(),
): Promise<EsitoCodice> {
  try {
    const { error } = await sb.auth.mfa.unenroll({ factorId: idTelefono });
    if (error) return fallito(error);
    await sb.auth.refreshSession();
    return OK;
  } catch (errore) {
    return fallito(errore);
  }
}
