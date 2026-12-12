// Email di servizio (PR 4b): conferma, spostamento, disdetta e avvisi del salone, via SMTP di
// Sweego (VPS-02). Testo semplice più HTML minimo con il logo; allegato .ics per conferma e
// spostamento. L'indirizzo arriva da prendi_lotto al momento dell'invio e non si salva da nessuna
// parte: né nella coda, né nei log, né negli errori (pulisciErrore).

import { readFileSync } from 'node:fs';
import nodemailer from 'nodemailer';
import type { Notifica } from './coda.ts';
import type { ConfigurazioneEmail } from './configurazione.ts';
import type { EsitoEmail } from './esiti.ts';
import { creaIcs } from './ics.ts';
import { pulisciErrore } from './log.ts';
import { indirizzoSalone, testoEmail } from './testi.ts';

const LOGO_CID = 'logo@galluccio-parrucchieri';
const LOGO = readFileSync(new URL('../risorse/logo.png', import.meta.url));

export type Email = {
  a: string;
  oggetto: string;
  testo: string;
  html: string;
  ics: string | null;
};

/** Spedisce un'email; lancia l'errore del server SMTP (con responseCode e code di nodemailer). */
export type InviaEmail = (e: Email) => Promise<void>;

function html(testo: string): string {
  return testo
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Compone l'email di un messaggio della coda. */
export function componiEmail(
  n: Notifica,
  config: Pick<ConfigurazioneEmail, 'nomeMittente' | 'sito'>,
  adesso: Date,
): Email {
  if (!n.email) throw new Error('Messaggio senza indirizzo email');
  const t = testoEmail(
    {
      tipo: n.tipo,
      inizio: n.inizio,
      servizio: n.servizio,
      barbiere: n.barbiere,
      fusoOrario: n.fusoOrario,
      salone: n.salone,
      nomeSalone: config.nomeMittente,
      sito: config.sito,
    },
    adesso,
  );
  const luogo = indirizzoSalone(n.salone);
  const telefono = n.salone.telefono;
  const contatti = [luogo, telefono ? `Telefono ${telefono}` : null].filter(
    (x): x is string => x !== null,
  );
  const piede =
    'Ricevi questa email perché hai un appuntamento da noi: è un messaggio di servizio, non pubblicità.';

  const testo = [
    'Ciao,',
    t.apertura,
    '',
    t.appuntamento,
    t.quando,
    ...contatti,
    '',
    t.chiusura,
    '',
    config.nomeMittente,
    '',
    piede,
  ].join('\n');

  const corpo = `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${html(t.oggetto)}</title></head>
<body style="margin:0;padding:24px;background:#ffffff;color:#1a1a1a;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:520px;margin:0 auto">
<img src="cid:${LOGO_CID}" width="180" height="118" alt="${html(config.nomeMittente)}" style="display:block;margin:0 0 24px">
<p style="margin:0 0 16px">Ciao,<br>${html(t.apertura)}</p>
<p style="margin:0 0 16px;padding:16px;border:1px solid #d9d9d9;border-radius:8px">
<strong>${html(t.appuntamento)}</strong><br>${html(t.quando)}${contatti.map((c) => `<br>${html(c)}`).join('')}</p>
<p style="margin:0 0 24px">${html(t.chiusura)}</p>
<p style="margin:0 0 24px">${html(config.nomeMittente)}</p>
<p style="margin:0;color:#595959;font-size:13px">${html(piede)}</p>
</div></body></html>`;

  const conCalendario = n.tipo === 'confermata' || n.tipo === 'spostata';
  return {
    a: n.email,
    oggetto: t.oggetto,
    testo,
    html: corpo,
    ics: conCalendario
      ? creaIcs({
          appuntamentoId: n.appuntamentoId,
          inizio: n.inizio,
          fine: n.fine,
          titolo: `${t.appuntamento} · ${config.nomeMittente}`,
          luogo,
          adesso,
        })
      : null,
  };
}

/**
 * Errore del server SMTP → esito. 4xx, rete, tempo scaduto e credenziali rifiutate (si sistemano
 * dalla configurazione) sono temporanei; un 5xx sul destinatario o sul messaggio è definitivo.
 */
export function esitoErrore(e: unknown): EsitoEmail {
  const x = (typeof e === 'object' && e !== null ? e : {}) as {
    responseCode?: unknown;
    code?: unknown;
  };
  const codice = typeof x.responseCode === 'number' ? x.responseCode : null;
  const tipo = typeof x.code === 'string' ? x.code : '';
  const errore = pulisciErrore(e);
  if (tipo === 'EAUTH') return { tipo: 'temporaneo', errore };
  if (codice !== null && codice >= 500) return { tipo: 'definitivo', errore };
  if (codice === null && (tipo === 'EENVELOPE' || tipo === 'EMESSAGE'))
    return { tipo: 'definitivo', errore };
  return { tipo: 'temporaneo', errore };
}

/** Il trasporto vero, con nodemailer. */
export function creaInvioSmtp(config: ConfigurazioneEmail): InviaEmail {
  const trasporto = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.tls && config.port === 465,
    requireTLS: config.tls && config.port !== 465,
    ignoreTLS: !config.tls,
    tls: { minVersion: 'TLSv1.2' },
    auth: { user: config.utente, pass: config.password },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  return async (e) => {
    await trasporto.sendMail({
      from: { name: config.nomeMittente, address: config.mittente },
      to: e.a,
      subject: e.oggetto,
      text: e.testo,
      html: e.html,
      attachments: [
        { filename: 'logo.png', content: LOGO, contentType: 'image/png', cid: LOGO_CID },
        ...(e.ics
          ? [
              {
                filename: 'appuntamento.ics',
                content: e.ics,
                contentType: 'text/calendar; charset=utf-8; method=PUBLISH',
              },
            ]
          : []),
      ],
    });
  };
}

/** La spedizione che usa il postino: compone, invia, traduce l'errore. */
export function creaSpedizioneEmail(
  config: ConfigurazioneEmail,
  invia: InviaEmail = creaInvioSmtp(config),
) {
  return async (n: Notifica, adesso: Date): Promise<EsitoEmail> => {
    try {
      await invia(componiEmail(n, config, adesso));
      return { tipo: 'inviata' };
    } catch (e) {
      return esitoErrore(e);
    }
  };
}
