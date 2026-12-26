// Parametri delle rotte della prenotazione: arrivano da un indirizzo, quindi da chiunque. Si
// accetta solo un identificativo (uuid) o la parola `chiunque`; tutto il resto vale "assente" e la
// schermata riparte dal passo giusto. Che l'id esista davvero lo controlla la schermata con i dati.
import type { Href } from 'expo-router';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parametroId(valore: string | string[] | undefined): string | null {
  const testo = Array.isArray(valore) ? valore[0] : valore;
  if (typeof testo !== 'string') return null;
  if (testo === 'chiunque') return testo;
  return uuid.test(testo) ? testo.toLowerCase() : null;
}

/** Solo un uuid (per gli id degli appuntamenti): `chiunque` e tutto il resto valgono "assente". */
export function parametroUuid(valore: string | string[] | undefined): string | null {
  const letto = parametroId(valore);
  return letto === 'chiunque' ? null : letto;
}

/**
 * Riprenotare è una prenotazione nuova: si va nella scheda Prenota, al passo 2 con servizio e
 * barbiere già scelti, o al passo 1 senza servizio (`comeRiprenotare`).
 */
export function rottaRiprenota({
  servizio,
  barbiere,
}: {
  servizio: string | null;
  barbiere: string;
}): Href {
  if (!servizio) return '/prenota';
  return { pathname: '/prenota/orario', params: { servizio, barbiere } };
}

/** Prenota dal passo 1, con il barbiere di una foto già scelto ("Prenota con Andrea"). */
export function rottaPrenotaCon(barbiere: string | null): Href {
  return barbiere ? { pathname: '/prenota', params: { barbiere } } : '/prenota';
}
