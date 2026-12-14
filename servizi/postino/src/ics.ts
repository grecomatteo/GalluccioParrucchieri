// Allegato .ics (RFC 5545 e 5546) delle email: un evento con inizio, fine, luogo e nessun avviso
// (i promemoria li manda il postino). Conferma, spostamento e modifica del salone lo pubblicano
// (METHOD:PUBLISH); disdetta e annullamenti lo cancellano (METHOD:CANCEL, STATUS:CANCELLED), con lo
// stesso UID: il calendario che l'aveva aggiunto lo toglie. Orari in UTC: ogni calendario li
// mostra nel fuso di chi li apre.

export type DatiEvento = {
  appuntamentoId: string;
  inizio: Date;
  fine: Date;
  titolo: string;
  luogo: string | null;
  adesso: Date;
  /** Chi manda l'evento (RFC 5546 lo chiede sia per PUBLISH sia per CANCEL). */
  organizzatore: { nome: string; email: string };
  /** true per disdetta e annullamenti: l'evento va tolto. */
  annullato: boolean;
  /**
   * Il destinatario dell'email. Solo nell'annullamento, come ATTENDEE: RFC 5546 (3.2.5) chiede i
   * partecipanti nel CANCEL di un evento intero. Non nella pubblicazione (PUBLISH non ne ha). Un
   * indirizzo strano (spazi, separatori, a capo) si salta: non deve poter aggiungere righe.
   */
  partecipante?: string | null;
};

/** Un indirizzo da mettere in un URI mailto: senza spazi, virgolette, separatori né controlli. */
function indirizzoIcs(s: string | null | undefined): string | null {
  if (!s) return null;
  return /^[^\s"';:,<>\\@\u0000-\u001f\u007f]+@[^\s"';:,<>\\@\u0000-\u001f\u007f]+$/.test(s)
    ? s
    : null;
}

/** Il nome nel parametro CN: tra virgolette, senza virgolette né caratteri di controllo (RFC 5545, 3.2). */
function cn(s: string): string {
  return `"${s.replace(/["\u0000-\u001f\u007f]/g, '')}"`;
}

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
  // Stesso UID per lo stesso appuntamento: uno spostamento deciso dal salone aggiorna l'evento e
  // un annullamento lo toglie. SEQUENCE cresce nel tempo (secondi dal 2026), così la versione più
  // nuova vince: l'annullamento parte sempre dopo la conferma.
  const sequenza = Math.max(0, Math.floor((e.adesso.getTime() - Date.UTC(2026, 0, 1)) / 1000));
  const righe = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Galluccio Parrucchieri//Postino//IT',
    'CALSCALE:GREGORIAN',
    `METHOD:${e.annullato ? 'CANCEL' : 'PUBLISH'}`,
    'BEGIN:VEVENT',
    `UID:${testoIcs(e.appuntamentoId)}@galluccio-parrucchieri`,
    `DTSTAMP:${utc(e.adesso)}`,
    `SEQUENCE:${sequenza}`,
    `ORGANIZER;CN=${cn(e.organizzatore.nome)}:mailto:${e.organizzatore.email}`,
    ...(e.annullato && indirizzoIcs(e.partecipante)
      ? [`ATTENDEE;ROLE=REQ-PARTICIPANT;RSVP=FALSE:mailto:${e.partecipante}`]
      : []),
    `DTSTART:${utc(e.inizio)}`,
    `DTEND:${utc(e.fine)}`,
    `SUMMARY:${testoIcs(e.titolo)}`,
    ...(e.luogo ? [`LOCATION:${testoIcs(e.luogo)}`] : []),
    e.annullato ? 'STATUS:CANCELLED' : 'STATUS:CONFIRMED',
    e.annullato ? 'TRANSP:TRANSPARENT' : 'TRANSP:OPAQUE',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${righe.map(piega).join('\r\n')}\r\n`;
}
