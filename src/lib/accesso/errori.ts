// Traduce gli errori di Supabase (Auth, database) in frasi per il cliente.
// Mai dettagli tecnici a schermo: quelli restano nei log.

import { erroreEtaMinima } from './validazione';

type ErroreLike =
  { code?: unknown; hint?: unknown; message?: unknown; name?: unknown } | null | undefined;

const GENERICO = 'Il problema è nostro. Riprova, o chiama il salone.';

const AUTH: Record<string, string> = {
  invalid_credentials: 'Email o password non corrette.',
  email_not_confirmed: 'Conferma prima la tua email con il codice che ti abbiamo inviato.',
  user_already_exists: 'Questa email è già registrata: accedi o recupera la password.',
  email_exists: 'Questa email è già registrata: accedi o recupera la password.',
  weak_password: 'La password è troppo debole: almeno 8 caratteri, con lettere e numeri.',
  otp_expired: 'Il codice è scaduto o non è corretto. Chiedine uno nuovo.',
  over_email_send_rate_limit: 'Aspetta qualche minuto prima di chiedere un altro codice.',
  over_request_rate_limit: 'Troppi tentativi. Aspetta qualche minuto e riprova.',
  same_password: 'La nuova password deve essere diversa da quella di prima.',
  signup_disabled: 'Le registrazioni sono chiuse in questo momento.',
  mfa_verification_failed:
    'Il codice non è giusto o è appena cambiato. Scrivi quello che vedi adesso nell’app.',
  mfa_factor_not_found: 'Questo collegamento non vale più. Ricomincia da capo.',
  mfa_challenge_expired: 'È passato troppo tempo. Scrivi il codice che vedi adesso nell’app.',
  mfa_verification_rejected: 'Troppi codici sbagliati. Riprova più tardi.',
  user_banned: 'Questo account è sospeso. Contatta il salone.',
};

// Codici nell'hint degli errori P0001 (vedi docs/guida/backend.md).
const PRENOTAZIONE: Record<string, string> = {
  servizio_non_disponibile: 'Questo servizio non è disponibile con il barbiere scelto.',
  nel_passato: "L'orario scelto è già passato.",
  troppo_avanti: 'Non si può ancora prenotare così avanti.',
  orario_non_valido: "L'orario scelto non è valido.",
  fuori_orario: 'Il barbiere non lavora in questo orario.',
  chiuso: 'Il salone è chiuso in questo orario.',
  gia_prenotato: 'Hai già un appuntamento per questo servizio.',
  non_trovato: 'Appuntamento non trovato.',
  non_annullabile: 'Questo appuntamento non si può più disdire.',
  oltre_limite: 'Manca troppo poco: chiama o scrivi al salone.',
  eta_minima: erroreEtaMinima,
  ultimo_proprietario: "Sei l'unico proprietario: prima dai il ruolo a un'altra persona.",
};

export function messaggioErrore(errore: unknown): string {
  const e = errore as ErroreLike;
  const codice = typeof e?.code === 'string' ? e.code : undefined;
  const hint = typeof e?.hint === 'string' ? e.hint : undefined;

  if (codice === '23P01') return 'Questo orario è appena stato preso. Scegline un altro.';
  if (codice === 'P0001' && hint && PRENOTAZIONE[hint]) return PRENOTAZIONE[hint];
  if (codice && AUTH[codice]) return AUTH[codice];
  if (problemaDiRete(e)) return 'Connessione assente o lenta. Controlla la rete e riprova.';
  return GENERICO;
}

/**
 * Rete assente, server che non risponde o tempo massimo superato (src/lib/tempo-massimo.ts).
 * Auth li segnala come AuthRetryableFetchError; il database come oggetto semplice (non un Error)
 * con il messaggio "TypeError: Network request failed" o "TempoScaduto: …". Safari scrive
 * "Load failed" (Chrome "Failed to fetch", Firefox "NetworkError…").
 */
export function problemaDiRete(e: ErroreLike): boolean {
  if (e?.name === 'AuthRetryableFetchError' || e?.name === 'TempoScaduto') return true;
  return (
    typeof e?.message === 'string' && /network|fetch|load failed|TempoScaduto/i.test(e.message)
  );
}
