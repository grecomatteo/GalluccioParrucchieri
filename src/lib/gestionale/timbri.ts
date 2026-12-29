// Timbri e premi mossi a mano dalla scheda del cliente (migrazione 0055): aggiungere o togliere
// timbri, usare il premio senza QR, rimetterlo se è stato usato per sbaglio; e togliere la carta a
// chi non ha l'app e non la vuole (0106). Le regole le applica il server; qui le anteprime e i testi.
import type { ClientSupabase } from '@/lib/supabase';
import { formattaOra, partiNelFuso } from '@/lib/salone/fuso';
import { leggiIstante } from '@/lib/salone/appuntamento';

import { erroreDelSalone } from './errori';
import { giornoNelSalone } from './giorni';
import { useOperazione } from './operazioni';
import { quandoScheda, timbriDellaCarta, type CartaCliente } from './scheda-cliente';

/** Quanti timbri si muovono in una volta sola (limite di `salone_muovi_timbri`). */
export const massimoTimbriPerVolta = 12;

export type MuoviTimbri = {
  cliente: string;
  /** Sopra zero aggiunge, sotto toglie. */
  quanti: number;
  /** Un uuid per ogni apertura del pannello, uguale tra i tentativi: due tocchi contano una volta. */
  richiesta: string;
};
export type EsitoTimbri = { timbri: number; pronti: number; persi: number };

const numero = (v: unknown): number | null =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null;

export async function muoviTimbri(
  client: ClientSupabase,
  p: MuoviTimbri,
): Promise<EsitoTimbri | null> {
  const { data, error } = await client.rpc('salone_muovi_timbri', p);
  if (error) throw error;
  const o = (data ?? {}) as Record<string, unknown>;
  const timbri = numero(o.timbri);
  const pronti = numero(o.premi_pronti);
  // Riuscito ma illeggibile: non è un errore (i timbri ci sono già), si dice solo "Fatto".
  return timbri === null || pronti === null
    ? null
    : { timbri, pronti, persi: numero(o.persi) ?? 0 };
}

export async function usaPremio(client: ClientSupabase, p: { premio: string }): Promise<void> {
  const { error } = await client.rpc('salone_usa_premio', { premio_id: p.premio });
  if (error) throw error;
}

export async function rimettiPremio(client: ClientSupabase, p: { premio: string }): Promise<void> {
  const { error } = await client.rpc('salone_rimetti_premio', { premio_id: p.premio });
  if (error) throw error;
}

/** Toglie o ridà la carta a chi non ha l'app. Ripeterlo è sicuro: la scelta è già quella. */
export async function cambiaCartaSenzaApp(
  client: ClientSupabase,
  p: { cliente: string; conCarta: boolean },
): Promise<void> {
  const { error } = await client.rpc('salone_carta_senza_app', {
    cliente: p.cliente,
    con_carta: p.conCarta,
  });
  if (error) throw error;
}

export function useCambiaCartaSenzaApp() {
  return useOperazione(cambiaCartaSenzaApp, { id: () => null });
}
export function useMuoviTimbri() {
  return useOperazione(muoviTimbri, { id: () => null });
}
export function useUsaPremio() {
  return useOperazione(usaPremio, { id: () => null });
}
export function useRimettiPremio() {
  return useOperazione(rimettiPremio, { id: () => null });
}

// --- Regole per lo schermo ------------------------------------------------------------------

/** Quanti se ne possono aggiungere: nessuno a carta piena (T4-01). */
export function massimoDaAggiungere(c: CartaCliente): number {
  return c.pronti.length > 0 ? 0 : massimoTimbriPerVolta;
}

/** Quanti se ne possono togliere. A carta piena ce ne sono almeno quanti ne servono a riempirla. */
export function massimoDaTogliere(c: CartaCliente): number {
  return Math.min(massimoTimbriPerVolta, timbriDellaCarta(c));
}

const timbri = (n: number) => (n === 1 ? '1 timbro' : `${n} timbri`);
const siPerdono = (n: number) =>
  n === 1 ? ' 1 timbro in più si perde.' : ` ${n} timbri in più si perdono.`;

/** Cosa succederà, prima di confermare. */
export function anteprimaTimbri(c: CartaCliente, quanti: number): string {
  if (c.pronti.length > 0) {
    // Quanti timbri sono già andati persi a carta piena l'app non lo sa: dice l'ordine del server.
    return 'La carta è piena. Se dopo l’ultimo timbro ne sono andati persi altri, si tolgono prima quelli. Poi lo sconto sparisce e i timbri che restano tornano sulla carta.';
  }
  const dopo = c.timbri + quanti;
  if (dopo < c.totale) return `La carta passa da ${c.timbri} a ${dopo} su ${c.totale}.`;
  const persi = dopo - c.totale;
  return `La carta si riempie e lo sconto è pronto.${persi > 0 ? siPerdono(persi) : ''}`;
}

export function testoEsitoTimbri(quanti: number, e: EsitoTimbri | null, totale: number): string {
  const n = Math.abs(quanti);
  const fatto = `${timbri(n)} ${quanti > 0 ? (n === 1 ? 'aggiunto' : 'aggiunti') : n === 1 ? 'tolto' : 'tolti'}.`;
  if (!e) return fatto;
  if (e.pronti === 0) return `${fatto} La carta è a ${e.timbri} su ${totale}.`;
  if (quanti < 0) return `${fatto} La carta resta piena.`;
  return `${fatto} La carta è piena e lo sconto è pronto.${e.persi > 0 ? siPerdono(e.persi) : ''}`;
}

/** Cosa si cancella con la carta: si dice prima, perché non torna. */
export function anteprimaSenzaCarta(c: CartaCliente): string {
  const { length: sconti } = c.pronti;
  const perde =
    sconti > 0
      ? sconti === 1
        ? 'Lo sconto pronto si cancella'
        : `I ${sconti} sconti pronti si cancellano`
      : c.timbri === 0
        ? 'La carta si cancella'
        : c.timbri === 1
          ? 'Il suo timbro si cancella'
          : `${[8, 11].includes(c.timbri) ? 'Gli' : 'I'} ${c.timbri} timbri si cancellano`;
  return `${perde} e i prossimi tagli non danno timbri. Gli appuntamenti restano. Se cambia idea, la carta riparte da zero.`;
}

/** Cosa si perde a rimettere un premio: i timbri presi dopo averlo usato. */
export function anteprimaRimetti(c: CartaCliente): string {
  const inizio = 'Lo sconto torna da usare e la carta torna piena.';
  if (c.pronti.length > 0 || c.timbri === 0) return inizio;
  return c.timbri === 1
    ? `${inizio} Il timbro preso dopo si perde.`
    : `${inizio} ${[8, 11].includes(c.timbri) ? 'Gli' : 'I'} ${c.timbri} timbri presi dopo si perdono.`;
}

/**
 * La richiesta è partita e non si sa com'è finita: si può solo ripetere uguale. Un rifiuto del
 * server o "senza rete" prima di partire invece non hanno cambiato niente.
 */
export function esitoIncerto(errore: unknown): boolean {
  if ((errore as { code?: unknown } | null)?.code === 'senza_rete') return false;
  const { azione } = erroreDelSalone(errore);
  return azione === 'rete' || azione === 'generico';
}

/** I rifiuti, detti per la carta: i testi comuni parlano di appuntamenti. */
export function testoErroreCarta(errore: unknown, fuso: string, adesso: Date): string {
  const e = erroreDelSalone(errore);
  if (esitoIncerto(errore)) {
    return 'Non sappiamo se è arrivato. Tocca di nuovo: se era già arrivato, non conta due volte.';
  }
  if (e.codice === 'non_trovato')
    return 'Questo cliente non c’è più, o ha eliminato il suo account.';
  if (e.codice === 'oltre_limite') {
    return 'È passato troppo tempo da quando è stato usato: può rimetterlo solo il proprietario.';
  }
  if (e.codice === 'premio_gia_usato') {
    const quando = usatoIl(errore);
    if (!quando) return 'Questo sconto è già stato usato.';
    const p = partiNelFuso(quando, fuso);
    const oggi = giornoNelSalone(quando, fuso) === giornoNelSalone(adesso, fuso);
    const giorno = oggi ? 'oggi' : quandoScheda(quando.toISOString(), fuso, adesso).toLowerCase();
    return `Sconto già usato ${giorno} alle ${formattaOra(p.ore, p.minuti)}.`;
  }
  return `${e.titolo}. ${e.testo}`;
}

function usatoIl(errore: unknown): Date | null {
  try {
    const dettagli = JSON.parse(String((errore as { details?: unknown }).details));
    return typeof dettagli?.usato_il === 'string' ? leggiIstante(dettagli.usato_il) : null;
  } catch {
    return null;
  }
}
