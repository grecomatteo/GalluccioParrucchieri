// L'ora del server, per contare i giorni del calendario del salone anche se l'orologio del
// telefono è avanti o indietro. Ogni risposta di Auth e del database porta l'intestazione `Date`:
// `fetchConTempoMassimo` la passa qui e si tiene lo scarto rispetto al telefono. Sul sito il
// browser non mostra `Date` alle richieste verso un altro dominio (CORS): lì vale l'ora del
// computer, che di solito è sincronizzata.

/** Scarti sotto questa soglia sono rumore (l'intestazione ha i secondi, la rete ha latenza). */
const sogliaScarto = 5 * 1000;

let scarto = 0;

/** Registra l'ora letta da una risposta del server; un valore illeggibile si ignora. */
export function registraOraServer(intestazioneDate: string | null, ricevutaIl = Date.now()): void {
  if (!intestazioneDate) return;
  const server = Date.parse(intestazioneDate);
  if (Number.isNaN(server)) return;
  const nuovo = server - ricevutaIl;
  scarto = Math.abs(nuovo) < sogliaScarto ? 0 : nuovo;
}

/** Adesso secondo il server (o il telefono, finché non ha risposto). */
export function adessoServer(): Date {
  return new Date(Date.now() + scarto);
}

/** Solo per i test. */
export function azzeraOrologio(): void {
  scarto = 0;
}
