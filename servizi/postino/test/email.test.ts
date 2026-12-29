import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Notifica } from '../src/coda.ts';
import type { ConfigurazioneEmail } from '../src/configurazione.ts';
import {
  componiEmail,
  creaInvioSmtp,
  creaSpedizioneEmail,
  erroreDiConfigurazione,
  esitoErrore,
} from '../src/email.ts';
import { creaIcs, piega, testoIcs } from '../src/ics.ts';
import { TIPI_NOTIFICA } from '../src/testi.ts';
import { avviaSmtpFinto } from './smtp-finto.ts';

const ADESSO = new Date('2026-12-11T09:00:00Z');
const n = (extra: Partial<Notifica> = {}): Notifica => ({
  id: '1',
  presa: 'p',
  tipo: 'confermata',
  appuntamentoId: '7d0c3c4e-0000-4000-8000-000000000001',
  inizio: new Date('2026-12-12T16:30:00Z'),
  fine: new Date('2026-12-12T17:00:00Z'),
  servizio: 'Taglio',
  barbiere: 'Luigi',
  fusoOrario: 'Europe/Rome',
  tentativi: 0,
  dispositivi: [],
  email: 'cliente@example.com',
  salone: { indirizzo: 'Via Roma 1', citta: '70100 Bari', telefono: '+390801234567' },
  ...extra,
});
const CONFIG = {
  nomeMittente: 'Galluccio Parrucchieri',
  sito: 'https://galluccio.example',
  mittente: 'noreply@galluccio.example',
};

let smtp: Awaited<ReturnType<typeof avviaSmtpFinto>>;
before(async () => (smtp = await avviaSmtpFinto()));
after(() => smtp.chiudi());
const configSmtp = (): ConfigurazioneEmail => ({
  host: '127.0.0.1',
  port: smtp.porta,
  tls: false,
  utente: 'u',
  password: 'p',
  ...CONFIG,
});

test('conferma: oggetto, testo con data completa e contatti del salone, allegato .ics', () => {
  const e = componiEmail(n(), CONFIG, ADESSO);
  assert.equal(e.a, 'cliente@example.com');
  assert.equal(e.oggetto, 'Prenotazione confermata: sabato 12 dicembre 2026 alle 17:30');
  assert.match(
    e.testo,
    /^Ciao,\nla tua prenotazione è confermata\.\n\nTaglio con Luigi\nsabato 12 dicembre 2026 alle 17:30\nVia Roma 1, 70100 Bari\nTelefono \+390801234567\n/,
  );
  assert.match(e.testo, /https:\/\/galluccio\.example/);
  assert.match(e.testo, /messaggio di servizio, non pubblicità/);
  assert.ok(e.ics?.includes('BEGIN:VEVENT'));
  assert.match(e.html, /src="cid:logo@galluccio-parrucchieri"/);
});

test('niente tracciamento (T5-16): nessuna immagine da scaricare, collegamenti solo al sito', () => {
  for (const tipo of TIPI_NOTIFICA) {
    const { html } = componiEmail(n({ tipo }), CONFIG, ADESSO);
    const immagini = [...html.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/g)].map((m) => m[1]);
    assert.deepEqual(immagini, ['cid:logo@galluccio-parrucchieri'], tipo);
    assert.doesNotMatch(html, /url\(|background=|<(link|script|iframe)\b/);
    for (const [, dove] of html.matchAll(/href="([^"]*)"/g))
      assert.match(dove ?? '', /^(https:\/\/galluccio\.example|tel:|mailto:)/, tipo);
  }
});

test("il pulsante apre proprio quell'appuntamento, l'elenco per i fissi, Prenota per gli annullati", () => {
  const id = '7d0c3c4e-0000-4000-8000-000000000001';
  const attesi: Partial<Record<(typeof TIPI_NOTIFICA)[number], [string, string]>> = {
    confermata: ['Sposta o disdici', `/appuntamenti/${id}`],
    spostata: ['Sposta o disdici', `/appuntamenti/${id}`],
    modificata_dal_salone: ['Sposta o disdici', `/appuntamenti/${id}`],
    disdetta: ['Prenota', '/prenota'],
    annullata_dal_salone: ['Prenota', '/prenota'],
    annullata_per_chiusura: ['Prenota', '/prenota'],
    serie_creata: ['I tuoi appuntamenti', '/appuntamenti'],
    serie_cambiata: ['I tuoi appuntamenti', '/appuntamenti'],
    serie_fermata: ['Prenota', '/prenota'],
  };
  for (const [tipo, [nome, dove]] of Object.entries(attesi)) {
    const messaggio = n({ tipo: tipo as (typeof TIPI_NOTIFICA)[number] });
    // La barra in fondo all'indirizzo del sito non raddoppia.
    const e = componiEmail(messaggio, { ...CONFIG, sito: `${CONFIG.sito}/` }, ADESSO);
    assert.ok(e.html.includes(`<a href="${CONFIG.sito}${dove}"`), tipo);
    assert.ok(e.html.includes(`>${nome}</a>`), tipo);
    assert.ok(e.testo.includes(`\n${nome}: ${CONFIG.sito}${dove}\n`), tipo);
    // Senza il sito niente pulsante, e il testo dice cosa fare.
    const senza = componiEmail(messaggio, { ...CONFIG, sito: null }, ADESSO);
    assert.doesNotMatch(senza.html, /href="(?!tel:)/, tipo);
    assert.match(senza.testo, /app|chiamaci/, tipo);
  }
});

test('il telefono del salone si tocca; uno senza cifre non si mostra', () => {
  const con = (telefono: string) =>
    componiEmail(n({ salone: { indirizzo: null, citta: 'Bari', telefono } }), CONFIG, ADESSO);
  const e = con('+39 080 123-4567');
  assert.match(e.html, /<br><a href="tel:\+390801234567"[^>]*>\+39 080 123-4567<\/a>/);
  assert.match(e.testo, /\nTelefono \+39 080 123-4567\n/);
  assert.doesNotMatch(con('"><script>').html + con('-').html, /tel:|<script>/);
});

test('ogni tipo ha il suo testo; .ics che aggiunge per conferme e modifiche, che toglie per disdette e annullamenti', () => {
  const aggiunge = ['confermata', 'spostata', 'modificata_dal_salone'];
  const toglie = ['disdetta', 'annullata_dal_salone', 'annullata_per_chiusura'];
  for (const tipo of TIPI_NOTIFICA) {
    const e = componiEmail(n({ tipo }), CONFIG, ADESSO);
    assert.ok(e.oggetto.length > 0 && e.oggetto.length < 80);
    assert.equal(e.ics !== null, aggiunge.includes(tipo) || toglie.includes(tipo), tipo);
    assert.equal(e.icsAnnullato, toglie.includes(tipo), tipo);
    if (e.ics !== null) {
      const metodo = toglie.includes(tipo) ? 'CANCEL' : 'PUBLISH';
      assert.match(e.ics, new RegExp(`\r\nMETHOD:${metodo}\r\n`), tipo);
    }
  }
  assert.equal(
    componiEmail(n({ tipo: 'annullata_dal_salone' }), CONFIG, ADESSO).oggetto,
    'Il salone ha annullato il tuo appuntamento',
  );
  assert.equal(
    componiEmail(n({ tipo: 'modificata_dal_salone' }), CONFIG, ADESSO).oggetto.startsWith(
      'Appuntamento cambiato: ',
    ),
    true,
  );
});

test('HTML: i nomi scritti dal gestionale non diventano codice', () => {
  const e = componiEmail(
    n({ servizio: '<script>alert(1)</script>', barbiere: 'A & "B"' }),
    CONFIG,
    ADESSO,
  );
  assert.doesNotMatch(e.html, /<script>/);
  assert.match(e.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; con A &amp; &quot;B&quot;/);
});

test('contatti del salone mancanti: niente righe vuote, niente "null"', () => {
  const e = componiEmail(
    n({ salone: { indirizzo: null, citta: ' ', telefono: null } }),
    { ...CONFIG, sito: null },
    ADESSO,
  );
  assert.doesNotMatch(e.testo + e.html + (e.ics ?? ''), /null|undefined/);
  assert.doesNotMatch(e.ics ?? '', /LOCATION/);
  assert.match(e.testo, /Per spostarla o disdirla usa l'app\. In allegato/);
});

test('senza indirizzo email non si compone niente', () => {
  assert.throws(() => componiEmail(n({ email: null }), CONFIG, ADESSO));
});

test('.ics: righe CRLF da al massimo 75 byte, caratteri speciali protetti, orari in UTC', () => {
  const ics = creaIcs({
    appuntamentoId: 'a1',
    inizio: new Date('2026-03-29T15:30:00Z'), // domenica del passaggio all'ora legale, 17:30 a Roma
    fine: new Date('2026-03-29T16:00:00Z'),
    titolo: 'Taglio, barba; e "rifinitura" con Lucà\nsecondo rigo ' + 'à'.repeat(60),
    luogo: 'Via Roma 1, Bari',
    adesso: ADESSO,
    organizzatore: { nome: 'Salone "Lucà"\n', email: 'noreply@galluccio.example' },
    annullato: false,
  });
  assert.ok(ics.endsWith('\r\n'));
  for (const riga of ics.split('\r\n')) assert.ok(Buffer.byteLength(riga) <= 75, riga);
  assert.doesNotMatch(ics.replace(/\r\n/g, ''), /[^\r]\n/);
  const srotolato = ics.replace(/\r\n /g, '');
  assert.match(srotolato, /DTSTART:20260329T153000Z\r\nDTEND:20260329T160000Z/);
  assert.match(srotolato, /SUMMARY:Taglio\\, barba\\; e "rifinitura" con Lucà\\nsecondo rigo/);
  assert.match(srotolato, /LOCATION:Via Roma 1\\, Bari/);
  assert.match(srotolato, /UID:a1@galluccio-parrucchieri/);
  assert.doesNotMatch(srotolato, /VALARM/);
  assert.match(srotolato, /ORGANIZER;CN="Salone Lucà":mailto:noreply@galluccio\.example\r\n/);
  assert.equal(testoIcs('a\\b\u0007'), 'a\\\\b');
  assert.equal(piega('x'.repeat(75)), 'x'.repeat(75));
});

test('.ics di annullamento: testo fisso, stesso UID della conferma, SEQUENCE più alta', () => {
  const app = '7d0c3c4e-0000-4000-8000-000000000001';
  const conferma = componiEmail(n({ appuntamentoId: app }), CONFIG, ADESSO).ics ?? '';
  const dopo = new Date('2026-12-11T10:00:00Z');
  const annullo = componiEmail(
    n({ appuntamentoId: app, tipo: 'annullata_per_chiusura' }),
    CONFIG,
    dopo,
  );
  assert.equal(
    annullo.ics,
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Galluccio Parrucchieri//Postino//IT',
      'CALSCALE:GREGORIAN',
      'METHOD:CANCEL',
      'BEGIN:VEVENT',
      `UID:${app}@galluccio-parrucchieri`,
      'DTSTAMP:20261211T100000Z',
      'SEQUENCE:29757600',
      'ORGANIZER;CN="Galluccio Parrucchieri":mailto:noreply@galluccio.example',
      'ATTENDEE;ROLE=REQ-PARTICIPANT;RSVP=FALSE:mailto:cliente@example.com',
      'DTSTART:20261212T163000Z',
      'DTEND:20261212T170000Z',
      'SUMMARY:Taglio con Luigi · Galluccio Parrucchieri',
      'LOCATION:Via Roma 1\\, 70100 Bari',
      'STATUS:CANCELLED',
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ].join('\r\n'),
  );
  const uid = (ics: string) => /\r\nUID:([^\r]+)/.exec(ics)?.[1];
  const sequenza = (ics: string) => Number(/\r\nSEQUENCE:(\d+)/.exec(ics)?.[1]);
  assert.equal(uid(conferma), uid(annullo.ics ?? ''));
  assert.ok(sequenza(annullo.ics ?? '') > sequenza(conferma));
  assert.match(conferma, /\r\nSTATUS:CONFIRMED\r\n/);
  // La pubblicazione non ha partecipanti; un indirizzo che porterebbe righe nuove si salta.
  assert.doesNotMatch(conferma, /ATTENDEE/);
  const strano = componiEmail(
    n({ appuntamentoId: app, tipo: 'disdetta', email: 'a@b.it\r\nATTENDEE:mailto:x@y.it' }),
    CONFIG,
    dopo,
  );
  assert.doesNotMatch(strano.ics ?? '', /ATTENDEE/);
  assert.match(strano.ics ?? '', /\r\nMETHOD:CANCEL\r\n/);
  // Nessun motivo della chiusura nell'email né nel calendario (GDPR: può essere personale).
  assert.doesNotMatch(annullo.testo + annullo.html + (annullo.ics ?? ''), /motivo|malattia/i);
});

test('esiti degli errori SMTP', () => {
  assert.equal(esitoErrore({ responseCode: 550, command: 'RCPT TO' }).tipo, 'definitivo');
  assert.equal(esitoErrore({ responseCode: 554, command: 'DATA' }).tipo, 'definitivo');
  // 5xx che dipende dalla nostra configurazione: si riprova e si segnala.
  for (const command of ['MAIL FROM', 'CONN', 'EHLO', 'AUTH PLAIN', '']) {
    assert.equal(esitoErrore({ responseCode: 550, command }).tipo, 'temporaneo', command);
    assert.ok(erroreDiConfigurazione({ responseCode: 550, command }), command);
  }
  assert.ok(!erroreDiConfigurazione({ responseCode: 550, command: 'RCPT TO' }));
  assert.ok(!erroreDiConfigurazione({ responseCode: 451, command: 'MAIL FROM' }));
  assert.ok(erroreDiConfigurazione({ code: 'EAUTH' }));
  assert.equal(esitoErrore({ responseCode: 451 }).tipo, 'temporaneo');
  assert.equal(esitoErrore({ code: 'EAUTH', responseCode: 535 }).tipo, 'temporaneo');
  assert.equal(esitoErrore({ code: 'ECONNECTION' }).tipo, 'temporaneo');
  assert.equal(esitoErrore({ code: 'ETIMEDOUT' }).tipo, 'temporaneo');
  assert.equal(esitoErrore({ code: 'EENVELOPE' }).tipo, 'definitivo');
  assert.equal(esitoErrore('strano').tipo, 'temporaneo');
  const e = esitoErrore(
    Object.assign(new Error('550 <mario@example.com> sconosciuto'), {
      responseCode: 550,
      command: 'RCPT TO',
    }),
  );
  assert.equal(e.tipo === 'definitivo' && e.errore, '550 <[email]> sconosciuto');
});

test('SMTP vero (finto): spedisce testo, HTML, logo e .ics', async () => {
  smtp.rispondiRcpt('250 ok');
  const esito = await creaSpedizioneEmail(configSmtp())(n(), ADESSO);
  assert.deepEqual(esito, { tipo: 'inviata' });
  const r = smtp.ricevute.at(-1);
  assert.ok(r);
  assert.match(r.a[0] ?? '', /cliente@example\.com/);
  assert.match(r.grezza, /Content-Type: text\/plain/);
  assert.match(r.grezza, /Content-Type: text\/html/);
  assert.match(r.grezza, /Content-Type: image\/png/);
  assert.match(r.grezza, /Content-Type: text\/calendar; charset=utf-8; method=PUBLISH/);
  assert.match(r.grezza, /Content-Type: application\/ics; name=appuntamento\.ics/);
  assert.match(r.grezza, /From: Galluccio Parrucchieri <noreply@galluccio\.example>/);
});

test("SMTP: l'annullamento porta il calendario con method=CANCEL", async () => {
  smtp.rispondiRcpt('250 ok');
  const esito = await creaSpedizioneEmail(configSmtp())(n({ tipo: 'disdetta' }), ADESSO);
  assert.deepEqual(esito, { tipo: 'inviata' });
  const r = smtp.ricevute.at(-1);
  assert.match(r?.grezza ?? '', /Content-Type: text\/calendar; charset=utf-8; method=CANCEL/);
  assert.doesNotMatch(r?.grezza ?? '', /method=PUBLISH/);
});

test('SMTP: le email senza calendario non hanno parti text/calendar', async () => {
  smtp.rispondiRcpt('250 ok');
  await creaSpedizioneEmail(configSmtp())(n({ tipo: 'serie_fermata' }), ADESSO);
  assert.doesNotMatch(smtp.ricevute.at(-1)?.grezza ?? '', /text\/calendar|application\/ics/);
});

test('SMTP: indirizzo rifiutato è definitivo, 451 temporaneo, server spento temporaneo', async () => {
  const spedisci = creaSpedizioneEmail(configSmtp());
  smtp.rispondiRcpt('550 5.1.1 utente inesistente');
  assert.equal((await spedisci(n(), ADESSO)).tipo, 'definitivo');
  smtp.rispondiRcpt('451 4.7.1 riprova più tardi');
  assert.equal((await spedisci(n(), ADESSO)).tipo, 'temporaneo');
  smtp.rispondiRcpt('250 ok');
  const spento = creaSpedizioneEmail({ ...configSmtp(), port: 1 });
  const e = await spento(n(), ADESSO);
  assert.equal(e.tipo, 'temporaneo');
  assert.doesNotMatch(JSON.stringify(e), /cliente@example\.com/);
});

test('SMTP: mittente rifiutato (MAIL FROM 550) è temporaneo e finisce nel registro come errore', async () => {
  const righe: { livello: string; evento: string; campi?: Record<string, unknown> }[] = [];
  const spedisci = creaSpedizioneEmail(configSmtp(), undefined, (livello, evento, campi) =>
    righe.push({ livello, evento, ...(campi ? { campi } : {}) }),
  );
  smtp.rispondiMail('550 5.7.1 mittente non verificato');
  try {
    assert.equal((await spedisci(n(), ADESSO)).tipo, 'temporaneo');
  } finally {
    smtp.rispondiMail('250 ok');
  }
  assert.equal(righe.length, 1);
  assert.equal(righe[0]?.livello, 'errore');
  assert.equal(righe[0]?.evento, 'smtp_configurazione');
  assert.equal(righe[0]?.campi?.['comando'], 'MAIL FROM');
  assert.doesNotMatch(JSON.stringify(righe), /cliente@example\.com|noreply@galluccio/);
  // Un destinatario rifiutato non è un problema nostro: niente errore nel registro.
  smtp.rispondiRcpt('550 5.1.1 utente inesistente');
  try {
    assert.equal((await spedisci(n(), ADESSO)).tipo, 'definitivo');
  } finally {
    smtp.rispondiRcpt('250 ok');
  }
  assert.equal(righe.length, 1);
});

test('creaInvioSmtp: con TLS chiesto, un server senza STARTTLS viene rifiutato', async () => {
  const invia = creaInvioSmtp({ ...configSmtp(), tls: true });
  await assert.rejects(invia(componiEmail(n(), CONFIG, ADESSO)));
});
