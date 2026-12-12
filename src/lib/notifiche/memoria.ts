// Quello che il telefono ricorda delle notifiche, nel salvataggio locale di expo-sqlite (come
// src/lib/avvio/memoria.ts); il sito non ha notifiche e usa memoria.web.ts.
// - la schermata che spiega le notifiche è già stata vista (una volta per installazione);
// - il token registrato sul server, per toglierlo all'uscita o col permesso spento;
// - il token da togliere rimasto in sospeso (uscita senza rete).
// Il token push non è un dato da mostrare a nessuno: resta solo su questo telefono e sul server.
import Storage from 'expo-sqlite/kv-store';

const chiavi = {
  spiegazione: 'galluccio.notifiche.spiegazione-vista',
  token: 'galluccio.notifiche.token',
  daTogliere: 'galluccio.notifiche.token-da-togliere',
} as const;

function leggi(chiave: string): string | null {
  try {
    return Storage.getItemSync(chiave);
  } catch {
    return null;
  }
}

function scrivi(chiave: string, valore: string | null): void {
  try {
    if (valore === null) Storage.removeItemSync(chiave);
    else Storage.setItemSync(chiave, valore);
  } catch {
    // Se non si salva: la spiegazione resta vista fino alla chiusura dell'app (sotto), il token si
    // ritrova al prossimo avvio.
  }
}

// Anche in memoria: se il salvataggio non riesce, `vaiDopoAccesso` non deve riportare alla
// spiegazione all'infinito.
let vistaOra = false;

export const memoriaNotifiche = {
  spiegazioneVista: () => vistaOra || leggi(chiavi.spiegazione) === '1',
  ricordaSpiegazioneVista: () => {
    vistaOra = true;
    scrivi(chiavi.spiegazione, '1');
  },
  token: () => leggi(chiavi.token),
  ricordaToken: (token: string | null) => scrivi(chiavi.token, token),
  tokenDaTogliere: () => leggi(chiavi.daTogliere),
  ricordaTokenDaTogliere: (token: string | null) => scrivi(chiavi.daTogliere, token),
};
