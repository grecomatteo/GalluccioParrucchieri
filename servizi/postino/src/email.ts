// Email di servizio (PR 4b): conferma, spostamento, disdetta e avvisi del salone, più l'avviso agli
// account inattivi (migrazione 0029) e gli avvisi promozionali (migrazione 0086), via SMTP di Sweego (VPS-02). Testo semplice più HTML minimo
// con il logo; allegato .ics per conferma e spostamento. L'indirizzo arriva da prendi_lotto (o da
// prendi_avvisi_inattivita) al momento dell'invio e non si salva da nessuna parte: né nella coda,
// né nei log, né negli errori (pulisciErrore).

import { readFileSync } from 'node:fs';
import nodemailer from 'nodemailer';
import type { Messaggio, NotificaAvviso, NotificaGiornata } from './coda.ts';
import type { ConfigurazioneEmail } from './configurazione.ts';
import type { EsitoEmail } from './esiti.ts';
import { creaIcs } from './ics.ts';
import { logMuto, pulisciErrore, type Log } from './log.ts';
import type { AvvisoInattivita, EsitoSpedizioneAvviso } from './inattivi.ts';
import {
  indirizzoSalone,
  testoEmail,
  testoEmailGiornata,
  testoEmailInattivita,
  type Pulsante,
  type Salone,
  type TipoNotifica,
} from './testi.ts';

const LOGO_CID = 'logo@galluccio-parrucchieri';
const LOGO = readFileSync(new URL('../risorse/logo.png', import.meta.url));

export type Email = {
  a: string;
  oggetto: string;
  testo: string;
  html: string;
  ics: string | null;
  /** true se il .ics cancella l'evento (METHOD:CANCEL). */
  icsAnnullato?: boolean;
  /** Indirizzo per smettere (List-Unsubscribe), solo negli avvisi. */
  disiscrizione?: string;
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

/** Il pulsante delle email: scuro come quello dell'app, largo abbastanza per il pollice. */
function pulsanteHtml(indirizzo: string, testo: string): string {
  return `
<p style="margin:24px 0"><a href="${html(indirizzo)}" style="display:inline-block;padding:14px 24px;background:#1a1a1a;color:#ffffff;border-radius:8px;text-decoration:none">${html(testo)}</a></p>`;
}

/** Indirizzo e telefono del salone, solo quelli scritti nel gestionale. Il telefono si tocca. */
function contattiSalone(salone: Salone): { testo: string[]; html: string } {
  const luogo = indirizzoSalone(salone);
  const telefono = salone.telefono?.trim();
  const numero = telefono?.replace(/[^\d+]/g, '');
  const chiama = numero
    ? `<a href="tel:${numero}" style="color:#1a1a1a">${html(telefono!)}</a>`
    : null;
  return {
    testo: [...(luogo ? [luogo] : []), ...(numero ? [`Telefono ${telefono}`] : [])],
    html: [luogo ? html(luogo) : null, chiama]
      .filter((x) => x !== null)
      .map((x) => `<br>${x}`)
      .join(''),
  };
}

/**
 * Il .ics di ogni tipo: conferma, spostamento e modifica del salone aggiungono o aggiornano
 * l'evento; disdetta e annullamenti lo tolgono (stesso UID). Le notifiche ai barbieri sono solo
 * push e le serie non sono un evento solo: niente .ics.
 */
const CALENDARIO: Record<TipoNotifica, 'pubblica' | 'annulla' | null> = {
  confermata: 'pubblica',
  spostata: 'pubblica',
  modificata_dal_salone: 'pubblica',
  disdetta: 'annulla',
  annullata_dal_salone: 'annulla',
  annullata_per_chiusura: 'annulla',
  promemoria_giorno_prima: null,
  promemoria_ora_prima: null,
  staff_nuova: null,
  staff_spostata: null,
  staff_disdetta: null,
  serie_creata: null,
  serie_cambiata: null,
  serie_fermata: null,
};

/** La pagina del sito che apre il pulsante di un'email d'appuntamento. */
function percorso(dove: Pulsante['dove'], appuntamentoId: string): string {
  if (dove === 'appuntamento') return `/appuntamenti/${encodeURIComponent(appuntamentoId)}`;
  return dove === 'appuntamenti' ? '/appuntamenti' : '/prenota';
}

/** Compone l'email di un messaggio della coda. */
export function componiEmail(
  n: Messaggio,
  config: Pick<ConfigurazioneEmail, 'nomeMittente' | 'sito' | 'mittente'>,
  adesso: Date,
): Email {
  if (!n.email) throw new Error('Messaggio senza indirizzo email');
  if (n.tipo === 'premio_pronto') throw new Error('La carta piena si annuncia solo sul telefono');
  if (n.tipo === 'fine_giornata') return componiEmailGiornata(n, n.email, config);
  if (n.tipo === 'avviso') return componiEmailAvviso(n, n.email, config);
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
      serie: n.serie ?? null,
    },
    adesso,
  );
  const luogo = indirizzoSalone(n.salone);
  const contatti = contattiSalone(n.salone);
  const indirizzo =
    t.pulsante && config.sito
      ? config.sito.replace(/\/+$/, '') + percorso(t.pulsante.dove, n.appuntamentoId)
      : null;
  const piede =
    'Ricevi questa email perché hai un appuntamento da noi: è un messaggio di servizio, non pubblicità.';

  const testo = [
    'Ciao,',
    t.apertura,
    '',
    t.appuntamento,
    t.quando,
    ...contatti.testo,
    '',
    ...(t.pulsante && indirizzo ? [`${t.pulsante.testo}: ${indirizzo}`, ''] : []),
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
<strong>${html(t.appuntamento)}</strong><br>${html(t.quando)}${contatti.html}</p>${t.pulsante && indirizzo ? pulsanteHtml(indirizzo, t.pulsante.testo) : ''}
<p style="margin:0 0 24px">${html(t.chiusura)}</p>
<p style="margin:0 0 24px">${html(config.nomeMittente)}</p>
<p style="margin:0;color:#595959;font-size:13px">${html(piede)}</p>
</div></body></html>`;

  const calendario = CALENDARIO[n.tipo];
  return {
    a: n.email,
    oggetto: t.oggetto,
    testo,
    html: corpo,
    ics: calendario
      ? creaIcs({
          appuntamentoId: n.appuntamentoId,
          inizio: n.inizio,
          fine: n.fine,
          titolo: `${t.appuntamento} · ${config.nomeMittente}`,
          luogo,
          adesso,
          organizzatore: { nome: config.nomeMittente, email: config.mittente },
          annullato: calendario === 'annulla',
          partecipante: n.email,
        })
      : null,
    icsAnnullato: calendario === 'annulla',
  };
}

/** Il promemoria al proprietario: data e numero, mai i nomi dei clienti (migrazione 0065). */
function componiEmailGiornata(
  n: NotificaGiornata,
  a: string,
  config: Pick<ConfigurazioneEmail, 'nomeMittente' | 'sito'>,
): Email {
  const t = testoEmailGiornata({ ...n, sito: config.sito });
  const piede =
    "Ricevi questa email perché gestisci il salone: puoi spegnerla dalle notifiche, nell'app.";
  const testo = ['Ciao,', t.apertura, '', t.chiusura, '', config.nomeMittente, '', piede].join(
    '\n',
  );
  const corpo = `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${html(t.oggetto)}</title></head>
<body style="margin:0;padding:24px;background:#ffffff;color:#1a1a1a;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:520px;margin:0 auto">
<img src="cid:${LOGO_CID}" width="180" height="118" alt="${html(config.nomeMittente)}" style="display:block;margin:0 0 24px">
<p style="margin:0 0 16px">Ciao,<br>${html(t.apertura)}</p>
<p style="margin:0 0 24px">${html(t.chiusura)}</p>
<p style="margin:0 0 24px">${html(config.nomeMittente)}</p>
<p style="margin:0;color:#595959;font-size:13px">${html(piede)}</p>
</div></body></html>`;
  return { a, oggetto: t.oggetto, testo, html: corpo, ics: null };
}

const PULSANTI = {
  prenota: { testo: 'Prenota', percorso: '/prenota' },
  vetrina: { testo: 'Guarda la vetrina', percorso: '/vetrina' },
} as const;

/**
 * Un avviso del salone (migrazione 0086). È pubblicità: senza il collegamento per smettere non
 * parte. Il gettone sta dopo "#", così non arriva nei registri del sito (T5-05).
 */
function componiEmailAvviso(
  n: NotificaAvviso,
  a: string,
  config: Pick<ConfigurazioneEmail, 'nomeMittente' | 'sito'>,
): Email {
  if (!config.sito || !n.gettone) throw new Error('Avviso senza collegamento per smettere');
  const sito = config.sito.replace(/\/+$/, '');
  const disiscrizione = `${sito}/disiscrizione#g=${n.gettone}`;
  const pulsante = n.azione ? PULSANTI[n.azione] : null;
  const contatti = contattiSalone(n.salone);
  const piede = 'Ricevi questa email perché hai scelto offerte e sorprese dal salone.';
  const smetti = 'Non riceverne più';
  const testo = [
    n.testo,
    '',
    ...(pulsante ? [`${pulsante.testo}: ${sito}${pulsante.percorso}`, ''] : []),
    config.nomeMittente,
    ...contatti.testo,
    '',
    piede,
    `${smetti}: ${disiscrizione}`,
  ].join('\n');
  const corpo = `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${html(n.titolo)}</title></head>
<body style="margin:0;padding:24px;background:#ffffff;color:#1a1a1a;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:520px;margin:0 auto">
<img src="cid:${LOGO_CID}" width="180" height="118" alt="${html(config.nomeMittente)}" style="display:block;margin:0 0 24px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">${html(n.titolo)}</h1>
<p style="margin:0 0 24px">${html(n.testo)}</p>${pulsante ? pulsanteHtml(sito + pulsante.percorso, pulsante.testo) : ''}
<p style="margin:0 0 24px">${html(config.nomeMittente)}${contatti.html}</p>
<p style="margin:0;color:#595959;font-size:13px">${html(piede)}<br><a href="${html(disiscrizione)}" style="color:#595959">${smetti}</a></p>
</div></body></html>`;
  return { a, oggetto: n.titolo, testo, html: corpo, ics: null, disiscrizione };
}

/** Compone l'email di avviso a un account inattivo (T2-13, migrazione 0029). */
export function componiEmailInattivita(
  a: AvvisoInattivita,
  config: Pick<ConfigurazioneEmail, 'nomeMittente'>,
): Email {
  if (!a.email) throw new Error('Avviso senza indirizzo email');
  const t = testoEmailInattivita({
    nome: a.nome,
    cancellazioneDal: a.cancellazioneDal,
    fusoOrario: a.fusoOrario,
    nomeSalone: config.nomeMittente,
  });
  const contatti = contattiSalone(a.salone);
  const piede =
    "Ricevi questa email perché hai un account nell'app del salone: è un messaggio di servizio, non pubblicità.";
  const testo = [
    t.saluto,
    ...t.paragrafi.flatMap((p) => [p, '']),
    config.nomeMittente,
    ...contatti.testo,
    '',
    piede,
  ].join('\n');
  const corpo = `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${html(t.oggetto)}</title></head>
<body style="margin:0;padding:24px;background:#ffffff;color:#1a1a1a;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:520px;margin:0 auto">
<img src="cid:${LOGO_CID}" width="180" height="118" alt="${html(config.nomeMittente)}" style="display:block;margin:0 0 24px">
<p style="margin:0 0 16px">${html(t.saluto)}<br>${html(t.paragrafi[0] ?? '')}</p>
${t.paragrafi
  .slice(1)
  .map((p) => `<p style="margin:0 0 16px">${html(p)}</p>`)
  .join('\n')}
<p style="margin:8px 0 24px">${html(config.nomeMittente)}${contatti.html}</p>
<p style="margin:0;color:#595959;font-size:13px">${html(piede)}</p>
</div></body></html>`;
  return { a: a.email, oggetto: t.oggetto, testo, html: corpo, ics: null };
}

type ErroreSmtp = { responseCode: number | null; code: string; command: string };

function leggiErrore(e: unknown): ErroreSmtp {
  const x = (typeof e === 'object' && e !== null ? e : {}) as {
    responseCode?: unknown;
    code?: unknown;
    command?: unknown;
  };
  return {
    responseCode: typeof x.responseCode === 'number' ? x.responseCode : null,
    code: typeof x.code === 'string' ? x.code : '',
    command: typeof x.command === 'string' ? x.command : '',
  };
}

/**
 * Errore che dipende dal nostro lato (credenziali, mittente o dominio non verificati, server che
 * ci rifiuta al saluto) e non dal destinatario: si riprova, ma va segnalato come errore.
 */
export function erroreDiConfigurazione(e: unknown): boolean {
  const { responseCode, code, command } = leggiErrore(e);
  if (code === 'EAUTH') return true;
  return responseCode !== null && responseCode >= 500 && !/^(RCPT TO|DATA)$/.test(command);
}

/**
 * Errore del server SMTP → esito. Definitivo solo quando riguarda questa email: un 5xx sul
 * destinatario (RCPT TO) o sul messaggio (DATA), oppure un indirizzo o un messaggio che nodemailer
 * scarta prima di spedire. Tutto il resto (4xx, rete, tempo scaduto, credenziali, 5xx su MAIL FROM o
 * al saluto) si sistema dalla nostra parte: temporaneo.
 */
export function esitoErrore(e: unknown): Extract<EsitoEmail, { errore: string }> {
  const { responseCode, code, command } = leggiErrore(e);
  const errore = pulisciErrore(e);
  if (responseCode !== null && responseCode >= 500 && /^(RCPT TO|DATA)$/.test(command))
    return { tipo: 'definitivo', errore };
  if (responseCode === null && (code === 'EENVELOPE' || code === 'EMESSAGE'))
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
      ...(e.disiscrizione ? { list: { unsubscribe: e.disiscrizione } } : {}),
      attachments: [
        { filename: 'logo.png', content: LOGO, contentType: 'image/png', cid: LOGO_CID },
      ],
      // Il .ics come parte text/calendar con il suo metodo (RFC 6047), più lo stesso file in
      // allegato: è la forma che Gmail, Outlook e Mail di Apple riconoscono come invito o
      // annullamento, e così l'evento si aggiunge o sparisce dal calendario.
      ...(e.ics
        ? {
            icalEvent: {
              filename: 'appuntamento.ics',
              method: e.icsAnnullato === true ? 'CANCEL' : 'PUBLISH',
              content: e.ics,
            },
          }
        : {}),
    });
  };
}

/** Un avviso senza il collegamento per smettere non parte (T5-05): il motivo, o null se va bene. */
export function senzaCollegamento(
  n: Messaggio,
  config: Pick<ConfigurazioneEmail, 'sito'>,
): string | null {
  return n.tipo === 'avviso' && (!config.sito || !n.gettone)
    ? 'avviso senza collegamento per smettere'
    : null;
}

/**
 * La spedizione che usa il postino: compone, invia, traduce l'errore. Un errore di configurazione
 * (vedi sopra) finisce nel registro come `errore`, così fa scattare un allarme prima che i quattro
 * tentativi si esauriscano.
 */
export function creaSpedizioneEmail(
  config: ConfigurazioneEmail,
  invia: InviaEmail = creaInvioSmtp(config),
  log: Log = logMuto,
) {
  return async (n: Messaggio, adesso: Date): Promise<EsitoEmail> => {
    // Definitivo, non un errore da riprovare: quello fermerebbe anche gli altri avvisi del giro.
    const impossibile = senzaCollegamento(n, config);
    if (impossibile !== null) return { tipo: 'definitivo', errore: impossibile };
    try {
      await invia(componiEmail(n, config, adesso));
      return { tipo: 'inviata' };
    } catch (e) {
      const esito = esitoErrore(e);
      if (erroreDiConfigurazione(e))
        log('errore', 'smtp_configurazione', {
          id: n.id,
          comando: leggiErrore(e).command || null,
          errore: esito.errore,
        });
      return esito;
    }
  };
}

/**
 * Errore del server SMTP → esito di un avviso di inattività. Più prudente di esitoErrore, perché
 * un avviso chiuso porta a eliminare l'account: 'rifiutato' solo per un 5xx sul destinatario
 * (RCPT TO), l'unico errore che dice qualcosa dell'indirizzo. Un 5xx sul messaggio (DATA), un
 * messaggio che nodemailer scarta e ogni altro errore dipendono da noi: temporaneo.
 */
export function esitoErroreAvviso(e: unknown): Exclude<EsitoSpedizioneAvviso, { tipo: 'inviata' }> {
  const { responseCode, command } = leggiErrore(e);
  const errore = pulisciErrore(e);
  if (responseCode !== null && responseCode >= 500 && command === 'RCPT TO')
    return { tipo: 'rifiutato', errore };
  return { tipo: 'temporaneo', errore };
}

/** La spedizione degli avvisi agli account inattivi: come creaSpedizioneEmail, senza id nel registro. */
export function creaSpedizioneAvvisi(
  config: ConfigurazioneEmail,
  invia: InviaEmail = creaInvioSmtp(config),
  log: Log = logMuto,
) {
  return async (a: AvvisoInattivita): Promise<EsitoSpedizioneAvviso> => {
    try {
      await invia(componiEmailInattivita(a, config));
      return { tipo: 'inviata' };
    } catch (e) {
      const esito = esitoErroreAvviso(e);
      if (erroreDiConfigurazione(e))
        log('errore', 'smtp_configurazione', {
          comando: leggiErrore(e).command || null,
          errore: esito.errore,
        });
      return esito;
    }
  };
}
