// I testi delle notifiche push. Brevi, senza cognome, prezzo o telefono: si leggono anche sullo
// schermo bloccato (T2-01). Le date sono nel fuso del salone, mai in quello del server, e
// "oggi" e "domani" si calcolano al momento dell'invio.

export type TipoNotifica =
  | 'confermata'
  | 'spostata'
  | 'disdetta'
  | 'annullata_dal_salone'
  | 'annullata_per_chiusura'
  | 'modificata_dal_salone'
  | 'promemoria_giorno_prima'
  | 'promemoria_ora_prima'
  | 'staff_nuova'
  | 'staff_spostata'
  | 'staff_disdetta'
  | 'serie_creata'
  | 'serie_cambiata'
  | 'serie_fermata';

export const TIPI_NOTIFICA: readonly TipoNotifica[] = [
  'confermata',
  'spostata',
  'disdetta',
  'annullata_dal_salone',
  'annullata_per_chiusura',
  'modificata_dal_salone',
  'promemoria_giorno_prima',
  'promemoria_ora_prima',
  'staff_nuova',
  'staff_spostata',
  'staff_disdetta',
  'serie_creata',
  'serie_cambiata',
  'serie_fermata',
];

export type DatiTesto = {
  tipo: TipoNotifica;
  inizio: Date;
  servizio: string;
  barbiere: string;
  fusoOrario: string;
  /** Nome breve del cliente ("Marco R."), solo nelle notifiche ai barbieri (migrazione 0034). */
  cliente?: string | null;
  /** Cadenza e fine dell'appuntamento fisso, solo nei messaggi della serie (migrazione 0036). */
  serie?: Serie | null;
};

/** Un appuntamento fisso: ogni 1–4 settimane fino a un giorno (AAAA-MM-GG, giorno del salone). */
export type Serie = { ogniSettimane: number; finoAl: string };

export type Testo = { titolo: string; corpo: string };

const GIORNO_MS = 86_400_000;

/** Anno, mese e giorno di un istante nel fuso indicato. */
function dataLocale(istante: Date, fuso: string) {
  const parti = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(istante);
  const valore = (tipo: string) => Number(parti.find((p) => p.type === tipo)?.value);
  return { anno: valore('year'), mese: valore('month'), giorno: valore('day') };
}

/** Scarto del fuso rispetto a UTC in quell'istante, in millisecondi. */
function scartoFuso(istante: Date, fuso: string): number {
  const parti = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(istante);
  const v = (tipo: string) => Number(parti.find((p) => p.type === tipo)?.value);
  const comeUtc = Date.UTC(
    v('year'),
    v('month') - 1,
    v('day'),
    v('hour'),
    v('minute'),
    v('second'),
  );
  return comeUtc - Math.floor(istante.getTime() / 1000) * 1000;
}

/**
 * La mezzanotte locale che apre il giorno di un istante, nel fuso indicato (anche nei giorni del
 * cambio dell'ora). Serve a non consegnare "Ci vediamo domani" il giorno stesso.
 */
export function inizioDelGiorno(istante: Date, fuso: string): Date {
  const { anno, mese, giorno } = dataLocale(istante, fuso);
  const utc = Date.UTC(anno, mese - 1, giorno);
  let t = utc - scartoFuso(new Date(utc), fuso);
  const corretto = utc - scartoFuso(new Date(t), fuso);
  if (corretto !== t) t = corretto;
  return new Date(t);
}

/** Giorni di calendario tra due date locali (0 = stesso giorno, 1 = il giorno dopo). */
function giorniDiDistanza(da: Date, a: Date, fuso: string): number {
  const x = dataLocale(da, fuso);
  const y = dataLocale(a, fuso);
  return Math.round(
    (Date.UTC(y.anno, y.mese - 1, y.giorno) - Date.UTC(x.anno, x.mese - 1, x.giorno)) / GIORNO_MS,
  );
}

/** "alle 17:30", "alle 8:00", "alle 11:15", ma "all'1:30": solo l'una è singolare (come `alleOra` nell'app). */
export function allOra(istante: Date, fuso: string): string {
  const parti = new Intl.DateTimeFormat('it-IT', {
    timeZone: fuso,
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(istante);
  const ora = Number(parti.find((p) => p.type === 'hour')?.value);
  const minuti = parti.find((p) => p.type === 'minute')?.value ?? '00';
  return `${ora === 1 ? "all'" : 'alle '}${ora}:${minuti}`;
}

/** "oggi", "domani", "lunedì 14 dicembre" o, in un altro anno, "lunedì 4 gennaio 2027". */
export function giorno(istante: Date, adesso: Date, fuso: string): string {
  const distanza = giorniDiDistanza(adesso, istante, fuso);
  if (distanza === 0) return 'oggi';
  if (distanza === 1) return 'domani';
  const stessoAnno = dataLocale(istante, fuso).anno === dataLocale(adesso, fuso).anno;
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: fuso,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(stessoAnno ? {} : { year: 'numeric' }),
  }).format(istante);
}

/** "domani alle 17:30". */
export function quando(istante: Date, adesso: Date, fuso: string): string {
  return `${giorno(istante, adesso, fuso)} ${allOra(istante, fuso)}`;
}

/** "ogni giovedì alle 12:30", "ogni 2 settimane, il giovedì alle 12:30". */
export function cadenza(inizio: Date, fuso: string, ogni: number): string {
  const giornoSettimana = new Intl.DateTimeFormat('it-IT', {
    timeZone: fuso,
    weekday: 'long',
  }).format(inizio);
  const ora = allOra(inizio, fuso);
  return ogni === 1
    ? `ogni ${giornoSettimana} ${ora}`
    : `ogni ${ogni} settimane, il ${giornoSettimana} ${ora}`;
}

/** I giorni che si leggono con una vocale davanti: l'uno, l'otto, l'undici. */
const conElisione = (n: number): boolean => n === 1 || n === 8 || n === 11;

/** "al 25 giugno", "all'11 giugno", con l'anno se non è quello di `riferimento`. */
export function finoAl(giorno: string, riferimento: Date, fuso: string): string {
  const [anno, mese, g] = giorno.split('-').map(Number);
  const data = new Date(Date.UTC(anno!, mese! - 1, g!, 12));
  const stessoAnno = anno === dataLocale(riferimento, fuso).anno;
  const testo = new Intl.DateTimeFormat('it-IT', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    ...(stessoAnno ? {} : { year: 'numeric' }),
  }).format(data);
  return `${conElisione(g!) ? "all'" : 'al '}${testo}`;
}

/** "Taglio con Luigi ogni giovedì alle 12:30. Si comincia domani." La fine sta nell'app e nell'email. */
function serieBreve(d: DatiTesto, adesso: Date): string {
  const quando = cadenza(d.inizio, d.fusoOrario, d.serie?.ogniSettimane ?? 1);
  return `${d.servizio} con ${d.barbiere} ${quando}. Si comincia ${giorno(d.inizio, adesso, d.fusoOrario)}.`;
}

/** "ogni giovedì alle 12:30 con Luigi (Taglio), fino al 25 giugno", senza la fine se manca. */
function frase(d: DatiTesto, adesso: Date): string {
  const base = `${cadenza(d.inizio, d.fusoOrario, d.serie?.ogniSettimane ?? 1)} con ${d.barbiere} (${d.servizio})`;
  return d.serie ? `${base}, fino ${finoAl(d.serie.finoAl, adesso, d.fusoOrario)}` : base;
}

function cliente(d: DatiTesto): string {
  return d.cliente?.trim() || 'Un cliente';
}

export function testoPush(d: DatiTesto, adesso: Date): Testo {
  const chi = `${d.servizio} con ${d.barbiere}`;
  const q = quando(d.inizio, adesso, d.fusoOrario);
  switch (d.tipo) {
    case 'confermata':
      return { titolo: 'Prenotazione confermata', corpo: `${chi}, ${q}.` };
    case 'spostata':
      return { titolo: 'Appuntamento spostato', corpo: `${chi}, ora è ${q}.` };
    case 'disdetta':
      return { titolo: 'Appuntamento disdetto', corpo: `Hai disdetto: ${chi}, ${q}.` };
    case 'annullata_dal_salone':
      return {
        titolo: 'Appuntamento annullato',
        corpo: `Ci dispiace, ${q} non possiamo. Apri l'app per scegliere un altro orario.`,
      };
    case 'annullata_per_chiusura': {
      // Chiusura (migrazione 0035): mai il motivo, solo che il barbiere non c'è (spec, T3-02).
      const g = giorno(d.inizio, adesso, d.fusoOrario);
      const delle = allOra(d.inizio, d.fusoOrario).replace(/^all/, 'dell');
      return {
        titolo: 'Appuntamento annullato',
        corpo: `Ci dispiace, ${g} ${d.barbiere} non c'è e il tuo appuntamento ${delle} salta. Apri l'app per scegliere un altro orario.`,
      };
    }
    case 'modificata_dal_salone':
      // Il servizio è cambiato (forse anche l'orario): il corpo dice com'è adesso.
      return { titolo: "Il salone ha cambiato l'appuntamento", corpo: `${chi}, ${q}.` };
    case 'promemoria_giorno_prima':
    case 'promemoria_ora_prima':
      return {
        titolo: `Ci vediamo ${giorno(d.inizio, adesso, d.fusoOrario)}`,
        corpo: `${chi} ${allOra(d.inizio, d.fusoOrario)}.`,
      };
    // Notifiche ai barbieri: il barbiere è lui, quindi cliente, quando e servizio.
    case 'staff_nuova':
      return { titolo: 'Nuova prenotazione', corpo: `${cliente(d)}, ${q}, ${d.servizio}.` };
    case 'staff_spostata':
      return { titolo: `${cliente(d)} ha spostato`, corpo: `${d.servizio}, ora è ${q}.` };
    case 'staff_disdetta':
      return { titolo: `${cliente(d)} ha disdetto`, corpo: `${d.servizio}, ${q}.` };
    // Appuntamenti fissi (migrazione 0036): un messaggio per la serie, legato alla prima data.
    case 'serie_creata':
      return {
        titolo: 'Appuntamento fisso',
        corpo: serieBreve(d, adesso),
      };
    case 'serie_cambiata':
      return {
        titolo: 'Appuntamento fisso cambiato',
        corpo: serieBreve(d, adesso),
      };
    case 'serie_fermata':
      return {
        titolo: 'Appuntamento fisso finito',
        corpo: `Da ${giorno(d.inizio, adesso, d.fusoOrario)} non hai più l'appuntamento con ${d.barbiere} ${cadenza(d.inizio, d.fusoOrario, d.serie?.ogniSettimane ?? 1)}. Per prenotare apri l'app.`,
      };
  }
}

// ---------------------------------------------------------------------------------------------
// Messaggi senza appuntamento (migrazione 0065): la carta piena e la giornata da confermare.

export type TipoFedelta = 'premio_pronto' | 'fine_giornata';
export const TIPI_FEDELTA: readonly TipoFedelta[] = ['premio_pronto', 'fine_giornata'];

/** AAAA-MM-GG → mezzogiorno UTC di quel giorno: il calendario, senza fusi di mezzo. */
function giornoUtc(data: string): Date {
  const [anno, mese, g] = data.split('-').map(Number);
  return new Date(Date.UTC(anno!, mese! - 1, g!, 12));
}

/** "12 appuntamenti", "1 appuntamento". */
function appuntamenti(quanti: number): string {
  return `${quanti} ${quanti === 1 ? 'appuntamento' : 'appuntamenti'}`;
}

/**
 * La carta è piena: cosa fare e perché conviene farlo presto (T4-01). Non nomina mai lo sconto:
 * sarebbe una notifica promozionale, che vuole un consenso a parte (App Store 4.5.4, T4-06).
 */
export function testoPremio(timbri: number): Testo {
  return {
    titolo: 'La carta è piena',
    corpo: `Hai completato i ${timbri} timbri. Mostrala in salone: finché non la usi, i nuovi tagli non danno timbri.`,
  };
}

/** Al proprietario, a giornata finita. Dopo mezzanotte la giornata è quella di ieri. */
export function testoGiornata(
  d: { giornata: string; daConfermare: number; fusoOrario: string },
  adesso: Date,
): Testo {
  const { anno, mese, giorno: g } = dataLocale(adesso, d.fusoOrario);
  const oggi = giornoUtc(d.giornata).getTime() === Date.UTC(anno, mese - 1, g, 12);
  return {
    titolo: `Chi è venuto ${oggi ? 'oggi' : 'ieri'}?`,
    corpo: `Hai ${appuntamenti(d.daConfermare)} da confermare.`,
  };
}

/** L'email dello stesso promemoria: la data è completa, i nomi dei clienti non ci sono mai. */
export function testoEmailGiornata(d: {
  giornata: string;
  daConfermare: number;
  sito: string | null;
}): { oggetto: string; apertura: string; chiusura: string } {
  const data = giornoCompleto(giornoUtc(d.giornata), 'UTC');
  return {
    oggetto: `Da confermare: ${data}`,
    apertura: `${d.daConfermare === 1 ? "c'è" : 'ci sono'} ${appuntamenti(d.daConfermare)} di ${data} da confermare.`,
    chiusura: `Segna chi è venuto dall'agenda, nell'app${d.sito ? ` o su ${d.sito}` : ''}: i timbri della carta arrivano con la conferma.`,
  };
}

// ---------------------------------------------------------------------------------------------
// Email di servizio (PR 4b). Le leggono anche giorni dopo: la data è sempre completa, con l'anno.

export type Salone = { indirizzo: string | null; citta: string | null; telefono: string | null };

export type DatiEmail = DatiTesto & {
  salone: Salone;
  /** Nome del mittente (il salone), dalla configurazione del postino. */
  nomeSalone: string;
  /** Indirizzo del sito o dell'app, se configurato. */
  sito: string | null;
};

export type TestoEmail = {
  oggetto: string;
  /** Righe del testo, senza saluti e firma (li aggiunge chi impagina). */
  apertura: string;
  appuntamento: string;
  quando: string;
  chiusura: string;
  /** Dove porta il pulsante: c'è solo se si conosce l'indirizzo del sito. */
  pulsante: Pulsante | null;
};

/** L'appuntamento dell'email, l'elenco (appuntamenti fissi) o una nuova prenotazione. */
export type Pulsante = { testo: string; dove: 'appuntamento' | 'appuntamenti' | 'prenota' };

/** "sabato 12 dicembre 2026", nel fuso del salone. */
export function giornoCompleto(istante: Date, fuso: string): string {
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: fuso,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(istante);
}

/**
 * Il giorno di calendario prima di quello di `istante`, nel fuso del salone, scritto come
 * giornoCompleto. Non "24 ore prima": nella notte del cambio d'ora sarebbe lo stesso giorno.
 */
export function giornoPrima(istante: Date, fuso: string): string {
  const parti = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(istante);
  const n = (tipo: string) => Number(parti.find((p) => p.type === tipo)?.value);
  // Mezzogiorno UTC del giorno prima, scritto in UTC: il calendario, senza fusi di mezzo.
  return giornoCompleto(new Date(Date.UTC(n('year'), n('month') - 1, n('day') - 1, 12)), 'UTC');
}

/** "sabato 12 dicembre 2026 alle 17:30". */
export function dataCompleta(istante: Date, fuso: string): string {
  return `${giornoCompleto(istante, fuso)} ${allOra(istante, fuso)}`;
}

export function testoEmail(d: DatiEmail, adesso: Date): TestoEmail {
  const appuntamento = `${d.servizio} con ${d.barbiere}`;
  const data = dataCompleta(d.inizio, d.fusoOrario);
  // Nell'oggetto la data completa, non "domani": l'email si legge anche giorni dopo.
  const breve = data;
  // Con il sito c'è il pulsante: il testo non ripete l'indirizzo. Senza, dice di usare l'app.
  const conPulsante = (testo: string, dove: Pulsante['dove']): Pulsante | null =>
    d.sito ? { testo, dove } : null;
  const sposta = conPulsante('Sposta o disdici', 'appuntamento');
  const prenota = conPulsante('Prenota', 'prenota');
  const senza = (frase: string): string => (d.sito ? '' : `${frase} `);
  switch (d.tipo) {
    case 'confermata':
      return {
        oggetto: `Prenotazione confermata: ${breve}`,
        apertura: 'la tua prenotazione è confermata.',
        appuntamento,
        quando: data,
        chiusura: `${senza("Per spostarla o disdirla usa l'app.")}In allegato trovi l'evento per il calendario.`,
        pulsante: sposta,
      };
    case 'spostata':
      return {
        oggetto: `Appuntamento spostato: ${breve}`,
        apertura: 'il tuo appuntamento ha un nuovo orario.',
        appuntamento,
        quando: data,
        chiusura: `${senza("Se non ti va bene, cambialo dall'app.")}In allegato trovi l'evento aggiornato per il calendario.`,
        pulsante: sposta,
      };
    case 'disdetta':
      return {
        oggetto: 'Appuntamento disdetto',
        apertura: 'hai disdetto questo appuntamento.',
        appuntamento,
        quando: data,
        chiusura: `Quando vuoi, prenoti di nuovo${d.sito ? '' : " dall'app"}.`,
        pulsante: prenota,
      };
    case 'annullata_dal_salone':
      return {
        oggetto: 'Il salone ha annullato il tuo appuntamento',
        apertura:
          'purtroppo abbiamo dovuto annullare questo appuntamento. Ci scusiamo per il disagio.',
        appuntamento,
        quando: data,
        chiusura: `Scegli un altro orario${d.sito ? '' : " dall'app"}, oppure chiamaci.`,
        pulsante: prenota,
      };
    case 'annullata_per_chiusura':
      return {
        oggetto: `Appuntamento annullato: ${breve}`,
        apertura: `purtroppo quel giorno ${d.barbiere} non c'è e abbiamo dovuto annullare questo appuntamento. Ci scusiamo per il disagio.`,
        appuntamento,
        quando: data,
        chiusura: `Scegli un altro orario${d.sito ? '' : " dall'app"}, oppure chiamaci.`,
        pulsante: prenota,
      };
    case 'modificata_dal_salone':
      return {
        oggetto: `Appuntamento cambiato: ${breve}`,
        apertura: "il salone ha cambiato il tuo appuntamento. Ecco com'è adesso.",
        appuntamento,
        quando: data,
        chiusura: `Se non ti va bene, cambialo${d.sito ? '' : " dall'app"} o chiamaci. In allegato trovi l'evento aggiornato per il calendario.`,
        pulsante: sposta,
      };
    case 'staff_nuova':
    case 'staff_spostata':
    case 'staff_disdetta':
      // Le notifiche ai barbieri arrivano solo sul telefono (quota delle email); se mai servisse,
      // un testo sensato c'è.
      return {
        oggetto: `Agenda del salone: ${breve}`,
        apertura: `${cliente(d)} ha cambiato un appuntamento con te.`,
        appuntamento,
        quando: data,
        chiusura: "Trovi i dettagli nell'agenda dell'app.",
        pulsante: null,
      };
    case 'serie_creata':
      return {
        oggetto: `Appuntamento fisso: ${cadenza(d.inizio, d.fusoOrario, d.serie?.ogniSettimane ?? 1)}`,
        apertura: `abbiamo fissato il tuo appuntamento ${frase(d, adesso)}. Prima di ognuno ti mandiamo il promemoria. Ecco il primo.`,
        appuntamento,
        quando: data,
        chiusura: `Puoi spostare o disdire una data alla volta${d.sito ? '' : " dall'app"}.`,
        pulsante: conPulsante('I tuoi appuntamenti', 'appuntamenti'),
      };
    case 'serie_cambiata':
      return {
        oggetto: `Appuntamento fisso cambiato: ${cadenza(d.inizio, d.fusoOrario, d.serie?.ogniSettimane ?? 1)}`,
        apertura: `il salone ha cambiato il tuo appuntamento fisso: ora è ${frase(d, adesso)}. Ecco il primo.`,
        appuntamento,
        quando: data,
        chiusura: 'Se non ti va bene, chiamaci.',
        pulsante: conPulsante('I tuoi appuntamenti', 'appuntamenti'),
      };
    case 'serie_fermata':
      return {
        oggetto: 'Appuntamento fisso finito',
        apertura: `il salone ha tolto il tuo appuntamento fisso (${cadenza(d.inizio, d.fusoOrario, d.serie?.ogniSettimane ?? 1)}), da questo in poi.`,
        appuntamento,
        quando: data,
        chiusura: `Quando vuoi, prenoti di nuovo${d.sito ? '' : " dall'app"}, oppure chiamaci.`,
        pulsante: prenota,
      };
    case 'promemoria_giorno_prima':
    case 'promemoria_ora_prima':
      // I promemoria arrivano solo sul telefono; se mai servisse, un testo sensato c'è.
      return {
        oggetto: `Ci vediamo ${giorno(d.inizio, adesso, d.fusoOrario)}`,
        apertura: 'ti ricordiamo il tuo appuntamento.',
        appuntamento,
        quando: data,
        chiusura: `Se hai un imprevisto, sposta o disdici${d.sito ? '' : " dall'app"}.`,
        pulsante: sposta,
      };
  }
}

/** Indirizzo del salone su una riga, o null se il gestionale non l'ha ancora inserito. */
export function indirizzoSalone(s: Salone): string | null {
  const parti = [s.indirizzo, s.citta].filter((p): p is string => Boolean(p?.trim()));
  return parti.length > 0 ? parti.join(', ') : null;
}

export type DatiEmailInattivita = {
  nome: string;
  cancellazioneDal: Date;
  fusoOrario: string;
  nomeSalone: string;
};

export type TestoEmailInattivita = { oggetto: string; saluto: string; paragrafi: string[] };

/**
 * L'avviso a un account fermo da quasi 24 mesi (T2-13). L'ultimo giorno utile è quello prima della
 * data di eliminazione: un accesso fino alla fine di quel giorno salva l'account. "Quasi due anni"
 * va con i tempi di private.tempi_inattivita (migrazione 0029): se cambiano, cambia anche qui.
 */
export function testoEmailInattivita(d: DatiEmailInattivita): TestoEmailInattivita {
  const dal = giornoCompleto(d.cancellazioneDal, d.fusoOrario);
  const entro = giornoPrima(d.cancellazioneDal, d.fusoOrario);
  const nome = d.nome.trim();
  return {
    oggetto: `Il tuo account ${d.nomeSalone} sta per essere eliminato`,
    saluto: nome ? `Ciao ${nome},` : 'Ciao,',
    paragrafi: [
      `non usi l'app di ${d.nomeSalone} da quasi due anni. Per non tenere i tuoi dati più del necessario, da ${dal} elimineremo il tuo account con nome, email, telefono e data di nascita. Gli appuntamenti passati restano al salone, senza il tuo nome.`,
      `Se vuoi tenerlo, basta entrare nell'app entro ${entro}, come fai di solito: con l'email, con Google o con Apple. Se va bene così, non devi fare niente.`,
      `Se prima vuoi una copia dei tuoi dati, entra e scegli "Scarica i miei dati" nel profilo; da lì puoi anche eliminare l'account subito.`,
    ],
  };
}
