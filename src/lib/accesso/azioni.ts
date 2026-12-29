// Le azioni di accesso dell'app: registrazione con codice via email, accesso, recupero password,
// Google, Apple, uscita ed eliminazione dell'account. Ogni funzione restituisce un esito con un
// messaggio già pronto per il cliente; il client si può passare per i test.
import { dimenticaTelefono } from '@/lib/notifiche/telefono';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { versioneInUso } from '@/lib/consensi/testi';
import { leggiAvvisoHome, mostraAvvisoHome } from '@/lib/profilo/avviso-home';
import { cambiaConsenso } from '@/lib/profilo/azioni';

import { supabase, type ClientSupabase } from '../supabase';
import type { RegistrazioneInAttesa } from './email-in-attesa';
import { messaggioErrore, problemaDiRete } from './errori';
import {
  consegnaChiaveApple,
  consegnaCodiceApple,
  segnaPartenza,
  testoApple,
} from './revoca-apple';
import { segnaUscitaVoluta } from './uscita';
import type { DatiRegistrazione } from './validazione';

export type Esito =
  | { ok: true }
  | {
      ok: false;
      annullato?: boolean;
      messaggio: string;
      /** Il codice dell'errore di Auth (`email_not_confirmed`…), per decidere cosa fare dopo. */
      codice?: string;
      /** Rete caduta o tempo scaduto: il server può averlo fatto lo stesso. */
      rete?: true;
    };

export const OK: Esito = { ok: true };
const ANNULLATO: Esito = { ok: false, annullato: true, messaggio: '' };

export function fallito(errore: unknown): Extract<Esito, { ok: false }> {
  const codice = (errore as { code?: unknown } | null)?.code;
  return {
    ok: false,
    messaggio: messaggioErrore(errore),
    ...(typeof codice === 'string' && codice ? { codice } : {}),
    ...(problemaDiRete(errore as { name?: unknown; message?: unknown } | null)
      ? { rete: true }
      : {}),
  };
}

async function prova(azione: () => PromiseLike<{ error: unknown }>): Promise<Esito> {
  try {
    const { error } = await azione();
    return error ? fallito(error) : OK;
  } catch (errore) {
    return fallito(errore);
  }
}

/**
 * Il segreto casuale che lega una registrazione a chi l'ha fatta (T5-13): il server ne tiene
 * l'impronta, l'app lo ripresenta dopo il codice. Senza, si salva di nuovo la password.
 */
export function nuovaProva(): string | null {
  try {
    return Crypto.randomUUID();
  } catch {
    return null;
  }
}

/** Crea l'account; il server invia un'email con il codice a 6 cifre da passare a confermaEmail. */
export async function registrati(
  dati: DatiRegistrazione & { prova?: string | null },
  sb: ClientSupabase = supabase(),
): Promise<Esito> {
  try {
    const { data, error } = await sb.auth.signUp({
      email: dati.email,
      password: dati.password,
      // Il trigger del database copia questi valori nel profilo (vedi docs/guida/backend.md).
      options: {
        data: {
          nome: dati.nome,
          cognome: dati.cognome,
          data_nascita: dati.dataNascita,
          consenso_promozioni: dati.consensoPromozioni,
          testo_consenso: versioneInUso.registrazione,
          ...(dati.prova ? { prova_registrazione: dati.prova } : {}),
        },
      },
    });
    if (error) return fallito(error);
    // Con la conferma via email attiva, per un'email già registrata il server risponde "ok" senza
    // inviare niente (per non rivelare chi è iscritto): lo si riconosce dall'utente senza identità.
    if (data.user && data.user.identities?.length === 0) {
      return fallito({ code: 'user_already_exists' });
    }
    return OK;
  } catch (errore) {
    return fallito(errore);
  }
}

/** Conferma l'email con il codice ricevuto: se va bene, il cliente è già dentro. */
export function confermaEmail(
  email: string,
  codice: string,
  sb: ClientSupabase = supabase(),
): Promise<Esito> {
  return prova(() =>
    sb.auth.verifyOtp({ email: email.trim().toLowerCase(), token: codice.trim(), type: 'email' }),
  );
}

/**
 * Da chiamare appena `confermaEmail` è riuscita. Alla conferma il server toglie la password
 * dall'account, perché chiunque può aver registrato prima lo stesso indirizzo (T5-13). La rimette
 * se la prova è quella di questa registrazione; altrimenti si salvano la password e i dati appena
 * scritti, al posto di quelli di chi era arrivato prima. Si può ripetere dopo un errore.
 *
 * Insieme si salva la scelta su offerte e sorprese: vale solo la spunta che questa persona ha appena
 * visto, mai quella di chi aveva registrato prima l'indirizzo. Chi non l'ha vista (accesso con l'email
 * da confermare) non ha scelto, quindi spento. Si prova due volte, poi si entra lo stesso: resta il
 * valore del database, che dalla migrazione 0090 alla conferma dell'indirizzo è sempre spento.
 */
export async function completaRegistrazione(
  scritto: RegistrazioneInAttesa,
  sb: ClientSupabase = supabase(),
): Promise<Esito> {
  try {
    const [{ data: rimessa, error }] = await Promise.all([
      sb.rpc('conferma_registrazione', { ...(scritto.prova ? { prova: scritto.prova } : {}) }),
      salvaSpunta(scritto, sb),
    ]);
    if (error) return fallito(error);
    if (rimessa === true) return OK;

    // La password per ultima: finché manca lei "Manca la password." è vero, e se si continua senza
    // è più facile che almeno il nome sia già quello giusto.
    if (scritto.profilo) {
      const { data } = await sb.auth.getSession();
      const id = data.session?.user.id;
      if (!id) return fallito(null);
      const { nome, cognome, dataNascita } = scritto.profilo;
      const profilo = await prova(() =>
        sb.from('profili').update({ nome, cognome, data_nascita: dataNascita }).eq('id', id),
      );
      if (!profilo.ok) return profilo;
    }
    const salvata = await cambiaPassword(scritto.password, sb);
    // "È già quella": un tentativo di prima era riuscito e si era persa solo la risposta.
    return !salvata.ok && salvata.codice === 'same_password' ? OK : salvata;
  } catch (errore) {
    return fallito(errore);
  }
}

async function salvaSpunta(scritto: RegistrazioneInAttesa, sb: ClientSupabase): Promise<void> {
  const salva = () =>
    cambiaConsenso(
      sb,
      'promozioni',
      scritto.profilo?.consensoPromozioni ?? false,
      scritto.profilo ? versioneInUso.registrazione : null,
    );
  if (!(await salva()).ok) await salva();
}

export function reinviaCodice(email: string, sb: ClientSupabase = supabase()): Promise<Esito> {
  return prova(() => sb.auth.resend({ type: 'signup', email: email.trim().toLowerCase() }));
}

export function accedi(
  email: string,
  password: string,
  sb: ClientSupabase = supabase(),
): Promise<Esito> {
  return prova(() => sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password }));
}

/** Invia un codice per scegliere una nuova password (da passare a verificaCodiceRecupero). */
export function recuperaPassword(email: string, sb: ClientSupabase = supabase()): Promise<Esito> {
  return prova(() => sb.auth.resetPasswordForEmail(email.trim().toLowerCase()));
}

/**
 * Controlla il codice per la nuova password: se è giusto, il cliente è già dentro e può passare a
 * cambiaPassword. Le due azioni sono separate perché un codice vale una volta sola: se il salvataggio
 * della password fallisce, si riprova solo cambiaPassword.
 */
export function verificaCodiceRecupero(
  email: string,
  codice: string,
  sb: ClientSupabase = supabase(),
): Promise<Esito> {
  return prova(() =>
    sb.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: codice.trim(),
      type: 'recovery',
    }),
  );
}

export function cambiaPassword(password: string, sb: ClientSupabase = supabase()): Promise<Esito> {
  return prova(() => sb.auth.updateUser({ password }));
}

/**
 * Accesso con Google, o con Apple fuori da iOS: pagina del provider nel browser di sistema,
 * poi ritorno nell'app con un codice che si scambia per la sessione (PKCE).
 * Sul web la pagina stessa va al provider e torna indietro.
 */
export async function accediConProvider(
  provider: 'google' | 'apple',
  sb: ClientSupabase = supabase(),
): Promise<Esito> {
  try {
    const redirectTo = Linking.createURL('accesso');
    if (Platform.OS === 'web') segnaPartenza(provider);
    const { data, error } = await sb.auth.signInWithOAuth({
      provider,
      options: { redirectTo, skipBrowserRedirect: Platform.OS !== 'web' },
    });
    if (error) return fallito(error);
    if (Platform.OS === 'web') return OK;

    const risultato = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (risultato.type !== 'success') return ANNULLATO;

    const codice = new URL(risultato.url).searchParams.get('code');
    if (!codice) return fallito(null);
    const scambio = await sb.auth.exchangeCodeForSession(codice);
    if (scambio.error) return fallito(scambio.error);
    if (provider === 'apple') consegnaChiaveApple(sb, scambio.data.session);
    return OK;
  } catch (errore) {
    return fallito(errore);
  }
}

/** Accesso con Apple nativo su iOS (obbligatorio per l'App Store se c'è Google). */
export async function accediConAppleIos(sb: ClientSupabase = supabase()): Promise<Esito> {
  try {
    // Apple riceve l'impronta del nonce, Supabase il nonce in chiaro e controlla che corrispondano.
    const nonce = Crypto.randomUUID();
    const impronta = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
    const credenziale = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: impronta,
    });
    if (!credenziale.identityToken) return fallito(null);

    const { data, error } = await sb.auth.signInWithIdToken({
      provider: 'apple',
      token: credenziale.identityToken,
      nonce,
    });
    if (error) return fallito(error);
    consegnaCodiceApple(sb, credenziale.authorizationCode);

    // Apple dà il nome solo al primo accesso: lo salviamo nel profilo se c'è.
    const nome = credenziale.fullName?.givenName?.trim();
    const cognome = credenziale.fullName?.familyName?.trim();
    if (data.user && (nome || cognome)) {
      await sb
        .from('profili')
        .update({ ...(nome ? { nome } : {}), ...(cognome ? { cognome } : {}) })
        .eq('id', data.user.id);
    }
    return OK;
  } catch (errore) {
    if ((errore as { code?: string })?.code === 'ERR_REQUEST_CANCELED') return ANNULLATO;
    return fallito(errore);
  }
}

export function esci(sb: ClientSupabase = supabase()): Promise<Esito> {
  return prova(() => sb.auth.signOut());
}

/** Elimina l'account e i dati del cliente sul server, poi chiude la sessione sul dispositivo. */
export async function eliminaAccount(sb: ClientSupabase = supabase()): Promise<Esito> {
  let daTogliereAMano = false;
  const eliminato = await prova(async () => {
    const risposta = await sb.rpc('elimina_account');
    daTogliereAMano = risposta.data === 'apple_a_mano';
    return risposta;
  });
  if (!eliminato.ok) return eliminato;
  // Prima di chiudere la sessione, che porta alla Home: la frase si aggiunge a quella che c'è.
  if (daTogliereAMano)
    mostraAvvisoHome([leggiAvvisoHome(), testoApple].filter(Boolean).join('\n\n'));
  // L'account non esiste più: i suoi telefoni sono spariti in cascata, e basta togliere la sessione
  // da questo dispositivo (e le notifiche già arrivate dallo schermo).
  await dimenticaTelefono();
  segnaUscitaVoluta();
  await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
  return OK;
}
