// Titolo e indicizzazione delle pagine del sito scritti nell'HTML statico (`generateMetadata`,
// Expo SDK 58): li leggono i motori di ricerca prima che parta JavaScript. Dopo, mentre si naviga
// nell'app, il titolo della scheda lo tiene aggiornato `TitoloPagina`.
import type { Metadata } from 'expo-router/server';

export const nomeDelSito = 'Galluccio Parrucchieri';

/** "Accedi · Galluccio Parrucchieri". */
export function titoloCompleto(titolo: string): string {
  return `${titolo} · ${nomeDelSito}`;
}

/** Pagina pubblica da far trovare (informativa, termini: l'indirizzo che chiedono gli store). */
export function metadatiPubblici(titolo: string): Metadata {
  return { title: titoloCompleto(titolo) };
}

/** Moduli dell'accesso: niente da cercare, fuori dai motori di ricerca. */
export function metadatiNascosti(titolo: string): Metadata {
  return { title: titoloCompleto(titolo), robots: { index: false, follow: false } };
}
