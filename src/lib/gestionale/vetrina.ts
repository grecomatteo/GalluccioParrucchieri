// I prodotti della vetrina nel gestionale (migrazioni 0081 e 0082): elenco, aggiunta, modifica anche
// della foto, ordine, cancellazione. Sono al massimo 100: si leggono tutti insieme.
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { riprovaSeServe } from '@/lib/appuntamenti';
import { prezzoInEuro } from '@/lib/prezzo';
import type { Unita } from '@/lib/salone/vetrina';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';
import { entro, secondiInvio } from '@/lib/tempo-massimo';

import { chiaviGestionale } from './chiavi';
import {
  controllaRete,
  erroreContenuto,
  leggiContenuti,
  numeroDi,
  oggetto,
  rifiutoCerto,
  rileggiPubblici,
  ruoloSeServe,
  testoDi,
  type InvioFoto,
} from './contenuti';
import { cancellaFoto, type FotoScelta } from './file-foto';
import { insisti } from './insisti';

export type ProdottoSalone = {
  id: string;
  foto: string;
  larghezza: number;
  altezza: number;
  nome: string;
  descrizione: string;
  prezzoCentesimi: number;
  /** In `unita`; `null` se si vende a pezzo. */
  quantita: number | null;
  unita: Unita;
  categoriaId: string | null;
  categoria: string;
  visibile: boolean;
  /** Torna indietro uguale quando si salva: dice se nel frattempo è cambiato. */
  versione: string;
};

/** I limiti del database (0081). */
export const limitiProdotto = { nome: 60, descrizione: 140, prezzo: 99999, quantita: 99999.99 };

function daRigaProdotto(v: unknown): ProdottoSalone | null {
  const r = oggetto(v);
  const id = testoDi(r?.id);
  const foto = testoDi(r?.foto);
  const nome = testoDi(r?.nome);
  const versione = testoDi(r?.versione);
  const larghezza = numeroDi(r?.larghezza);
  const altezza = numeroDi(r?.altezza);
  const prezzoCentesimi = numeroDi(r?.prezzo_centesimi);
  const unita = r?.unita;
  if (!r || !id || !foto || !nome || !versione || !larghezza || !altezza) return null;
  if (prezzoCentesimi === null || (unita !== 'ml' && unita !== 'g' && unita !== 'pezzo')) {
    return null;
  }
  return {
    id,
    foto,
    larghezza,
    altezza,
    nome,
    descrizione: testoDi(r.descrizione) ?? '',
    prezzoCentesimi,
    quantita: unita === 'pezzo' ? null : numeroDi(r.quantita),
    unita,
    categoriaId: testoDi(r.categoria_id),
    categoria: testoDi(r.categoria) ?? '',
    visibile: r.visibile === true,
    versione,
  };
}

/** Nell'ordine della vetrina. I file che nessuna riga indica (da più di un'ora) si cancellano qui. */
export async function leggiVetrina(client: ClientSupabase): Promise<ProdottoSalone[]> {
  const { data, error } = await client.rpc('salone_vetrina');
  if (error) throw error;
  const r = oggetto(data);
  if (!r || !Array.isArray(r.prodotti)) throw new Error('Vetrina illeggibile');
  const orfani = Array.isArray(r.orfani)
    ? r.orfani.filter((o): o is string => typeof o === 'string' && o.startsWith('prodotti/'))
    : [];
  if (orfani.length > 0) void cancellaFoto(client, orfani);
  return r.prodotti.flatMap((p) => daRigaProdotto(p) ?? []);
}

// ---------------------------------------------------------------------------------------------
// Salvare, ordinare e togliere

export type DatiProdotto = {
  nome: string;
  descrizione: string;
  prezzoCentesimi: number;
  quantita: number | null;
  unita: Unita;
  categoriaId: string;
  visibile: boolean;
};

type FotoSalvata = { foto: string; larghezza: number; altezza: number };
const nullo = <T>() => null as unknown as T;

/** Salva la riga; se la foto è cambiata, il file di quella vecchia si cancella subito dopo. */
async function salvaProdotto(
  client: ClientSupabase,
  dati: DatiProdotto,
  foto: FotoSalvata,
  riga: { richiesta: string } | { prodotto: ProdottoSalone },
): Promise<ProdottoSalone> {
  const nuovo = 'richiesta' in riga;
  const manda = async (segnale: AbortSignal) => {
    const { data, error } = await client
      .rpc('salva_prodotto', {
        prodotto: nuovo ? nullo<string>() : riga.prodotto.id,
        foto: foto.foto,
        larghezza: foto.larghezza,
        altezza: foto.altezza,
        nome: dati.nome,
        descrizione: dati.descrizione,
        prezzo_centesimi: dati.prezzoCentesimi,
        quantita: dati.quantita ?? nullo<number>(),
        unita: dati.unita,
        categoria: dati.categoriaId,
        visibile: dati.visibile,
        ...(nuovo ? { richiesta: riga.richiesta } : { versione: riga.prodotto.versione }),
      })
      .abortSignal(segnale);
    if (error) throw error;
    return data;
  };
  // Una modifica non si ripete da sola: se la prima era arrivata, la versione non è più quella.
  const data = nuovo
    ? await insisti(manda, (errore) => !rifiutoCerto(errore))
    : await entro(secondiInvio, manda);
  const salvato = daRigaProdotto(data);
  if (!salvato) throw new Error('Prodotto salvato senza risposta');
  const vecchia = testoDi(oggetto(data)?.file_da_togliere);
  if (vecchia) void cancellaFoto(client, vecchia);
  return salvato;
}

const pulito = (testo: string) => testo.trim().replace(/\s+/g, ' ');

const uguali = (p: ProdottoSalone, d: DatiProdotto) =>
  p.nome === pulito(d.nome) &&
  p.descrizione === pulito(d.descrizione) &&
  p.prezzoCentesimi === d.prezzoCentesimi &&
  p.quantita === d.quantita &&
  p.unita === d.unita &&
  p.categoriaId === d.categoriaId &&
  p.visibile === d.visibile;

export type FotoNuova = { invio: InvioFoto; foto: FotoScelta; richiesta: string };

/**
 * Un prodotto nuovo (`gia` null, con la sua foto) o cambiato (con un'altra foto o senza). Per uno
 * nuovo `richiesta` resta la stessa a ogni tentativo: se la risposta si era persa il server ridà
 * quello già salvato, e se intanto si era cambiato qualcosa si aggiorna quello.
 */
export async function mandaProdotto(
  client: ClientSupabase,
  dati: DatiProdotto,
  gia: ProdottoSalone | null,
  nuova: FotoNuova | null,
): Promise<ProdottoSalone> {
  if (!nuova) {
    if (!gia) throw new Error('Un prodotto nuovo ha sempre una foto');
    return salvaProdotto(client, dati, gia, { prodotto: gia });
  }
  const { invio, richiesta } = nuova;
  const { larghezza, altezza } = nuova.foto;
  const salva = (foto: string) =>
    salvaProdotto(
      client,
      dati,
      { foto, larghezza, altezza },
      gia ? { prodotto: gia } : { richiesta },
    );
  let file: string | null = null;
  invio.trattieni(true);
  try {
    file = await invio.arrivata();
    let salvato: ProdottoSalone;
    try {
      salvato = await salva(file);
    } catch (errore) {
      if ((errore as { hint?: unknown }).hint !== 'file_mancante') throw errore;
      file = await invio.daCapo();
      salvato = await salva(file);
    }
    invio.salvata(salvato.foto);
    if (gia || uguali(salvato, dati)) return salvato;
    return await salvaProdotto(client, dati, salvato, { prodotto: salvato });
  } catch (errore) {
    if (rifiutoCerto(errore) || invio.stato() === 'fallito') invio.trattieni(false);
    // La riga potrebbe indicare già questo file: da qui in poi non si cancella più dall'app. Se
    // invece non era arrivata, lo toglie la pulizia degli orfani.
    else if (gia && file !== null) invio.salvata(file);
    throw errore;
  }
}

export async function togliProdotto(
  client: ClientSupabase,
  prodotto: Pick<ProdottoSalone, 'id' | 'foto'>,
): Promise<void> {
  const data = await insisti(
    async (segnale) => {
      const esito = await client
        .rpc('togli_prodotto', { prodotto: prodotto.id })
        .abortSignal(segnale);
      if (esito.error) throw esito.error;
      return esito.data;
    },
    (errore) => !rifiutoCerto(errore),
  );
  const file = oggetto(data)?.file;
  const detti = Array.isArray(file) ? file.filter((f) => typeof f === 'string') : [];
  // Anche la foto che l'app conosce già: se la prima risposta si è persa, la seconda è vuota.
  void cancellaFoto(client, [...new Set([...detti, prodotto.foto])]);
}

export function ordinaProdotti(client: ClientSupabase, ids: readonly string[]): Promise<void> {
  return insisti(
    async (segnale) => {
      const { error } = await client.rpc('ordina_prodotti', { ids: [...ids] }).abortSignal(segnale);
      if (error) throw error;
    },
    (errore) => !rifiutoCerto(errore),
  );
}

// ---------------------------------------------------------------------------------------------
// Con TanStack Query

export function useVetrinaSalone() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviGestionale.vetrina(idUtente ?? ''),
    queryFn: () => leggiContenuti(client, idUtente as string, () => leggiVetrina(supabase())),
    enabled: idUtente !== null,
    // Un minuto: chi torna dal modulo ritrova l'elenco già aggiornato dalla cache.
    staleTime: 60_000,
    retry: riprovaSeServe,
  });
}

function dopoLaScrittura(
  client: QueryClient,
  idUtente: string | null,
  errore: unknown,
  aggiorna: (prodotti: ProdottoSalone[]) => ProdottoSalone[],
) {
  rileggiPubblici(client);
  if (!idUtente) return;
  // Quanti prodotti ha ogni reparto.
  void client.invalidateQueries({ queryKey: chiaviGestionale.categorie(idUtente) });
  const queryKey = chiaviGestionale.vetrina(idUtente);
  if (errore === null) {
    client.setQueryData<ProdottoSalone[]>(queryKey, (p) => (p ? aggiorna(p) : p));
    return;
  }
  ruoloSeServe(client, idUtente, errore);
  // Un campo da correggere non dice niente sull'elenco; tutto il resto sì (forse è arrivato).
  if (erroreContenuto(errore).azione !== 'campo') void client.invalidateQueries({ queryKey });
}

/** Il prodotto salvato al suo posto: uno nuovo va in fondo, come nel database. */
export function conProdotto(prodotti: ProdottoSalone[], salvato: ProdottoSalone): ProdottoSalone[] {
  return prodotti.some((p) => p.id === salvato.id)
    ? prodotti.map((p) => (p.id === salvato.id ? salvato : p))
    : [...prodotti, salvato];
}

export function useSalvaProdotto() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: async (p: {
      dati: DatiProdotto;
      gia: ProdottoSalone | null;
      nuova: FotoNuova | null;
    }) => {
      controllaRete();
      return mandaProdotto(supabase(), p.dati, p.gia, p.nuova);
    },
    onSettled: (salvato, errore) =>
      dopoLaScrittura(client, idUtente, errore, (p) => (salvato ? conProdotto(p, salvato) : p)),
  });
}

export function useTogliProdotto() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: async (prodotto: ProdottoSalone) => {
      controllaRete();
      return togliProdotto(supabase(), prodotto);
    },
    onSettled: (_r, errore, { id }) =>
      dopoLaScrittura(client, idUtente, errore, (prodotti) => prodotti.filter((p) => p.id !== id)),
  });
}

/** Si chiude dopo la rilettura, come vuole `useOrdineScelto`. */
export function useOrdinaProdotti() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: async (ids: readonly string[]) => {
      controllaRete();
      return ordinaProdotti(supabase(), ids);
    },
    onSettled: async (_r, errore) => {
      rileggiPubblici(client);
      if (!idUtente) return;
      if (errore !== null) ruoloSeServe(client, idUtente, errore);
      await client.invalidateQueries({ queryKey: chiaviGestionale.vetrina(idUtente) });
    },
  });
}

// ---------------------------------------------------------------------------------------------
// Testi e numeri scritti a mano

/**
 * Quanto contiene, scritto a mano: "100", "75,5", "1.000". `null` se non è un numero, è zero o
 * supera il massimo del database.
 */
export function leggiQuantita(testo: string): number | null {
  const spogliato = testo.replace(/\s/g, '');
  const pulita = /^\d{1,3}(\.\d{3})+(,\d*)?$/.test(spogliato)
    ? spogliato.replace(/\./g, '')
    : spogliato;
  if (!/^\d{1,7}([.,]\d{0,2})?$/.test(pulita)) return null;
  const numero = Number(pulita.replace(',', '.'));
  return numero > 0 && numero <= limitiProdotto.quantita ? numero : null;
}

export function testoTotaleProdotti(quanti: number): string {
  return quanti === 1 ? '1 prodotto' : `${quanti} prodotti`;
}

/** "Cera opaca, 14 €, Capelli, nascosto": lo screen reader non vede la foto. */
export function descrizioneProdotto(p: ProdottoSalone): string {
  return [p.nome, prezzoInEuro(p.prezzoCentesimi), p.categoria, p.visibile ? null : 'nascosto']
    .filter(Boolean)
    .join(', ');
}
