// La carta fedeltà del salone dal gestionale (`/salone/carta`, migrazione 0066): quanti timbri, che
// sconto e per cosa, entro quanti giorni si corregge una giornata e a che ora ricordarla. Si legge
// con le altre impostazioni (impostazioni.ts) e si salva tutta insieme con `salva_carta_fedelta`:
// abbassando i timbri il server fa nascere subito i premi di chi ci arriva. I limiti sono quelli del
// database, che resta il giudice.
import { useQuery } from '@tanstack/react-query';

import { riprovaSeServe } from '@/lib/appuntamenti';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { chiaviGestionale } from './chiavi';
import { intero, oraDelGiorno, rigaPulita, type EsitoValidazione } from './valori-salone';

export const limitiCarta = {
  timbri: { min: 4, max: 12 },
  sconto: { min: 5, max: 50 },
  giorniConferma: { min: 1, max: 30 },
  premio: { min: 3, max: 80 },
} as const;

export type ValoriCarta = {
  timbri: number;
  sconto: number;
  premio: string;
  giorniConferma: number;
  /** "19:30", ora locale del salone. */
  oraPromemoria: string;
};
export type CampoCarta = keyof ValoriCarta;
export type CartaGrezza = Record<CampoCarta, string>;

export function grezziCarta(c: ValoriCarta): CartaGrezza {
  return {
    timbri: String(c.timbri),
    sconto: String(c.sconto),
    premio: c.premio,
    giorniConferma: String(c.giorniConferma),
    oraPromemoria: c.oraPromemoria,
  };
}

/** Ogni campo da solo: il valore, o `null` se il database lo rifiuterebbe. */
export function leggiCampiCarta(g: CartaGrezza): { [C in CampoCarta]: ValoriCarta[C] | null } {
  const tra = (nome: 'timbri' | 'sconto' | 'giorniConferma') => {
    const n = intero(g[nome]);
    const { min, max } = limitiCarta[nome];
    return n !== null && n >= min && n <= max ? n : null;
  };
  const premio = rigaPulita(g.premio);
  // Il database conta i caratteri, non le unità di JavaScript: un'emoji ne vale una.
  const lungo = premio === null ? 0 : [...premio].length;
  return {
    timbri: tra('timbri'),
    sconto: tra('sconto'),
    premio: lungo >= limitiCarta.premio.min && lungo <= limitiCarta.premio.max ? premio : null,
    giorniConferma: tra('giorniConferma'),
    oraPromemoria: oraDelGiorno(g.oraPromemoria),
  };
}

const erroriCarta: Record<CampoCarta, string> = {
  timbri: `Un numero da ${limitiCarta.timbri.min} a ${limitiCarta.timbri.max}.`,
  sconto: `Un numero da ${limitiCarta.sconto.min} a ${limitiCarta.sconto.max}.`,
  premio: `Scrivi su cosa vale lo sconto, da ${limitiCarta.premio.min} a ${limitiCarta.premio.max} caratteri.`,
  giorniConferma: `Un numero da ${limitiCarta.giorniConferma.min} a ${limitiCarta.giorniConferma.max}.`,
  oraPromemoria: 'Un’ora del giorno, per esempio 19:30.',
};

export function validaCarta(g: CartaGrezza): EsitoValidazione<ValoriCarta, CampoCarta> {
  const letti = leggiCampiCarta(g);
  const errori: Partial<Record<CampoCarta, string>> = {};
  for (const campo of Object.keys(letti) as CampoCarta[]) {
    if (letti[campo] === null) errori[campo] = erroriCarta[campo];
  }
  return Object.keys(errori).length > 0
    ? { valori: null, errori }
    : { valori: letti as ValoriCarta, errori: null };
}

/** Quello che la carta mostra mentre si scrive: un campo a metà tiene il valore salvato. */
export function cartaDaMostrare(g: CartaGrezza, salvata: ValoriCarta) {
  const letti = leggiCampiCarta(g);
  return {
    timbri: letti.timbri ?? salvata.timbri,
    sconto: letti.sconto ?? salvata.sconto,
    premio: letti.premio ?? salvata.premio,
  };
}

/** Quanti premi sono nati e quanti timbri si sono persi davvero, abbassando i timbri. */
export type EsitoCarta = { nati: number; persi: number };

/** `null`: salvata, ma l'esito non si legge (non è un errore, la carta è già cambiata). */
export async function salvaCarta(
  client: ClientSupabase,
  versione: string,
  c: ValoriCarta,
): Promise<EsitoCarta | null> {
  const { data, error } = await client.rpc('salva_carta_fedelta', {
    timbri: c.timbri,
    sconto_percento: c.sconto,
    premio_testo: c.premio,
    giorni_conferma: c.giorniConferma,
    ora_promemoria: c.oraPromemoria,
    versione,
  });
  if (error) throw error;
  const { premi_nati: nati, timbri_persi: persi } = (data ?? {}) as Record<string, unknown>;
  return typeof nati === 'number' && typeof persi === 'number' ? { nati, persi } : null;
}

// --- Cosa succede abbassando i timbri ---------------------------------------------------------

export type AnteprimaCarta = { conApp: number; senzaApp: number; persi: number };

export async function leggiAnteprimaCarta(
  client: ClientSupabase,
  timbri: number,
): Promise<AnteprimaCarta> {
  const { data, error } = await client.rpc('anteprima_carta_fedelta', { timbri });
  if (error) throw error;
  const o = (data ?? {}) as Record<string, unknown>;
  const conta = (v: unknown) => {
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0)
      throw new Error('anteprima della carta illeggibile');
    return v;
  };
  return { conApp: conta(o.con_app), senzaApp: conta(o.senza_app), persi: conta(o.timbri_persi) };
}

/**
 * Chi avrebbe subito il premio con `timbri`; `null` non chiede niente. Il numero sta nella chiave:
 * una risposta lenta arrivata dopo un altro numero non si mostra mai al posto di quella giusta.
 */
export function useAnteprimaCarta(timbri: number | null) {
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviGestionale.anteprimaCarta(idUtente ?? '', timbri ?? 0),
    queryFn: () => leggiAnteprimaCarta(supabase(), timbri as number),
    enabled: idUtente !== null && timbri !== null,
    staleTime: 0,
    retry: riprovaSeServe,
  });
}

const una = (n: number, singolare: string, plurale: string) =>
  n === 1 ? `1 ${singolare}` : `${n} ${plurale}`;

/** "14 clienti hanno già abbastanza timbri e ricevono subito il premio. 9 timbri in più…" */
export function testoAnteprimaCarta({ conApp, senzaApp, persi }: AnteprimaCarta): string {
  const premi = conApp + senzaApp;
  if (premi === 0) return 'Nessun cliente ha già abbastanza timbri: nessuno sconto nasce subito.';
  const frasi = [
    una(
      premi,
      'cliente ha già abbastanza timbri e riceve subito lo sconto.',
      'clienti hanno già abbastanza timbri e ricevono subito lo sconto.',
    ),
  ];
  if (persi > 0) frasi.push(una(persi, 'timbro in più si perde.', 'timbri in più si perdono.'));
  if (senzaApp > 0)
    frasi.push(
      una(
        senzaApp,
        'non ha l’app e non riceve la notifica: diglielo tu.',
        'non hanno l’app e non ricevono la notifica: diglielo tu.',
      ),
    );
  return frasi.join(' ');
}

/**
 * Dopo il salvataggio: cosa è successo davvero, se non è quello che la persona ha confermato (il
 * conto mancava, o nel frattempo qualcuno ha preso un timbro). Altrimenti `null`.
 */
export function testoEsitoCarta(
  esito: EsitoCarta | null,
  confermato: AnteprimaCarta | undefined,
): string | null {
  if (!esito) return null;
  const { nati, persi } = esito;
  const attesi = confermato ?? { conApp: 0, senzaApp: 0, persi: 0 };
  if (nati === attesi.conApp + attesi.senzaApp && persi === attesi.persi) return null;
  const premi =
    nati === 0
      ? 'nessun cliente ha ricevuto lo sconto.'
      : una(nati, 'cliente ha ricevuto lo sconto.', 'clienti hanno ricevuto lo sconto.');
  const timbri = persi > 0 ? ` ${una(persi, 'timbro si è perso.', 'timbri si sono persi.')}` : '';
  return `Carta cambiata: ${premi}${timbri}`;
}
