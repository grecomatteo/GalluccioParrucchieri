// Allegato .ics (RFC 5545) delle email di conferma e spostamento: un evento con inizio, fine,
// luogo e nessun avviso (i promemoria li manda il postino). Orari in UTC: ogni calendario li
// mostra nel fuso di chi li apre.

export type DatiEvento = {
  appuntamentoId: string;
  inizio: Date;
  fine: Date;
  titolo: string;
  luogo: string | null;
  adesso: Date;
};

/** 20261212T163000Z */
function utc(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

/** Testo di una proprietà: \ ; , e a capo con la barra davanti; niente caratteri di controllo. */
export function testoIcs(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Spezza una riga oltre i 75 byte, senza tagliare un carattere UTF-8 a metà (RFC 5545, 3.1). */
export function piega(riga: string): string {
  const pezzi: string[] = [];
  let attuale = '';
  let byte = 0;
  for (const c of riga) {
    const n = Buffer.byteLength(c);
    const limite = pezzi.length === 0 ? 75 : 74; // le righe di continuazione iniziano con uno spazio
    if (byte + n > limite) {
      pezzi.push(attuale);
      attuale = '';
      byte = 0;
    }
    attuale += c;
    byte += n;
  }
  pezzi.push(attuale);
  return pezzi.join('\r\n ');
}

export function creaIcs(e: DatiEvento): string {
  // Stesso UID per lo stesso appuntamento: uno spostamento deciso dal salone aggiorna l'evento.
  // SEQUENCE cresce nel tempo, così la versione più nuova vince.
  const sequenza = Math.max(0, Math.floor((e.adesso.getTime() - Date.UTC(2026, 0, 1)) / 1000));
  const righe = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Galluccio Parrucchieri//Postino//IT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${testoIcs(e.appuntamentoId)}@galluccio-parrucchieri`,
    `DTSTAMP:${utc(e.adesso)}`,
    `SEQUENCE:${sequenza}`,
    `DTSTART:${utc(e.inizio)}`,
    `DTEND:${utc(e.fine)}`,
    `SUMMARY:${testoIcs(e.titolo)}`,
    ...(e.luogo ? [`LOCATION:${testoIcs(e.luogo)}`] : []),
    'STATUS:CONFIRMED',
    'TRANSP:OPAQUE',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${righe.map(piega).join('\r\n')}\r\n`;
}
