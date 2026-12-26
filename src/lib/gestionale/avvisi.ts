// Gli avvisi del salone ai clienti (schermate 33 e 34, migrazione 0083): per ora i cinque avvisi
// pronti, che il proprietario accende, spegne e cambia. Chi li riceve e quando partono lo decide il
// database; qui ci sono lettura, controlli prima di partire e parole. Testi, orari e sconti arrivano
// dal database (regola dei dati di dominio).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { riprovaSeServe } from '@/lib/appuntamenti';
import { chiaviRuolo } from '@/lib/ruolo';
import { partiNelFuso } from '@/lib/salone/fuso';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';
import { entro, secondiVerifica } from '@/lib/tempo-massimo';

import { chiaviGestionale } from './chiavi';
import { numeroDi, oggetto, testoDi } from './contenuti';
import { erroreDelSalone, rifiutoLocale } from './errori';
import { segnaEsitoLettura, soloLettura, useSoloLettura } from './operazioni';
import { intero, rigaPulita } from './valori-salone';

export const tipiPronti = ['compleanno', 'onomastico', 'natale', 'pasqua', 'assenza'] as const;
export type TipoPronto = (typeof tipiPronti)[number];
export type AzioneAvviso = 'prenota' | 'vetrina';

export type AvvisoPronto = {
  tipo: TipoPronto;
  attivo: boolean;
  titolo: string;
  testo: string;
  azione: AzioneAvviso | null;
  /** Minuti dalla mezzanotte, ora del salone. */
  ora: number;
  email: boolean;
  /** Solo il compleanno. */
  scontoPercento: number | null;
  scontoGiorni: number | null;
  /** Solo "non ti vediamo". */
  settimane: number | null;
  /** Com'è arrivata dal database, microsecondi compresi: torna indietro uguale quando si salva. */
  versione: string;
};

export type AvvisiSalone = {
  pronti: AvvisoPronto[];
  /** A zero le email degli avvisi sono spente e non si propongono (T5-04). */
  emailAlGiorno: number;
  /** Quanti ne riceve al massimo un cliente in 30 giorni. */
  perCliente: number;
};

export const nomePronto: Record<TipoPronto, string> = {
  compleanno: 'Compleanno',
  onomastico: 'Onomastico',
  natale: 'Natale',
  pasqua: 'Pasqua',
  assenza: 'Non ti vediamo da un po’',
};

/** Gli stessi limiti della migrazione 0083. */
export const limitiAvviso = {
  titolo: { min: 3, max: 40 },
  testo: { min: 10, max: 160 },
  /** Dalle 9:00 alle 20:30. */
  ora: { min: 9 * 60, max: 20 * 60 + 30 },
  scontoPercento: { min: 5, max: 50 },
  scontoGiorni: { min: 7, max: 90 },
  settimane: { min: 3, max: 26 },
} as const;

// --- Il nome nel testo --------------------------------------------------------------------------

export const segnaposto = '[nome]';

/**
 * Come `private.con_nome` (0083): il nome al posto di [nome], in un passaggio solo; senza nome si
 * toglie anche la virgola o lo spazio prima. Un test la confronta con i casi del database.
 */
export function conNome(testo: string, nome: string | null): string {
  if (!testo.includes(segnaposto)) return testo;
  const pulito = (nome ?? '').trim();
  if (pulito) return testo.split(segnaposto).join(pulito);
  const resto = testo
    .replace(/[,\s]*\[nome\]/g, '')
    .replace(/^[\s,;:.!?-]+/, '')
    .trim();
  const [prima = '', ...altre] = resto;
  return prima.toUpperCase() + altre.join('');
}

/** Il segno di uomo o donna unito a un'emoji ("💇‍♂️"), con il carattere invisibile che li unisce. */
const GENERE_EMOJI = /\u200d[\u2640\u2642]\ufe0f?/g;

/**
 * Il testo come si salva: una riga pulita, con "[Nome]" o "[ nome ]" scritti nel modo giusto. Il
 * database non accetta caratteri invisibili: "💇‍♂️" diventa "💇", non due segni staccati.
 */
export function testoDaSalvare(testo: string): string {
  return (rigaPulita(testo.replace(GENERE_EMOJI, '')) ?? '').replace(
    /\[\s*nome\s*\]/gi,
    segnaposto,
  );
}

/** Mette [nome] dove c'è il cursore, staccato da quello che ha intorno. */
export function mettiNome(testo: string, cursore: number): string {
  const prima = testo.slice(0, cursore);
  const dopo = testo.slice(cursore);
  return `${prima}${/\S$/.test(prima) ? ' ' : ''}${segnaposto}${/^[\p{L}\p{N}]/u.test(dopo) ? ' ' : ''}${dopo}`;
}

const lungo = (testo: string) => [...testo].length;

function erroreTesto(testo: string, campo: 'titolo' | 'testo'): string | null {
  const { min, max } = limitiAvviso[campo];
  const pulito = testoDaSalvare(testo);
  // Anche una parentesi sola: "[nome" lasciato a metà arriverebbe così a tutti.
  if (/[[\]]/.test(pulito.split(segnaposto).join(''))) {
    return `Tra parentesi quadre si può scrivere solo ${segnaposto}.`;
  }
  if (lungo(pulito) > max) return `Al massimo ${max} caratteri.`;
  // Chi non ha scritto il nome deve leggere comunque qualcosa.
  if (lungo(pulito) < min || lungo(conNome(pulito, null)) < min) {
    return `Almeno ${min} caratteri, oltre al nome.`;
  }
  return null;
}

// --- Lettura e salvataggio ----------------------------------------------------------------------

const minutiDi = (v: unknown): number | null => {
  const m = typeof v === 'string' ? /^(\d{2}):(\d{2})/.exec(v) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const oraDi = (minuti: number) =>
  `${String(Math.floor(minuti / 60)).padStart(2, '0')}:${String(minuti % 60).padStart(2, '0')}`;

export function daRigaPronto(v: unknown): AvvisoPronto | null {
  const r = oggetto(v);
  const tipo = tipiPronti.find((t) => t === r?.tipo);
  const titolo = testoDi(r?.titolo);
  const testo = testoDi(r?.testo);
  const ora = minutiDi(r?.ora);
  const versione = testoDi(r?.versione);
  if (!r || !tipo || !titolo || !testo || ora === null || !versione) return null;
  return {
    tipo,
    titolo,
    testo,
    ora,
    versione,
    attivo: r.attivo === true,
    azione: r.azione === 'prenota' || r.azione === 'vetrina' ? r.azione : null,
    email: r.email === true,
    scontoPercento: numeroDi(r.sconto_percento),
    scontoGiorni: numeroDi(r.sconto_giorni),
    settimane: numeroDi(r.settimane),
  };
}

export async function leggiAvvisiSalone(client: ClientSupabase): Promise<AvvisiSalone> {
  const { data, error } = await client.rpc('salone_avvisi');
  if (error) throw error;
  const r = oggetto(data);
  if (!r || !Array.isArray(r.pronti)) throw new Error('avvisi illeggibili');
  return {
    // Un avviso pronto di una versione futura del database si salta: l'app non saprebbe spiegarlo.
    pronti: r.pronti.flatMap((v) => daRigaPronto(v) ?? []),
    emailAlGiorno: numeroDi(r.email_al_giorno) ?? 0,
    // Il database lo manda dalla prossima versione della lettura: fino ad allora vale il suo valore
    // di partenza.
    perCliente: numeroDi(r.avvisi_per_cliente) ?? 2,
  };
}

export async function salvaAvvisoPronto(
  client: ClientSupabase,
  a: AvvisoPronto,
): Promise<AvvisoPronto> {
  // I tipi generati non conoscono gli argomenti vuoti.
  const vuoto = null as never;
  const { data, error } = await client.rpc('salva_avviso_automatico', {
    tipo: a.tipo,
    attivo: a.attivo,
    titolo: a.titolo,
    testo: a.testo,
    azione: a.azione ?? vuoto,
    ora: oraDi(a.ora),
    email: a.email,
    sconto_percento: a.scontoPercento ?? vuoto,
    sconto_giorni: a.scontoGiorni ?? vuoto,
    settimane: a.settimane ?? vuoto,
    versione: a.versione,
  });
  if (error) throw error;
  const salvato = daRigaPronto(data);
  if (!salvato) throw new Error('avviso senza risposta');
  return salvato;
}

/** Gli avvisi del salone. Si rileggono a ogni apertura, mostrando subito quelli già letti. */
export function useAvvisiSalone() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  // Letto qui e non solo nell'intervallo: la rete può cadere durante la lettura di un'altra schermata.
  const senzaRete = useSoloLettura();
  return useQuery({
    queryKey: chiaviGestionale.avvisi(idUtente ?? ''),
    queryFn: async () => {
      try {
        const dati = await leggiAvvisiSalone(supabase());
        segnaEsitoLettura(null);
        return dati;
      } catch (errore) {
        segnaEsitoLettura(errore);
        if ((errore as { code?: unknown } | null)?.code === '42501' && idUtente) {
          void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
        }
        throw errore;
      }
    },
    enabled: idUtente !== null,
    staleTime: 0,
    retry: riprovaSeServe,
    // Caduta la rete si può solo guardare: si riprova da soli, altrimenti chi sta scrivendo un testo
    // non potrebbe più salvarlo anche a rete tornata.
    refetchInterval: (q) => (q.state.data && senzaRete ? intervalloSenzaRete : false),
  });
}
const intervalloSenzaRete = 10_000;

/**
 * Dopo un salvataggio di cui non si sa l'esito: com'è adesso l'avviso nel database, o `null` se non
 * si riesce a saperlo in fretta. Un tentativo solo: chi ha toccato il pulsante sta aspettando.
 */
export function useVerificaAvviso() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return async (tipo: TipoPronto): Promise<AvvisoPronto | null> => {
    try {
      const dati = await entro(secondiVerifica, () => leggiAvvisiSalone(supabase()));
      if (idUtente) client.setQueryData(chiaviGestionale.avvisi(idUtente), dati);
      return dati.pronti.find((p) => p.tipo === tipo) ?? null;
    } catch {
      return null;
    }
  };
}

export function useSalvaAvvisoPronto() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: (a: AvvisoPronto) => {
      if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
      return salvaAvvisoPronto(supabase(), a);
    },
    onSuccess: (salvato) => {
      if (!idUtente) return;
      client.setQueryData<AvvisiSalone>(
        chiaviGestionale.avvisi(idUtente),
        (dati) =>
          dati && {
            ...dati,
            pronti: dati.pronti.map((p) => (p.tipo === salvato.tipo ? salvato : p)),
          },
      );
    },
    onSettled: (_r, errore) => {
      if (!idUtente) return;
      void client.invalidateQueries({ queryKey: chiaviGestionale.avvisi(idUtente) });
      if ((errore as { code?: unknown } | null)?.code === '42501') {
        void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
      }
    },
  });
}

// --- Parole -------------------------------------------------------------------------------------

export const testoOraAvviso = (minuti: number) =>
  `${Math.floor(minuti / 60)}:${String(minuti % 60).padStart(2, '0')}`;

/** "Il giorno del compleanno, alle 9:00". */
export function testoQuandoParte(a: Pick<AvvisoPronto, 'tipo' | 'ora' | 'settimane'>): string {
  const alle = `alle ${testoOraAvviso(a.ora)}`;
  switch (a.tipo) {
    case 'compleanno':
      return `Il giorno del compleanno, ${alle}`;
    case 'onomastico':
      return `Il giorno dell’onomastico, ${alle}`;
    case 'natale':
      return `Il 25 dicembre, ${alle}`;
    case 'pasqua':
      return `Il giorno di Pasqua, ${alle}`;
    case 'assenza':
      return `Dopo ${a.settimane ?? 0} settimane senza venire, ${alle}`;
  }
}

export const testoAChi: Record<TipoPronto, string> = {
  compleanno:
    'A chi ha acceso “Offerte e sorprese” e ha scritto la data di nascita. Una volta l’anno.',
  onomastico: 'A chi ha acceso “Offerte e sorprese” e ha un nome con l’onomastico.',
  natale: 'A tutti quelli che hanno acceso “Offerte e sorprese”.',
  pasqua: 'A tutti quelli che hanno acceso “Offerte e sorprese”.',
  assenza:
    'A chi ha acceso anche “Avvisi in base ai tuoi appuntamenti” e non ha già un appuntamento. Parte quando le settimane passano: chi manca già da più tempo non lo riceve.',
};

/** Le esclusioni che valgono per tutti: chi lo prova su se stesso deve sapere perché non arriva. */
export const testoEsclusi = 'Lo staff e chi ha meno di 14 anni non ricevono avvisi.';

export const testoLimiteAvvisi = (perCliente: number) =>
  perCliente === 1
    ? 'Ogni cliente riceve al massimo un avviso in 30 giorni: chi l’ha già avuto salta questo.'
    : `Ogni cliente riceve al massimo ${perCliente} avvisi in 30 giorni: chi li ha già avuti salta questo.`;

/**
 * Acceso (o spostato) dopo l'ora di oggi, comincia la volta dopo: lo dice prima. `null` se oggi può
 * ancora partire, o se oggi non c'entra.
 */
export function testoDaQuando(
  tipo: TipoPronto,
  ora: number,
  adesso: Date,
  fuso: string | undefined,
): string | null {
  if (!fuso) return null;
  const oggi = partiNelFuso(adesso, fuso);
  if (oggi.ore * 60 + oggi.minuti < ora) return null;
  const passate = `le ${testoOraAvviso(ora)} sono già passate`;
  if (tipo === 'natale') {
    return oggi.mese === 12 && oggi.giorno === 25
      ? `Oggi ${passate}: parte l’anno prossimo.`
      : null;
  }
  if (tipo === 'pasqua') {
    const puoEssere = oggi.giornoSettimana === 7 && (oggi.mese === 3 || oggi.mese === 4);
    return puoEssere ? `Se oggi è Pasqua, ${passate}: parte l’anno prossimo.` : null;
  }
  return `Oggi ${passate}: comincia domani.`;
}

// --- Il modulo ----------------------------------------------------------------------------------

export type ValoriPronto = {
  attivo: boolean;
  titolo: string;
  testo: string;
  azione: AzioneAvviso | null;
  ora: number;
  email: boolean;
  scontoPercento: string;
  scontoGiorni: string;
  settimane: string;
};
export type CampoPronto =
  'titolo' | 'testo' | 'ora' | 'scontoPercento' | 'scontoGiorni' | 'settimane';
export type ErroriPronto = Partial<Record<CampoPronto, string>>;

export function valoriPronto(a: AvvisoPronto): ValoriPronto {
  return {
    attivo: a.attivo,
    titolo: a.titolo,
    testo: a.testo,
    azione: a.azione,
    ora: a.ora,
    email: a.email,
    scontoPercento: String(a.scontoPercento ?? ''),
    scontoGiorni: String(a.scontoGiorni ?? ''),
    settimane: String(a.settimane ?? ''),
  };
}

const daA = (campo: 'scontoPercento' | 'scontoGiorni' | 'settimane') =>
  `Un numero da ${limitiAvviso[campo].min} a ${limitiAvviso[campo].max}.`;

/** Gli stessi controlli del database: l'errore va sotto il campo senza aspettare la rete. */
export function validaPronto(
  a: AvvisoPronto,
  v: ValoriPronto,
): { dati: AvvisoPronto; errori: null } | { dati: null; errori: ErroriPronto } {
  const errori: ErroriPronto = {};
  const titolo = erroreTesto(v.titolo, 'titolo');
  if (titolo) errori.titolo = titolo;
  const testo = erroreTesto(v.testo, 'testo');
  if (testo) errori.testo = testo;
  if (v.ora < limitiAvviso.ora.min || v.ora > limitiAvviso.ora.max) {
    errori.ora = 'Gli avvisi partono tra le 9:00 e le 20:30.';
  }
  const numero = (campo: 'scontoPercento' | 'scontoGiorni' | 'settimane', serve: boolean) => {
    if (!serve) return null;
    const n = intero(v[campo]);
    const { min, max } = limitiAvviso[campo];
    if (n === null || n < min || n > max) errori[campo] = daA(campo);
    return n;
  };
  const scontoPercento = numero('scontoPercento', a.tipo === 'compleanno');
  const scontoGiorni = numero('scontoGiorni', a.tipo === 'compleanno');
  const settimane = numero('settimane', a.tipo === 'assenza');
  if (Object.keys(errori).length > 0) return { dati: null, errori };
  return {
    dati: {
      ...a,
      attivo: v.attivo,
      titolo: testoDaSalvare(v.titolo),
      testo: testoDaSalvare(v.testo),
      azione: v.azione,
      ora: v.ora,
      email: v.email,
      scontoPercento,
      scontoGiorni,
      settimane,
    },
    errori: null,
  };
}

/** Quello che si leggerebbe adesso, con i campi a metà lasciati al valore salvato. */
export function prontoDaMostrare(a: AvvisoPronto, v: ValoriPronto): AvvisoPronto {
  return {
    ...a,
    titolo: testoDaSalvare(v.titolo),
    testo: testoDaSalvare(v.testo),
    azione: v.azione,
    ora: v.ora,
    scontoPercento: intero(v.scontoPercento) ?? a.scontoPercento,
    scontoGiorni: intero(v.scontoGiorni) ?? a.scontoGiorni,
    settimane: intero(v.settimane) ?? a.settimane,
  };
}

/** Uguali a parte la versione: non c'è niente da salvare, o il salvataggio era già arrivato. */
export function stessoAvviso(a: AvvisoPronto, b: AvvisoPronto): boolean {
  return (Object.keys(a) as (keyof AvvisoPronto)[]).every((k) => k === 'versione' || a[k] === b[k]);
}

/** Dopo un conflitto: i campi cambiati qui restano, gli altri prendono i valori di adesso. */
export function unisciPronto(
  scritti: ValoriPronto,
  base: ValoriPronto,
  nuovi: ValoriPronto,
): ValoriPronto {
  const cambiati = Object.fromEntries(
    Object.entries(scritti).filter(([k, v]) => v !== base[k as keyof ValoriPronto]),
  );
  return { ...nuovi, ...cambiati };
}

// --- Errori -------------------------------------------------------------------------------------

export type ErroreAvviso =
  | { azione: 'campo'; campo: CampoPronto; testo: string }
  | { azione: 'ricarica' | 'avviso' | 'incerto'; testo: string };

export const testoSenzaReteAvvisi =
  'Senza rete gli avvisi si possono solo guardare. Le modifiche si fanno quando torna la connessione.';

/** Un altro l'ha cambiato e i valori nuovi non si sono potuti rileggere. */
export const testoCambiatoSenzaValori =
  'Qualcuno l’ha cambiato intanto, ma i valori nuovi non si leggono. Le tue modifiche sono ancora qui: riprova tra poco.';

const sulCampo: Record<string, [CampoPronto, string]> = {
  titolo_non_valido: ['titolo', 'Il titolo va da 3 a 40 caratteri, oltre al nome.'],
  testo_non_valido: ['testo', 'Il testo va da 10 a 160 caratteri, oltre al nome.'],
  ora_non_valida: ['ora', 'Gli avvisi partono tra le 9:00 e le 20:30.'],
  sconto_non_valido: ['scontoPercento', 'Dal 5 al 50 per cento, valido da 7 a 90 giorni.'],
  settimane_non_valide: ['settimane', daA('settimane')],
};

export function erroreAvviso(errore: unknown): ErroreAvviso {
  const e = (errore ?? {}) as { code?: unknown; hint?: unknown };
  const hint = e.code === 'P0001' && typeof e.hint === 'string' ? e.hint : '';
  const campo = sulCampo[hint];
  if (campo) return { azione: 'campo', campo: campo[0], testo: campo[1] };
  if (hint === 'contenuto_cambiato') {
    return {
      azione: 'ricarica',
      testo:
        'Qualcuno l’ha cambiato intanto. Adesso vedi i valori nuovi con le tue modifiche: controlla e salva di nuovo.',
    };
  }
  if (e.code === 'senza_rete') return { azione: 'avviso', testo: testoSenzaReteAvvisi };
  const generico = erroreDelSalone(errore);
  if (generico.azione === 'ruolo' || generico.azione === 'accesso') {
    return { azione: 'avviso', testo: `${generico.titolo}. ${generico.testo}` };
  }
  if (hint) return { azione: 'avviso', testo: 'Il salvataggio non è riuscito. Riprova tra poco.' };
  return {
    azione: 'incerto',
    testo: 'Non sappiamo se il salvataggio è arrivato: controlla la connessione e riprova.',
  };
}
