// Gli avvisi che il proprietario scrive a mano (migrazioni 0083 e 0084): a chi, quando, quanti li
// ricevono. Chi li riceve davvero lo decide il database all'invio; qui ci sono lettura, controlli
// prima di partire e parole. L'app riceve solo numeri, mai i nomi dei clienti.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { aggiungiGiorni, leggiData, testoData } from '@/components/mini-calendario/mese';
import { riprovaSeServe } from '@/lib/appuntamenti';
import { chiaviRuolo } from '@/lib/ruolo';
import { adessoServer } from '@/lib/orologio';
import { leggiIstante } from '@/lib/salone/appuntamento';
import { alleOra, nomeMese, partiNelFuso, siglaGiorno } from '@/lib/salone/fuso';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import type { AvvisiSalone } from './avvisi';
import { erroreTesto, limitiAvviso, testoDaSalvare, type AzioneAvviso } from './avvisi-testo';
import { chiaviGestionale } from './chiavi';
import { numeroDi, oggetto, testoDi } from './contenuti';
import { erroreDelSalone, rifiutoLocale } from './errori';
import { giornoNelSalone } from './giorni';
import { insisti } from './insisti';
import { istanteNelFuso } from './nuovo';
import { soloLettura } from './operazioni';
import { intero } from './valori-salone';

const statiAvviso = ['programmato', 'in_invio', 'inviato', 'annullato', 'non_inviato'] as const;
export type StatoAvvisoScritto = (typeof statiAvviso)[number];
export const gruppiAvviso = ['tutti', 'assenti', 'barbiere'] as const;
export type GruppoAvviso = (typeof gruppiAvviso)[number];

/** A chi va: le settimane solo per chi manca, il barbiere solo per i suoi clienti. */
export type AChi = { gruppo: GruppoAvviso; settimane: number | null; barbiere: string | null };

export type AvvisoScritto = {
  id: string;
  titolo: string;
  testo: string;
  azione: AzioneAvviso | null;
  email: boolean;
  aChi: AChi;
  nomeBarbiere: string | null;
  /** Com'è arrivato dal database: se non si cambia il momento, torna indietro uguale. */
  inviaIl: string;
  stato: StatoAvvisoScritto;
  inviati: number;
  saltati: number;
  conclusoIl: Date | null;
  versione: string;
};

export function daRigaScritto(v: unknown): AvvisoScritto | null {
  const r = oggetto(v);
  const id = testoDi(r?.id);
  const titolo = testoDi(r?.titolo);
  const testo = testoDi(r?.testo);
  const inviaIl = testoDi(r?.invia_il);
  const versione = testoDi(r?.versione);
  const stato = statiAvviso.find((s) => s === r?.stato);
  const gruppo = gruppiAvviso.find((g) => g === r?.a_chi);
  if (!r || !id || !titolo || !testo || !versione || !stato || !gruppo) return null;
  if (!inviaIl || !leggiIstante(inviaIl)) return null;
  return {
    id,
    titolo,
    testo,
    inviaIl,
    versione,
    stato,
    azione: r.azione === 'prenota' || r.azione === 'vetrina' ? r.azione : null,
    email: r.email === true,
    aChi: { gruppo, settimane: numeroDi(r.settimane), barbiere: testoDi(r.barbiere_id) || null },
    nomeBarbiere: testoDi(r.barbiere) || null,
    inviati: numeroDi(r.inviati) ?? 0,
    saltati: numeroDi(r.saltati) ?? 0,
    conclusoIl: leggiIstante(testoDi(r.concluso_il) ?? ''),
  };
}

const righe = (v: unknown): AvvisoScritto[] =>
  Array.isArray(v) ? v.flatMap((r) => daRigaScritto(r) ?? []) : [];
export const programmatiDa = righe;
export const conclusiDa = righe;

// --- Salvare, annullare, contare ----------------------------------------------------------------

export type DaSalvare = {
  id: string | null;
  titolo: string;
  testo: string;
  azione: AzioneAvviso | null;
  email: boolean;
  aChi: AChi;
  /** `null`: subito, cioè tra cinque minuti. */
  inviaIl: string | null;
  /** Per un avviso nuovo: lo stesso id a ogni tentativo, così non ne nascono due. */
  richiesta: string | null;
  versione: string | null;
};

// I tipi generati non conoscono gli argomenti vuoti.
const vuoto = null as never;

function rispostaAvviso(data: unknown): AvvisoScritto {
  const salvato = daRigaScritto(data);
  if (!salvato) throw new Error('avviso senza risposta');
  return salvato;
}

export async function salvaAvvisoScritto(
  client: ClientSupabase,
  a: DaSalvare,
  segnale?: AbortSignal,
): Promise<AvvisoScritto> {
  const chiamata = client.rpc('salva_avviso', {
    avviso: a.id ?? vuoto,
    titolo: a.titolo,
    testo: a.testo,
    azione: a.azione ?? vuoto,
    email: a.email,
    a_chi: a.aChi.gruppo,
    settimane: a.aChi.settimane ?? vuoto,
    barbiere: a.aChi.barbiere ?? vuoto,
    invia_il: a.inviaIl ?? vuoto,
    richiesta: a.richiesta ?? vuoto,
    versione: a.versione ?? vuoto,
  });
  const { data, error } = await (segnale ? chiamata.abortSignal(segnale) : chiamata);
  if (error) throw error;
  return rispostaAvviso(data);
}

export async function annullaAvvisoScritto(
  client: ClientSupabase,
  a: Pick<AvvisoScritto, 'id' | 'versione'>,
  segnale?: AbortSignal,
): Promise<AvvisoScritto> {
  const chiamata = client.rpc('annulla_avviso', { avviso: a.id, versione: a.versione });
  const { data, error } = await (segnale ? chiamata.abortSignal(segnale) : chiamata);
  if (error) throw error;
  return rispostaAvviso(data);
}

/**
 * Solo un rifiuto scritto nelle funzioni (o senza rete, prima di partire) è definitivo. Un errore
 * tecnico, anche con un codice (tempo scaduto, connessioni finite), non dice niente dei tentativi di prima.
 */
const esitoIgnoto = (errore: unknown) => {
  const codice = (errore as { code?: unknown } | null)?.code;
  return !(typeof codice === 'string' && ['P0001', '42501', 'senza_rete'].includes(codice));
};

/** L'elenco con l'avviso appena salvato al suo posto. */
function conAvviso(dati: AvvisiSalone, a: AvvisoScritto): AvvisiSalone {
  const altri = (elenco: AvvisoScritto[]) => elenco.filter((b) => b.id !== a.id);
  const programmati = altri(dati.programmati);
  const conclusi = altri(dati.conclusi);
  if (a.stato !== 'programmato' && a.stato !== 'in_invio') {
    return { ...dati, programmati, conclusi: [a, ...conclusi] };
  }
  const inOrdine = [...programmati, a].sort((x, y) => istante(x).getTime() - istante(y).getTime());
  return { ...dati, programmati: inOrdine, conclusi };
}

function useScrittura<P>(chiama: (p: P, segnale: AbortSignal) => Promise<AvvisoScritto>) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: (p: P) => {
      if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
      return insisti((segnale) => chiama(p, segnale), esitoIgnoto);
    },
    // L'elenco a cui si torna ha già l'avviso com'è adesso, senza aspettare la rilettura.
    onSuccess: (salvato) => {
      if (!idUtente) return;
      client.setQueryData<AvvisiSalone>(
        chiaviGestionale.avvisi(idUtente),
        (dati) => dati && conAvviso(dati, salvato),
      );
    },
    onSettled: (_r, errore) => {
      if (!idUtente) return;
      if ((errore as { code?: unknown } | null)?.code === '42501') {
        void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
      }
      void client.invalidateQueries({ queryKey: chiaviGestionale.avvisi(idUtente) });
    },
  });
}

/**
 * Programma un avviso o lo cambia. Una risposta persa si riprova da soli: un avviso nuovo porta il
 * suo id di richiesta, uno già salvato la versione, quindi due volte non si salva mai.
 */
export function useSalvaAvviso() {
  return useScrittura((a: DaSalvare, segnale) => salvaAvvisoScritto(supabase(), a, segnale));
}

/** Annulla un avviso programmato, o ferma uno in invio. Ripeterlo non è un errore. */
export function useAnnullaAvviso() {
  return useScrittura((a: Pick<AvvisoScritto, 'id' | 'versione'>, segnale) =>
    annullaAvvisoScritto(supabase(), a, segnale),
  );
}

export type ContoAvviso = {
  destinatari: number;
  conNotifica: number;
  soloEmail: number;
  emailInTempo: number;
  giaAlLimite: number;
  senzaConsenso: number;
};

export async function contaDestinatari(
  client: ClientSupabase,
  aChi: AChi,
  email: boolean,
  segnale?: AbortSignal,
): Promise<ContoAvviso> {
  const chiamata = client.rpc('anteprima_avviso', {
    a_chi: aChi.gruppo,
    settimane: aChi.settimane ?? vuoto,
    barbiere: aChi.barbiere ?? vuoto,
    email,
  });
  const { data, error } = await (segnale ? chiamata.abortSignal(segnale) : chiamata);
  if (error) throw error;
  const r = oggetto(data);
  const destinatari = numeroDi(r?.destinatari);
  if (!r || destinatari === null) throw new Error('conto illeggibile');
  return {
    destinatari,
    conNotifica: numeroDi(r.con_notifica) ?? 0,
    soloEmail: numeroDi(r.solo_email) ?? 0,
    emailInTempo: numeroDi(r.email_in_tempo) ?? 0,
    giaAlLimite: numeroDi(r.gia_al_limite) ?? 0,
    senzaConsenso: numeroDi(r.senza_consenso) ?? 0,
  };
}

const attesaConto = 300;

/**
 * Quanti riceverebbero l'avviso adesso. Si conta 300 ms dopo l'ultima modifica; una risposta di una
 * scelta superata si annulla.
 */
export function useAnteprimaAvviso(aChi: AChi | null, email: boolean) {
  const idUtente = useSessione().sessione?.user.id ?? null;
  const scelta = aChi ? JSON.stringify([aChi.gruppo, aChi.settimane, aChi.barbiere, email]) : '';
  const [ferma, setFerma] = useState(scelta);
  useEffect(() => {
    const t = setTimeout(() => setFerma(scelta), attesaConto);
    return () => clearTimeout(t);
  }, [scelta]);
  const conto = useQuery({
    queryKey: chiaviGestionale.anteprimaAvviso(idUtente ?? '', ferma),
    queryFn: ({ signal }) => {
      const [gruppo, settimane, barbiere, conEmail] = JSON.parse(ferma) as [
        GruppoAvviso,
        number | null,
        string | null,
        boolean,
      ];
      return contaDestinatari(supabase(), { gruppo, settimane, barbiere }, conEmail, signal);
    },
    enabled: idUtente !== null && ferma !== '',
    staleTime: 0,
    retry: riprovaSeServe,
  });
  return {
    /** Di questa scelta, o `undefined` mentre si conta. */
    conto: scelta === ferma ? conto.data : undefined,
    errore: scelta === ferma && conto.isError && !conto.isFetching,
    riprova: () => void conto.refetch(),
  };
}

// --- Quando -------------------------------------------------------------------------------------

/** "Subito" parte dopo cinque minuti: il tempo per ripensarci (0083). */
export const minutiPerRipensarci = 5;

/** `leggiIstante` taglia i microsecondi, che non tutti i motori leggono; la riga è già controllata. */
const istante = (a: Pick<AvvisoScritto, 'inviaIl'>) => leggiIstante(a.inviaIl) as Date;
export const quandoParte = istante;

/** Sta per partire: si mostra in cima all'elenco con "Annulla". */
export function staPerPartire(a: AvvisoScritto, adesso: Date): boolean {
  const mancano = istante(a).getTime() - adesso.getTime();
  return a.stato === 'programmato' && mancano <= (minutiPerRipensarci + 1) * 60_000;
}

/**
 * Tra quanto rileggere l'elenco: spesso mentre un avviso parte, ogni minuto se l'invio va per le
 * lunghe (le email aspettano il loro turno), altrimenti quando il prossimo sta per partire.
 */
export function ritmoAvvisi(dati: { programmati: AvvisoScritto[] }): number | false {
  const adesso = adessoServer();
  const minuto = 60_000;
  const attese = dati.programmati.map((a) => {
    const mancano = istante(a).getTime() - adesso.getTime();
    if (mancano < -10 * minuto) return minuto;
    if (a.stato === 'in_invio' || staPerPartire(a, adesso)) return 15_000;
    return Math.min(mancano - (minutiPerRipensarci + 1) * minuto, 60 * minuto) + 1000;
  });
  return attese.length > 0 ? Math.min(...attese) : false;
}

const oraDi = (d: Date, fuso: string) => {
  const p = partiNelFuso(d, fuso);
  return `${p.ore}:${String(p.minuti).padStart(2, '0')}`;
};

/** "alle 15:42", "all’1:00". */
export function alleOre(d: Date, fuso: string): string {
  const p = partiNelFuso(d, fuso);
  return alleOra(p.ore, p.minuti);
}

/** "Lun 21 dicembre", con l'anno se non è questo. */
export function giornoAvviso(d: Date, fuso: string, adesso: Date): string {
  const p = partiNelFuso(d, fuso);
  const testo = `${siglaGiorno(p.giornoSettimana)} ${p.giorno} ${nomeMese(p.mese)}`;
  return p.anno === partiNelFuso(adesso, fuso).anno ? testo : `${testo} ${p.anno}`;
}

/** "a tutti", "a chi manca da 5 settimane", "ai clienti di Luigi". */
export function testoGruppo(a: Pick<AvvisoScritto, 'aChi' | 'nomeBarbiere'>): string {
  switch (a.aChi.gruppo) {
    case 'tutti':
      return 'a tutti';
    case 'assenti':
      return `a chi manca da ${a.aChi.settimane ?? 0} settimane`;
    case 'barbiere':
      return a.nomeBarbiere ? `ai clienti di ${a.nomeBarbiere}` : 'ai clienti di un barbiere';
  }
}

export const quantiClienti = (n: number) => (n === 1 ? '1 cliente' : `${n} clienti`);

/** La riga sotto il titolo nell'elenco. */
export function testoRigaScritto(a: AvvisoScritto, fuso: string, adesso: Date): string {
  const quando = istante(a);
  if (a.stato === 'programmato') {
    return `${giornoAvviso(quando, fuso, adesso)}, ${oraDi(quando, fuso)}, ${testoGruppo(a)}`;
  }
  if (a.stato === 'in_invio') return `In invio · ${testoGruppo(a)}`;
  const giorno = giornoAvviso(a.conclusoIl ?? quando, fuso, adesso);
  if (a.stato === 'inviato') return `Inviato a ${quantiClienti(a.inviati)} · ${giorno}`;
  if (a.stato === 'non_inviato') return `Non inviato · ${giorno}`;
  return a.inviati > 0
    ? `Fermato dopo ${quantiClienti(a.inviati)} · ${giorno}`
    : `Annullato · ${giorno}`;
}

/** "180 con una notifica" */
const conUnaNotifica = (c: ContoAvviso) =>
  `${c.conNotifica === 0 ? 'nessuno' : c.conNotifica} con una notifica`;

const perEmail = (c: ContoAvviso) =>
  c.emailInTempo < c.soloEmail
    ? `${c.soloEmail} solo per email (ne partono in tempo ${c.emailInTempo})`
    : `${c.soloEmail} per email`;

/** Nella conferma prima di inviare: con che cosa arriva, comprese le email se sono accese. */
export const comeArriva = (c: ContoAvviso, email: boolean) => {
  const modi = [conUnaNotifica(c), email && c.soloEmail > 0 ? perEmail(c) : null];
  return `${modi.filter(Boolean).join(', ').replace(/^n/, 'N')}.`;
};

/** Quanti lo ricevono e come, in una frase; poi una frase per motivo di chi resta fuori. */
export function testoDestinatari(c: ContoAvviso, aChi: AChi, email: boolean, perCliente: number) {
  const uno = c.destinatari === 1;
  const nellApp = c.destinatari - c.conNotifica - (email ? c.soloEmail : 0);
  // Se lo ricevono tutti con una notifica, il numero basta.
  const modi = [
    c.conNotifica < c.destinatari ? conUnaNotifica(c) : null,
    email && c.soloEmail > 0 ? perEmail(c) : null,
    nellApp > 0 ? `${nellApp} solo aprendo l’app` : null,
  ].filter(Boolean);
  const frasi = [
    c.destinatari === 0
      ? 'Adesso non lo riceve nessuno: puoi programmarlo lo stesso, si conta di nuovo quando parte.'
      : `Adesso ${uno ? 'lo riceve' : 'lo ricevono'} ${quantiClienti(c.destinatari)}${modi.length > 0 ? `: ${modi.join(', ')}` : ''}.`,
  ];
  if (c.giaAlLimite > 0) {
    const quanti = perCliente === 1 ? 'un avviso' : `${perCliente} avvisi`;
    frasi.push(
      c.giaAlLimite === 1
        ? `1 ha già avuto ${quanti} in 30 giorni e lo salta.`
        : `${c.giaAlLimite} hanno già avuto ${quanti} in 30 giorni e lo saltano.`,
    );
  }
  if (c.senzaConsenso > 0) {
    const cosa = aChi.gruppo === 'tutti' ? 'le offerte' : 'questi avvisi';
    frasi.push(
      c.senzaConsenso === 1
        ? `1 non ha acceso ${cosa}.`
        : `${c.senzaConsenso} non hanno acceso ${cosa}.`,
    );
  }
  return frasi.join(' ');
}

/** Un numero basso, senza questa riga, sembrerebbe un errore. */
export const testoSecondoConsenso =
  'Solo chi ha accettato gli avvisi in base ai suoi appuntamenti, guardando gli ultimi 12 mesi.';

// --- Il modulo ----------------------------------------------------------------------------------

export type ValoriScritto = {
  titolo: string;
  testo: string;
  azione: AzioneAvviso | null;
  email: boolean;
  gruppo: GruppoAvviso;
  settimane: string;
  barbiere: string | null;
  subito: boolean;
  /** AAAA-MM-GG e minuti dalla mezzanotte, ora del salone. */
  giorno: string;
  ora: number;
};
export type CampoScrittoAvviso = 'titolo' | 'testo' | 'settimane' | 'barbiere' | 'quando';
export type ErroriScritto = Partial<Record<CampoScrittoAvviso, string>>;

/** Il giorno dopo sul calendario: sommando 24 ore si sbaglia nelle notti del cambio dell'ora. */
function giornoDopo(giorno: string): string {
  const data = leggiData(giorno);
  return data ? testoData(aggiungiGiorni(data, 1)) : '';
}

/** Questo momento, spostato avanti di cinque minuti se è più vicino, cade nell'orario degli avvisi? */
function inOrario(quando: Date, fuso: string, adesso: Date): boolean {
  const davvero = new Date(
    Math.max(quando.getTime(), adesso.getTime() + minutiPerRipensarci * 60_000),
  );
  const p = partiNelFuso(davvero, fuso);
  const ora = p.ore * 60 + p.minuti + (davvero.getTime() % 60_000) / 60_000;
  return ora >= limitiAvviso.ora.min && ora <= limitiAvviso.ora.max;
}

/** "Adesso" fuori orario non parte: il primo momento buono, o `null` se si può. */
export function primaMattina(
  adesso: Date,
  fuso: string,
): { giorno: string; ora: number; nome: string } | null {
  if (inOrario(adesso, fuso, adesso)) return null;
  const p = partiNelFuso(adesso, fuso);
  const oggi = giornoNelSalone(adesso, fuso) ?? '';
  const ora = limitiAvviso.ora.min;
  return p.ore * 60 + p.minuti < ora
    ? { giorno: oggi, ora, nome: 'Programma per le 9:00' }
    : { giorno: giornoDopo(oggi), ora, nome: 'Programma per domani alle 9:00' };
}

export function valoriScritto(a: AvvisoScritto | null, fuso: string, adesso: Date): ValoriScritto {
  if (a) {
    const p = partiNelFuso(istante(a), fuso);
    return {
      titolo: a.titolo,
      testo: a.testo,
      azione: a.azione,
      email: a.email,
      gruppo: a.aChi.gruppo,
      settimane: a.aChi.settimane === null ? '' : String(a.aChi.settimane),
      barbiere: a.aChi.barbiere,
      subito: false,
      giorno: giornoNelSalone(istante(a), fuso) ?? '',
      ora: p.ore * 60 + p.minuti,
    };
  }
  // Di partenza domani alle 10: niente parte per sbaglio appena aperto il modulo.
  const domani = giornoDopo(giornoNelSalone(adesso, fuso) ?? '');
  return {
    titolo: '',
    testo: '',
    azione: null,
    email: false,
    gruppo: 'tutti',
    settimane: '',
    barbiere: null,
    subito: false,
    giorno: domani,
    ora: 10 * 60,
  };
}

const testoSettimane = `Da ${limitiAvviso.settimaneAMano.min} a ${limitiAvviso.settimaneAMano.max} settimane.`;
const testoOrario = 'Gli avvisi partono tra le 9:00 e le 20:30.';

/** La scelta di "a chi", o `null` finché manca qualcosa. */
export function aChiDa(v: ValoriScritto): AChi | null {
  if (v.gruppo === 'tutti') return { gruppo: 'tutti', settimane: null, barbiere: null };
  if (v.gruppo === 'barbiere') {
    return v.barbiere ? { gruppo: 'barbiere', settimane: null, barbiere: v.barbiere } : null;
  }
  const n = intero(v.settimane);
  const { min, max } = limitiAvviso.settimaneAMano;
  return n !== null && n >= min && n <= max
    ? { gruppo: 'assenti', settimane: n, barbiere: null }
    : null;
}

export function validaScritto(
  base: AvvisoScritto | null,
  v: ValoriScritto,
  fuso: string,
  adesso: Date,
  richiesta: string,
): { dati: DaSalvare; errori: null } | { dati: null; errori: ErroriScritto } {
  const errori: ErroriScritto = {};
  const titolo = erroreTesto(v.titolo, 'titolo');
  if (titolo) errori.titolo = titolo;
  const testo = erroreTesto(v.testo, 'testo');
  if (testo) errori.testo = testo;
  const aChi = aChiDa(v);
  if (!aChi) {
    if (v.gruppo === 'assenti') errori.settimane = testoSettimane;
    else errori.barbiere = 'Scegli di quale barbiere.';
  }
  const partenza = base ? valoriScritto(base, fuso, adesso) : null;
  let inviaIl: string | null = null;
  const { min, max } = limitiAvviso.ora;
  if (v.subito) {
    if (!inOrario(adesso, fuso, adesso))
      errori.quando = `A quest’ora no: ${testoOrario.toLowerCase()}`;
  } else if (partenza && base && partenza.giorno === v.giorno && partenza.ora === v.ora) {
    // Momento non toccato: torna quello di prima, secondi compresi.
    inviaIl = base.inviaIl;
    if (!inOrario(istante(base), fuso, adesso)) {
      errori.quando = 'È troppo tardi per cambiarlo: puoi solo annullarlo.';
    }
  } else {
    const quando = istanteNelFuso(v.giorno, v.ora, fuso);
    if (v.ora < min || v.ora > max || !quando) errori.quando = testoOrario;
    else if (quando <= adesso) errori.quando = 'Quel momento è già passato: scegline un altro.';
    else if (!inOrario(quando, fuso, adesso)) errori.quando = 'Per oggi è troppo tardi.';
    else inviaIl = quando.toISOString();
  }
  if (!aChi || Object.keys(errori).length > 0) return { dati: null, errori };
  return {
    dati: {
      id: base?.id ?? null,
      titolo: testoDaSalvare(v.titolo),
      testo: testoDaSalvare(v.testo),
      azione: v.azione,
      email: v.email,
      aChi,
      inviaIl,
      richiesta: base ? null : richiesta,
      versione: base?.versione ?? null,
    },
    errori: null,
  };
}

/** Quello che è nel database è già quello che si voleva salvare: la risposta si era persa. */
export function giaSalvato(a: AvvisoScritto, d: DaSalvare): boolean {
  const salvato = istante(a).getTime();
  const voluto = d.inviaIl === null ? null : (leggiIstante(d.inviaIl)?.getTime() ?? null);
  return (
    a.stato === 'programmato' &&
    a.titolo === d.titolo &&
    a.testo === d.testo &&
    a.azione === d.azione &&
    a.email === d.email &&
    a.aChi.gruppo === d.aChi.gruppo &&
    a.aChi.settimane === d.aChi.settimane &&
    a.aChi.barbiere === d.aChi.barbiere &&
    // Con meno di cinque minuti davanti il database sposta il momento in avanti, mai indietro.
    (voluto === salvato ||
      ((voluto === null || voluto < salvato) && staPerPartire(a, adessoServer())))
  );
}

// --- Errori -------------------------------------------------------------------------------------

export type ErroreScritto =
  | { azione: 'campo'; campo: CampoScrittoAvviso; testo: string }
  | { azione: 'ricarica' | 'avviso' | 'incerto'; testo: string };

const campi: Record<string, [CampoScrittoAvviso, string]> = {
  titolo_non_valido: ['titolo', 'Il titolo va da 3 a 40 caratteri, oltre al nome.'],
  testo_non_valido: ['testo', 'Il testo va da 10 a 160 caratteri, oltre al nome.'],
  settimane_non_valide: ['settimane', testoSettimane],
  barbiere_non_valido: ['barbiere', 'Questo barbiere non c’è più: scegline un altro.'],
  ora_non_valida: ['quando', testoOrario],
  data_passata: ['quando', 'Quel momento è già passato: scegline un altro.'],
  data_troppo_lontana: ['quando', 'Si programma fino a 12 mesi avanti.'],
};
const rifiuti: Record<string, string> = {
  avviso_partito: 'È già partito, o qualcuno l’ha annullato: non si può più cambiare.',
  avviso_concluso: 'È già partito per tutti: non si può più fermare.',
  troppi_avvisi: 'Ci sono già 20 avvisi in attesa: annullane uno prima di aggiungerne un altro.',
  non_trovato: 'Questo avviso non c’è più.',
};

export function erroreScritto(errore: unknown): ErroreScritto {
  const e = (errore ?? {}) as { code?: unknown; hint?: unknown };
  const hint = e.code === 'P0001' && typeof e.hint === 'string' ? e.hint : '';
  const campo = campi[hint];
  if (campo) return { azione: 'campo', campo: campo[0], testo: campo[1] };
  if (hint === 'contenuto_cambiato') {
    return {
      azione: 'ricarica',
      testo:
        'Qualcuno l’ha cambiato intanto. Adesso vedi i valori nuovi con le tue modifiche: controlla e salva di nuovo.',
    };
  }
  const rifiuto = rifiuti[hint];
  if (rifiuto) return { azione: 'avviso', testo: rifiuto };
  if (e.code === 'senza_rete') {
    return {
      azione: 'avviso',
      testo: 'Senza rete non si può fare. Riprova quando torna la connessione.',
    };
  }
  const generico = erroreDelSalone(errore);
  if (generico.azione === 'ruolo' || generico.azione === 'accesso') {
    return { azione: 'avviso', testo: `${generico.titolo}. ${generico.testo}` };
  }
  return {
    azione: 'incerto',
    testo: 'Non sappiamo se è arrivato. Riprova da qui: non parte due volte.',
  };
}
