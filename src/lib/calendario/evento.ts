// L'evento da mettere nel calendario del cliente, e il file .ics per il sito. Nell'evento ci sono
// solo servizio, barbiere, orario e indirizzo del salone: il nome del cliente no, il calendario è
// già suo (specifica, "Aggiungi al calendario"). Nessun promemoria: li mandiamo noi.
import { partiNelFuso } from '@/lib/salone/fuso';

export type EventoCalendario = {
  /** Id dell'appuntamento: rende unico l'evento (UID) se il file si importa due volte. */
  id: string;
  titolo: string;
  inizio: Date;
  fine: Date;
  luogo?: string | null;
  note?: string | null;
};

/** "Sfumatura da Galluccio Parrucchieri", con il barbiere nelle note. */
export function eventoDaAppuntamento(a: {
  id: string;
  servizio: string;
  barbiere: string;
  inizio: Date;
  fine: Date;
  salone: string;
  indirizzo: string | null;
}): EventoCalendario {
  return {
    id: a.id,
    titolo: `${a.servizio} da ${a.salone}`,
    inizio: a.inizio,
    fine: a.fine,
    luogo: a.indirizzo,
    note: `Con ${a.barbiere}`,
  };
}

/** 20261210T163000Z: ora UTC, così ogni calendario la mostra nel fuso giusto. */
function istanteIcs(d: Date): string {
  return d
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z')
    .replace(/[-:]/g, '');
}

/**
 * Testo di un campo: barre, punti e virgola, virgole e a capo vanno protetti (RFC 5545, 3.3.11);
 * gli altri caratteri di controllo non sono ammessi e si tolgono.
 */
function testoIcs(t: string): string {
  return t
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '');
}

const codifica = new TextEncoder();

/**
 * Righe lunghe piegate a 75 byte, continuando con uno spazio (RFC 5545, 3.1). Si conta in byte
 * UTF-8 e non si spezza mai un carattere ("è" sono due byte).
 */
function piega(riga: string): string {
  const pezzi: string[] = [];
  let corrente = '';
  let byte = 0;
  for (const carattere of riga) {
    const lunghezza = codifica.encode(carattere).length;
    // Dopo la prima riga lo spazio iniziale occupa un byte.
    const limite = pezzi.length === 0 ? 75 : 74;
    if (byte + lunghezza > limite) {
      pezzi.push(corrente);
      corrente = '';
      byte = 0;
    }
    corrente += carattere;
    byte += lunghezza;
  }
  pezzi.push(corrente);
  return pezzi.join('\r\n ');
}

/** Il file .ics di un evento, con le righe chiuse da CRLF come vuole lo standard. */
export function fileIcs(e: EventoCalendario, adesso: Date): string {
  const righe = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Galluccio Parrucchieri//Prenotazioni//IT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${e.id}@galluccio-parrucchieri`,
    `DTSTAMP:${istanteIcs(adesso)}`,
    `DTSTART:${istanteIcs(e.inizio)}`,
    `DTEND:${istanteIcs(e.fine)}`,
    `SUMMARY:${testoIcs(e.titolo)}`,
    ...(e.luogo ? [`LOCATION:${testoIcs(e.luogo)}`] : []),
    ...(e.note ? [`DESCRIPTION:${testoIcs(e.note)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${righe.map(piega).join('\r\n')}\r\n`;
}

/**
 * "galluccio-2026-12-10.ics": il giorno dell'appuntamento nel fuso del salone, nessun dato
 * personale nel nome.
 */
export function nomeFileIcs(e: EventoCalendario, fuso: string): string {
  const { anno, mese, giorno } = partiNelFuso(e.inizio, fuso);
  return `galluccio-${anno}-${String(mese).padStart(2, '0')}-${String(giorno).padStart(2, '0')}.ics`;
}

/** Come è andata: aggiunto (o modulo aperto, o file scaricato), annullato, permesso negato, errore. */
export type EsitoCalendario = 'fatto' | 'annullato' | 'negato' | 'errore';
