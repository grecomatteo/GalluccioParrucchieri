// Gli avvisi ricevuti dal cliente: una lettura sola (`miei_avvisi`, migrazione 0083) per la campanella
// della Home, l'elenco e il dettaglio. Il database decide quali si vedono (90 giorni, o finché vale lo
// sconto) e quanti sono da leggere; qui ci sono lettura, "segna letti" e parole. L'indirizzo
// `/avvisi` è del gestionale: questi stanno in `/i-tuoi-avvisi`.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { riprovaSeServe } from '@/lib/appuntamenti';
import { leggiIstante } from '@/lib/salone/appuntamento';
import { nomeMese, partiNelFuso, stessoGiorno } from '@/lib/salone/fuso';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

export type AzioneRicevuta = 'prenota' | 'vetrina';

export type AvvisoRicevuto = {
  id: string;
  titolo: string;
  testo: string;
  azione: AzioneRicevuta | null;
  /** Lo sconto di compleanno; `finoAl` è l'ultimo giorno in cui vale, AAAA-MM-GG. */
  sconto: { percento: number; finoAl: string } | null;
  arrivatoIl: Date;
  letto: boolean;
};

export type MieiAvvisi = { avvisi: AvvisoRicevuto[]; daLeggere: number };

export const chiaviMieiAvvisi = {
  tutti: ['miei-avvisi'] as const,
  miei: (idUtente: string) => ['miei-avvisi', idUtente] as const,
};

const oggetto = (v: unknown): Record<string, unknown> | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const testoDi = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** Una riga che non si legge si scarta, mai un avviso con dati inventati. */
export function daRigaRicevuta(v: unknown): AvvisoRicevuto | null {
  const r = oggetto(v);
  const id = testoDi(r?.id);
  const titolo = testoDi(r?.titolo);
  const testo = testoDi(r?.testo);
  const arrivatoIl = leggiIstante(testoDi(r?.creato_il));
  if (!r || !id || !titolo || !testo || !arrivatoIl) return null;
  const finoAl = testoDi(r.sconto_fino_al);
  const percento = r.sconto_percento;
  return {
    id,
    titolo,
    testo,
    arrivatoIl,
    // Un'azione di una versione futura del database non ha un pulsante: il testo si legge lo stesso.
    azione: r.azione === 'prenota' || r.azione === 'vetrina' ? r.azione : null,
    sconto:
      typeof percento === 'number' && /^\d{4}-\d{2}-\d{2}$/.test(finoAl)
        ? { percento, finoAl }
        : null,
    letto: r.letto === true,
  };
}

const conta = (avvisi: AvvisoRicevuto[]): MieiAvvisi => ({
  avvisi,
  daLeggere: avvisi.filter((a) => !a.letto).length,
});

export async function leggiMieiAvvisi(client: ClientSupabase): Promise<MieiAvvisi> {
  const { data, error } = await client.rpc('miei_avvisi');
  if (error) throw error;
  const righe = oggetto(data)?.avvisi;
  if (!Array.isArray(righe)) throw new Error('avvisi illeggibili');
  const avvisi = righe.flatMap((v) => daRigaRicevuta(v) ?? []);
  if (righe.length > 0 && avvisi.length === 0) throw new Error('avvisi illeggibili');
  return conta(avvisi);
}

export function useMieiAvvisi() {
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviMieiAvvisi.miei(idUtente ?? ''),
    queryFn: () => leggiMieiAvvisi(supabase()),
    enabled: idUtente !== null,
    retry: riprovaSeServe,
  });
}

/** Un avviso aperto da una notifica può non essere ancora nella cache: si rilegge una volta. */
export function useRileggiSeMancaAvviso(
  miei: ReturnType<typeof useMieiAvvisi>,
  trovato: boolean,
): void {
  const daRileggere = !trovato && miei.data !== undefined && !miei.isFetchedAfterMount;
  const { refetch, isFetching } = miei;
  useEffect(() => {
    if (daRileggere && !isFetching) void refetch();
  }, [daRileggere, isFetching, refetch]);
}

/**
 * Segna letti gli avvisi mostrati, per id: uno arrivato mentre si guarda resta da leggere. Solo con
 * la schermata in vista: sotto un dettaglio aperto da una notifica l'elenco c'è, ma nessuno lo legge.
 * Se non riesce non dice niente: la campanella resta accesa e si riprova alla prossima apertura.
 */
export function useSegnaLetti(ids: readonly string[], inVista: boolean): void {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  const elenco = ids.join(',');
  useEffect(() => {
    if (!inVista || !elenco || !idUtente) return;
    const letti = elenco.split(',');
    void (async () => {
      try {
        const { error } = await supabase().rpc('segna_avvisi_letti', { ids: letti });
        if (error) return;
      } catch {
        return;
      }
      const chiave = chiaviMieiAvvisi.miei(idUtente);
      // Una lettura partita prima riporterebbe la campanella accesa: si ferma e si rifà dopo.
      const inLettura = client.isFetching({ queryKey: chiave }) > 0;
      await client.cancelQueries({ queryKey: chiave });
      client.setQueryData<MieiAvvisi>(
        chiave,
        (dati) =>
          dati && conta(dati.avvisi.map((a) => (letti.includes(a.id) ? { ...a, letto: true } : a))),
      );
      if (inLettura) void client.invalidateQueries({ queryKey: chiave });
    })();
  }, [client, elenco, idUtente, inVista]);
}

// --- Parole -------------------------------------------------------------------------------------

/** "Avvisi, 2 da leggere": il punto oro da solo non si sente. */
export function nomeCampanella(daLeggere: number): string {
  return daLeggere > 0 ? `Novità dal salone, ${daLeggere} da leggere` : 'Novità dal salone';
}

const giornoEMese = (giorno: number, mese: number) =>
  `${giorno === 1 ? '1º' : giorno} ${nomeMese(mese)}`;

/**
 * "Oggi", "Ieri", "9 dicembre", "9 dicembre 2025": nel calendario del salone. `adesso` lo passa chi
 * disegna, da `useAdessoDelGiorno`: letto qui dentro, il React Compiler terrebbe il primo valore e
 * uno sconto scaduto resterebbe valido sullo schermo.
 */
export function quandoArrivato(arrivatoIl: Date, fuso: string, adesso: Date): string {
  const giorno = partiNelFuso(arrivatoIl, fuso);
  const oggi = partiNelFuso(adesso, fuso);
  if (stessoGiorno(giorno, oggi)) return 'Oggi';
  // Il giorno prima sul calendario, non 24 ore fa: vale anche quando cambia l'ora.
  const ieri = new Date(Date.UTC(oggi.anno, oggi.mese - 1, oggi.giorno - 1));
  if (
    ieri.getUTCFullYear() === giorno.anno &&
    ieri.getUTCMonth() + 1 === giorno.mese &&
    ieri.getUTCDate() === giorno.giorno
  ) {
    return 'Ieri';
  }
  const testo = giornoEMese(giorno.giorno, giorno.mese);
  return giorno.anno === oggi.anno ? testo : `${testo} ${giorno.anno}`;
}

/** Vale fino alla fine del giorno, con l'ora del server: un telefono indietro non lo allunga. */
export function scontoValido(finoAl: string, fuso: string, adesso: Date): boolean {
  const { anno, mese, giorno } = partiNelFuso(adesso, fuso);
  const oggi = `${anno}-${String(mese).padStart(2, '0')}-${String(giorno).padStart(2, '0')}`;
  return oggi <= finoAl;
}

/** "fino al 9 gennaio", "entro l’8 gennaio": con l'8 e l'11 l'articolo si elide. */
export function giornoSconto(finoAl: string, prima: 'fino a' | 'entro'): string {
  const [, mese = 1, giorno = 1] = finoAl.split('-').map(Number);
  const elide = giorno === 8 || giorno === 11;
  const articolo =
    prima === 'fino a' ? (elide ? 'fino all’' : 'fino al ') : elide ? 'entro l’' : 'entro il ';
  return articolo + giornoEMese(giorno, mese);
}
