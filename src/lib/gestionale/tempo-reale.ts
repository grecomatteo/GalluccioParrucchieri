// L'agenda che si aggiorna da sola (T3-03). Il database manda sul canale privato "agenda" un
// segnale senza dati personali ({giorni, barbieri}) a ogni istruzione che cambia appuntamenti
// (migrazione 0034); l'agenda aperta rilegge solo le letture in cache che contengono quei giorni,
// con le sue funzioni. Il segnale non si usa mai come dato: dice solo "rileggi questo giorno".
//
// Iscrizione solo per lo staff, con la scheda Agenda in primo piano (anche con il dettaglio di un
// appuntamento aperto sopra: la chiama il layout dell'agenda) e l'app attiva (o la pagina visibile
// sul sito): niente connessione aperta in tasca né per i clienti. Il dettaglio aperto si rilegge a
// ogni segnale (la sua chiave non ha il giorno: è uno solo, e solo se è sullo schermo). Lo stesso giorno si rilegge al
// più una volta al secondo (una chiusura o una raffica di prenotazioni non fanno una raffica di
// letture). Se Realtime è giù resta il ripiego: la rilettura ogni 60 secondi di `useAgenda` e al
// ritorno in primo piano. Guida: docs/guida/gestionale.md, "Agenda in tempo reale".
import type { RealtimeChannel } from '@supabase/supabase-js';
import { focusManager, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';

import { aggiungiGiorni } from '@/lib/prenotazione/orari';
import { useRuolo } from '@/lib/ruolo';
import { useSessione } from '@/lib/sessione';
import { backendConfigurato, supabase } from '@/lib/supabase';

import { dataValida } from './agenda';
import { chiaviGestionale } from './chiavi';

export const canaleAgenda = 'agenda';
export const eventoAgenda = 'cambio';
/** Tempo minimo tra due riletture dello stesso giorno. */
export const pausaRiletture = 1000;
/** Come `private.giorni_del_periodo`: un segnale non tocca più di 14 giorni. */
const massimoGiorni = 14;

/** I giorni di un segnale: solo date AAAA-MM-GG vere, senza doppioni, al più 14. Altro: nessuno. */
export function giorniDelSegnale(payload: unknown): string[] {
  if (typeof payload !== 'object' || payload === null) return [];
  const giorni = (payload as { giorni?: unknown }).giorni;
  if (!Array.isArray(giorni)) return [];
  return [...new Set(giorni.filter(dataValida))].slice(0, massimoGiorni);
}

/**
 * La lettura in cache con questa chiave contiene il giorno? Agenda: `dal` e i `giorni` dopo;
 * annullati e fine giornata: solo il loro giorno. L'elenco dei giorni da confermare li riguarda tutti.
 */
export function chiaveContieneGiorno(chiave: readonly unknown[], giorno: string): boolean {
  const [, , , primo, secondo] = chiave;
  if (primo === 'da-confermare') return true;
  if (primo === 'annullati' || primo === 'fine-giornata') return secondo === giorno;
  if (typeof primo !== 'string' || !dataValida(primo)) return false;
  const quanti = typeof secondo === 'number' ? secondo : 1;
  return primo <= giorno && giorno < aggiungiGiorni(primo, quanti);
}

/**
 * Rilegge le letture dell'agenda (e degli annullati) che contengono uno dei giorni: subito
 * quelle sullo schermo, le altre solo segnate come vecchie (si rileggono quando si aprono). Anche
 * il dettaglio di un appuntamento: la sua chiave non dice il giorno, quindi lo rilegge ogni
 * segnale, ma solo se è sullo schermo (gli altri dettagli in cache si segnano vecchi).
 */
export function rileggiGiorni(client: QueryClient, idUtente: string, giorni: readonly string[]) {
  if (giorni.length === 0) return;
  void client.invalidateQueries({
    queryKey: chiaviGestionale.agende(idUtente),
    predicate: (q) => giorni.some((g) => chiaveContieneGiorno(q.queryKey, g)),
  });
  void client.invalidateQueries({ queryKey: chiaviGestionale.dettagli(idUtente) });
}

/**
 * L'uscita dal canale in corso. Un canale lasciato resta nel client finché il server non risponde
 * (o scade l'attesa): `channel('agenda')` in quel momento ridarebbe lo stesso canale, che poi si
 * chiude, e il tempo reale resterebbe spento senza dirlo (app nello sfondo e di nuovo attiva in un
 * attimo, per esempio il Centro di controllo su iPhone). Ci si iscrive di nuovo solo dopo.
 */
let uscitaInCorso: Promise<unknown> = Promise.resolve();

/**
 * Le riletture con la pausa: un giorno già riletto da meno di `pausa` aspetta il resto della
 * pausa, e i segnali che arrivano nell'attesa si uniscono in una lettura sola.
 */
export function creaRiletture(
  rileggi: (giorni: string[]) => void,
  { pausa = pausaRiletture, adesso = () => Date.now() } = {},
) {
  const ultima = new Map<string, number>();
  const inAttesa = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const scarica = () => {
    timer = null;
    const ora = adesso();
    const pronti: string[] = [];
    let prossima = Infinity;
    for (const g of inAttesa) {
      const quando = (ultima.get(g) ?? -Infinity) + pausa;
      if (quando <= ora) pronti.push(g);
      else prossima = Math.min(prossima, quando);
    }
    for (const g of pronti) {
      inAttesa.delete(g);
      ultima.set(g, ora);
    }
    if (pronti.length > 0) rileggi(pronti);
    if (prossima !== Infinity) timer = setTimeout(scarica, prossima - ora);
  };

  return {
    segnala(giorni: readonly string[]) {
      for (const g of giorni) inAttesa.add(g);
      if (timer !== null) clearTimeout(timer);
      scarica();
    },
    ferma() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      inAttesa.clear();
    },
  };
}

/** App attiva sul telefono, pagina visibile sul sito (lo stesso stato che usa TanStack Query). */
function useInPrimoPiano(): boolean {
  return useSyncExternalStore(
    (avvisa) => focusManager.subscribe(avvisa),
    () => focusManager.isFocused(),
    () => true,
  );
}

/**
 * Tiene l'agenda aggiornata finché `attiva` (scheda Agenda in primo piano). Nessuna iscrizione per
 * chi non è dello staff, con l'app nello sfondo o senza backend. Da chiamare in un posto solo (il
 * layout dell'agenda): il client Supabase ha un solo canale "agenda", e due iscritti lo
 * condividerebbero (l'uscita del primo spegnerebbe il secondo).
 */
export function useAgendaInTempoReale(attiva: boolean) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  const staff = useRuolo().stato === 'staff';
  const primoPiano = useInPrimoPiano();
  const accesa = attiva && primoPiano && staff && idUtente !== null && backendConfigurato();

  useEffect(() => {
    if (!accesa || idUtente === null) return;
    const db = supabase();
    const riletture = creaRiletture((giorni) => rileggiGiorni(client, idUtente, giorni));
    // Al primo collegamento si rilegge solo ciò che era stato letto prima di iscriversi (un
    // cambio in quel momento non avrebbe dato segnale); dopo una caduta tutto ciò che è sullo
    // schermo, perché i segnali di quel tempo sono persi.
    let soglia = Date.now();
    let finito = false;
    let canale: RealtimeChannel | null = null;
    const iscriviti = () => {
      if (finito) return;
      canale = db
        .channel(canaleAgenda, { config: { private: true } })
        .on('broadcast', { event: eventoAgenda }, ({ payload }) =>
          riletture.segnala(giorniDelSegnale(payload)),
        )
        .subscribe((stato) => {
          if (stato !== 'SUBSCRIBED') return;
          const prima = soglia;
          soglia = Infinity;
          for (const queryKey of [
            chiaviGestionale.agende(idUtente),
            chiaviGestionale.dettagli(idUtente),
          ]) {
            void client.invalidateQueries({
              queryKey,
              predicate: (q) => q.state.dataUpdatedAt < prima,
              refetchType: 'active',
            });
          }
        });
    };
    void uscitaInCorso.then(iscriviti);
    return () => {
      finito = true;
      riletture.ferma();
      if (canale) uscitaInCorso = db.removeChannel(canale).catch(() => undefined);
    };
  }, [accesa, client, idUtente]);
}
