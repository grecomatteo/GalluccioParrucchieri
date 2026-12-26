// Quello che lavori e prodotti hanno in comune nel gestionale (migrazioni 0081 e 0082): le categorie
// (tipi di taglio e reparti), gli errori delle funzioni e il viaggio della foto verso il bucket.
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { riprovaSeServe } from '@/lib/appuntamenti';
import { chiaviRuolo } from '@/lib/ruolo';
import { chiaveContenuti } from '@/lib/salone/chiavi-contenuti';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { chiaviGestionale } from './chiavi';
import { erroreDelSalone, rifiutoLocale } from './errori';
import { cancellaFoto, caricaFoto, type CartellaFoto, type FotoScelta } from './file-foto';
import { segnaEsitoLettura, soloLettura } from './operazioni';

// ---------------------------------------------------------------------------------------------
// Categorie

/** `lavori`: i tipi di taglio. `vetrina`: i reparti. */
export type Ambito = 'lavori' | 'vetrina';

export type Categoria = {
  id: string;
  nome: string;
  attiva: boolean;
  /** Com'è arrivata dal database, microsecondi compresi: torna indietro uguale quando si salva. */
  versione: string;
  /** Quanti lavori o prodotti la usano: con almeno uno non si elimina, si spegne. */
  usata: number;
};

export type Categorie = Record<Ambito, Categoria[]>;

type Riga = Record<string, unknown>;
export const oggetto = (v: unknown): Riga | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Riga) : null;
export const testoDi = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
export const numeroDi = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

function daRigaCategoria(v: unknown): Categoria[] {
  const r = oggetto(v);
  const id = testoDi(r?.id);
  const nome = testoDi(r?.nome);
  const versione = testoDi(r?.versione);
  if (!r || !id || !nome || !versione) return [];
  return [{ id, nome, versione, attiva: r.attiva === true, usata: numeroDi(r.usata) ?? 0 }];
}

export async function leggiCategorie(client: ClientSupabase): Promise<Categorie> {
  const { data, error } = await client.rpc('salone_categorie');
  if (error) throw error;
  const r = oggetto(data);
  const elenco = (v: unknown) => (Array.isArray(v) ? v.flatMap(daRigaCategoria) : []);
  return { lavori: elenco(r?.lavori), vetrina: elenco(r?.vetrina) };
}

/** Le voci da mostrare in un modulo: quelle accese, più quella già scelta anche se è spenta. */
export function categorieSceglibili(
  categorie: readonly Categoria[],
  gia: string | null,
): Categoria[] {
  return categorie.filter((c) => c.attiva || c.id === gia);
}

// ---------------------------------------------------------------------------------------------
// Errori

export type CampoContenuto =
  'permesso' | 'foto' | 'categoria' | 'barbiere' | 'nome' | 'descrizione' | 'prezzo' | 'quantita';

/**
 * Cosa fa il modulo dopo un errore:
 * - `campo`: il testo va sotto il campo;
 * - `ricarica`: qualcun altro l'ha cambiato: si rilegge e si mostra com'è adesso;
 * - `sparito`: non c'è più;
 * - `avviso`: si dice e basta;
 * - `incerto`: non si sa se è arrivato; ripetere lo stesso invio non fa danni.
 */
export type ErroreContenuto =
  | { azione: 'campo'; campo: CampoContenuto; testo: string }
  | { azione: 'ricarica' | 'sparito' | 'avviso' | 'incerto'; testo: string };

const fotoRifiutata = 'Questa foto non si può usare: scegline un’altra.';

const perCodice: Record<string, ErroreContenuto> = {
  permesso_mancante: {
    azione: 'campo',
    campo: 'permesso',
    testo: 'Scegli se nella foto si riconosce qualcuno.',
  },
  file_non_valido: { azione: 'campo', campo: 'foto', testo: fotoRifiutata },
  misure_non_valide: { azione: 'campo', campo: 'foto', testo: fotoRifiutata },
  file_mancante: {
    azione: 'campo',
    campo: 'foto',
    testo: 'La foto non è arrivata: tocca di nuovo per rimandarla.',
  },
  foto_non_letta: {
    azione: 'campo',
    campo: 'foto',
    testo: 'La foto non si apre più: sceglila di nuovo.',
  },
  categoria_non_valida: {
    azione: 'campo',
    campo: 'categoria',
    testo: 'Questa voce non si può più scegliere: prendine un’altra.',
  },
  barbiere_non_valido: {
    azione: 'campo',
    campo: 'barbiere',
    testo: 'Questo barbiere non lavora più in salone: scegline un altro.',
  },
  troppi_lavori: {
    azione: 'avviso',
    testo: 'Il salone ha già 500 foto, il massimo. Togline qualcuna e riprova.',
  },
  nome_non_valido: {
    azione: 'campo',
    campo: 'nome',
    testo: 'Questo nome non va: controlla le lettere e la lunghezza.',
  },
  descrizione_non_valida: {
    azione: 'campo',
    campo: 'descrizione',
    testo: 'La descrizione è al massimo di 140 caratteri, senza simboli strani.',
  },
  prezzo_non_valido: {
    azione: 'campo',
    campo: 'prezzo',
    testo: 'Il prezzo va da 0,01 a 999,99 €.',
  },
  quantita_non_valida: {
    azione: 'campo',
    campo: 'quantita',
    testo: 'Scrivi quanto contiene, oppure scegli "A pezzo".',
  },
  troppi_prodotti: {
    azione: 'avviso',
    testo: 'In vetrina ci sono già 100 prodotti, il massimo. Togline qualcuno e riprova.',
  },
  nome_doppio: { azione: 'campo', campo: 'nome', testo: 'C’è già una voce con questo nome.' },
  troppe_categorie: {
    azione: 'avviso',
    testo: 'Sono già 30, il massimo. Eliminane una vuota, o rinominane una.',
  },
  categoria_usata: {
    azione: 'ricarica',
    testo: 'Intanto qualcuno l’ha usata: non si può più eliminare, ma si può spegnere.',
  },
  elenco_cambiato: {
    azione: 'ricarica',
    testo: 'L’elenco è cambiato intanto. Adesso vedi quello nuovo: rimettilo in ordine da lì.',
  },
  contenuto_cambiato: {
    azione: 'ricarica',
    testo:
      'Qualcuno l’ha cambiato intanto. Adesso vedi i valori nuovi: controlla e, se serve, riprova.',
  },
  non_trovato: { azione: 'sparito', testo: 'Non c’è più: l’ha tolto qualcun altro.' },
};

export const testoSenzaReteContenuti =
  'Senza rete si può solo guardare. Le modifiche si fanno quando torna la connessione.';

/** Un rifiuto sicuro del server o dell'app: non è cambiato niente. */
export function rifiutoCerto(errore: unknown): boolean {
  const { code } = (errore ?? {}) as { code?: unknown };
  return ['P0001', '42501', 'PGRST301', 'PGRST303', 'senza_rete'].includes(String(code));
}

export function erroreContenuto(errore: unknown): ErroreContenuto {
  const e = (errore ?? {}) as { code?: unknown; hint?: unknown };
  const noto = e.code === 'P0001' && typeof e.hint === 'string' ? perCodice[e.hint] : undefined;
  if (noto) return noto;
  if (e.code === 'senza_rete') return { azione: 'avviso', testo: testoSenzaReteContenuti };
  const generico = erroreDelSalone(errore);
  if (generico.azione === 'ruolo' || generico.azione === 'accesso') {
    return { azione: 'avviso', testo: `${generico.titolo}. ${generico.testo}` };
  }
  return {
    azione: 'incerto',
    testo:
      'La connessione si è interrotta. Tocca di nuovo: se era già arrivato, non viene fatto due volte.',
  };
}

// ---------------------------------------------------------------------------------------------
// Il viaggio della foto

export type StatoInvio = 'fermo' | 'in_corso' | 'arrivata' | 'fallito';

/**
 * Una foto che sale mentre si compila il resto del modulo. Tiene il conto del file: quello di una
 * foto cambiata, o di un modulo lasciato a metà, si cancella; quello che una riga del database
 * indica già (o potrebbe indicare, se la risposta si è persa) non si tocca. Quello che sfugge
 * (app chiusa di colpo) lo toglie la pulizia dei file orfani all'apertura dell'elenco.
 */
export class InvioFoto {
  private foto: FotoScelta | null = null;
  private invio: Promise<string> | null = null;
  private percorso: string | null = null;
  private trattenuto = false;
  private chiuso = false;
  private statoAdesso: StatoInvio = 'fermo';
  private readonly ascoltatori = new Set<() => void>();

  constructor(
    private readonly client: () => ClientSupabase,
    private readonly cartella: CartellaFoto,
  ) {}

  readonly stato = (): StatoInvio => this.statoAdesso;

  readonly iscrivi = (ascolta: () => void) => {
    this.ascoltatori.add(ascolta);
    return () => {
      this.ascoltatori.delete(ascolta);
    };
  };

  private segna(stato: StatoInvio) {
    this.statoAdesso = stato;
    for (const a of this.ascoltatori) a();
  }

  /**
   * Un'altra foto: il file di quella di prima si cancella. Non parte ancora. A modulo chiuso non fa
   * niente: chi esce mentre la foto si prepara non deve lasciarne una sul server.
   */
  scegli(foto: FotoScelta) {
    if (this.chiuso) return;
    this.scarta();
    this.foto = foto;
    this.segna('fermo');
  }

  /** Il file di questa foto. Se non è ancora partita, o si era fermata, parte adesso. */
  arrivata(): Promise<string> {
    if (this.invio) return this.invio;
    const { foto } = this;
    if (!foto) return Promise.reject(rifiutoLocale('foto_non_letta', 'Nessuna foto'));
    const invio: Promise<string> = caricaFoto(this.client(), this.cartella, foto).then(
      (percorso) => {
        if (this.invio !== invio) {
          // Nel frattempo si è scelta un'altra foto, o il modulo si è chiuso.
          void cancellaFoto(this.client(), percorso);
          return percorso;
        }
        this.percorso = percorso;
        this.segna('arrivata');
        return percorso;
      },
      (errore: unknown) => {
        if (this.invio === invio) {
          this.invio = null;
          this.segna('fallito');
        }
        throw errore;
      },
    );
    this.invio = invio;
    this.segna('in_corso');
    return invio;
  }

  /** Comincia a caricare senza aspettare; un errore lo dice lo stato. */
  parti() {
    if (this.chiuso) return;
    this.arrivata().catch(() => {});
  }

  /** Il server non trova più il file (oltre 55 minuti fa): si rimanda con un nome nuovo. */
  daCapo(): Promise<string> {
    const { foto } = this;
    this.scarta();
    this.foto = foto;
    return this.arrivata();
  }

  /** Da quando si manda la riga finché non si sa com'è finita: il file non si cancella. */
  trattieni(si: boolean) {
    this.trattenuto = si;
    if (!si && this.chiuso) this.scarta();
  }

  /**
   * La riga c'è e indica `file`: da qui in poi è suo e non si cancella più. Resta la risposta di
   * `arrivata()`, se manca ancora un pezzo del salvataggio e si riprova.
   */
  salvata(file: string) {
    const { percorso } = this;
    this.percorso = null;
    this.invio = Promise.resolve(file);
    this.trattenuto = false;
    if (percorso && percorso !== file) void cancellaFoto(this.client(), percorso);
  }

  apri() {
    this.chiuso = false;
  }

  /** Il modulo si chiude: un file rimasto a metà si cancella subito. */
  chiudi() {
    this.chiuso = true;
    if (!this.trattenuto) this.scarta();
  }

  private scarta() {
    const { percorso } = this;
    this.percorso = null;
    this.invio = null;
    this.foto = null;
    if (percorso) void cancellaFoto(this.client(), percorso);
  }
}

export function useInvioFoto(cartella: CartellaFoto) {
  const [invio] = useState(() => new InvioFoto(supabase, cartella));
  const stato = useSyncExternalStore(invio.iscrivi, invio.stato, invio.stato);
  useEffect(() => {
    invio.apri();
    return () => invio.chiudi();
  }, [invio]);
  return { invio, stato };
}

// ---------------------------------------------------------------------------------------------
// Con TanStack Query

/** Una lettura del gestionale: dice se la rete c'è e fa rileggere il ruolo se è stato tolto. */
export async function leggiContenuti<T>(
  client: QueryClient,
  idUtente: string,
  leggi: () => Promise<T>,
): Promise<T> {
  try {
    const dati = await leggi();
    segnaEsitoLettura(null);
    return dati;
  } catch (errore) {
    segnaEsitoLettura(errore);
    ruoloSeServe(client, idUtente, errore);
    throw errore;
  }
}

export function ruoloSeServe(client: QueryClient, idUtente: string, errore: unknown) {
  if ((errore as { code?: unknown } | null)?.code === '42501') {
    void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
  }
}

/** Dopo una scrittura riuscita (o forse riuscita) i clienti devono vedere i contenuti nuovi. */
export function rileggiPubblici(client: QueryClient) {
  void client.invalidateQueries({ queryKey: chiaveContenuti });
}

/** Senza rete nessuna scrittura in coda. */
export function controllaRete() {
  if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
}

export function useCategorie() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviGestionale.categorie(idUtente ?? ''),
    queryFn: () => leggiContenuti(client, idUtente as string, () => leggiCategorie(supabase())),
    enabled: idUtente !== null,
    staleTime: 0,
    retry: riprovaSeServe,
  });
}
