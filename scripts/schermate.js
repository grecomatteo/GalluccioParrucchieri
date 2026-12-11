#!/usr/bin/env node
// Schermate e controllo di leggibilità del sito, ripetibili (npm run schermate).
//
// Esporta il sito con un backend finto, lo apre con Playwright a più grandezze (telefono piccolo,
// telefono, telefono grande, Android con le barre di sistema, tablet, computer, computer con lo
// zoom al 200%) e fotografa ogni
// schermata e ogni stato: visitatore e cliente, caricamento, errore, moduli con gli errori,
// pannello dell'eliminazione. Le risposte del backend arrivano da dati di prova scritti qui sotto
// (mai dal database vero): ogni giro dà le stesse immagini, anche in CI e senza Docker.
//
// Su ogni schermata controlla anche:
// - nessun elemento esce di lato dallo schermo (WCAG 1.4.10, riflusso) → errore;
// - nessun errore della pagina (eccezioni non gestite) → errore;
// - con le barre di sistema simulate (grandezza "android"), scorrendo la pagina dall'inizio alla
//   fine: nessun contenuto che scorre visibile sotto la barra di stato, né sotto o ai lati della
//   barra del menu che galleggia (DESIGN.md, "Zone di sistema") → errore;
// - aree toccabili sotto i 44 punti (DESIGN.md) e testi tagliati con i puntini → avviso.
// Il riepilogo va in console e in `schermate/rapporto.json`; con un errore il comando esce con 1.
//
// Uso:
//   npx playwright install chromium        (una volta: scarica il browser)
//   npm run schermate                     tutte le grandezze
//   npm run schermate -- --solo telefono  una grandezza (o più, separate da virgola)
//   npm run schermate -- --senza-export   riusa l'export già fatto in dist-schermate/
'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const radice = path.resolve(__dirname, '..');
const cartellaExport = path.join(radice, 'dist-schermate');
const cartellaUscita = path.join(radice, 'schermate');

// Il backend finto: un indirizzo che nessuno ascolta, intercettato da Playwright.
const backend = 'http://127.0.0.1:54399';
const chiaveFinta = 'chiave-pubblicabile-finta-per-le-schermate';
// supabase-js salva la sessione sotto `sb-<prima parte del nome dell'host>-auth-token`.
const nomeSessione = `sb-${new URL(backend).hostname.split('.')[0]}-auth-token`;

// Mercoledì 9 dicembre 2026, 9:41 a Roma: lo stesso giorno delle anteprime approvate.
const adesso = new Date('2026-12-09T09:41:00+01:00');

const grandezze = [
  { nome: 'telefono-piccolo', larghezza: 320, altezza: 568, scala: 2, telefono: true },
  { nome: 'telefono', larghezza: 390, altezza: 844, scala: 2, telefono: true },
  { nome: 'telefono-grande', larghezza: 430, altezza: 932, scala: 2, telefono: true },
  { nome: 'tablet', larghezza: 820, altezza: 1180, scala: 2, telefono: true },
  // Un Pixel 6 con le barre di sistema: barra di stato in alto, barra dei gesti in basso. Il
  // browser non le ha: le simula `simulaBarreDiSistema`, che dà all'app i loro margini.
  {
    nome: 'android',
    larghezza: 412,
    altezza: 915,
    scala: 2,
    telefono: true,
    barre: { alto: 40, basso: 24 },
  },
  { nome: 'computer', larghezza: 1440, altezza: 900, scala: 1, telefono: false },
  // Un computer da 1280 × 800 con lo zoom del browser al 200% (WCAG 1.4.4, testo ingrandito).
  { nome: 'zoom-200', larghezza: 640, altezza: 400, scala: 2, telefono: false },
];

// ---------------------------------------------------------------------------------------------
// Dati di prova del backend

const idCliente = '00000000-0000-4000-8000-000000000001';
const emailCliente = 'marco.rossi@esempio.it';

// Dati del salone dal profilo Instagram (indicati da Matteo l'11/12/2026). Servizi, prezzi e
// pausa pranzo non sono ancora confermati: restano quelli delle anteprime approvate.
const impostazioni = {
  fuso_orario: 'Europe/Rome',
  giorni_prenotabili: 60,
  ore_limite_modifica: 3,
  indirizzo: 'Via Vanvitelli 2',
  citta: 'Mercato San Severino',
  telefono: '+393338772310',
  whatsapp: '+393338772310',
  instagram: 'galluccioparrucchieri',
  latitudine: null,
  longitudine: null,
};

// Da martedì a sabato, 8:30-20:30.
const orari = [2, 3, 4, 5, 6].map((giorno) => ({
  giorno_settimana: giorno,
  inizio: '08:30:00',
  fine: '20:30:00',
}));
// Gli orari dei prossimi sette giorni, come li dà `orari_salone` (migrazione 0026, periodi di
// orario): una riga per giorno aperto, con la data.
const orariSalone = Array.from({ length: 7 }, (_, i) => {
  const giorno = new Date(Date.UTC(2026, 11, 9 + i));
  const giornoSettimana = giorno.getUTCDay();
  const fascia = orari.find((o) => o.giorno_settimana === giornoSettimana);
  return fascia && { giorno: giorno.toISOString().slice(0, 10), ...fascia };
}).filter(Boolean);

// I barbieri del salone (Matteo, 11/12/2026): nome e iniziale del cognome, senza specialità
// (decisione T1-20: la colonna resta vuota). Il nome mostrato è quello scritto nel database.
const barbieri = [
  {
    id: 'b0000001-0000-4000-8000-000000000000',
    nome: 'Luigi G.',
    specialita: '',
    foto_percorso: null,
  },
  {
    id: 'b0000002-0000-4000-8000-000000000000',
    nome: 'Vincenzo V.',
    specialita: '',
    foto_percorso: null,
  },
  {
    id: 'b0000003-0000-4000-8000-000000000000',
    nome: 'Vincenzo I.',
    specialita: '',
    foto_percorso: null,
  },
  {
    id: 'b0000004-0000-4000-8000-000000000000',
    nome: 'Emanuele I.',
    specialita: '',
    foto_percorso: null,
  },
];

// I servizi delle anteprime approvate (prezzi da confermare con il salone).
const servizi = [
  ['Taglio', 'Forbici o macchinetta, con shampoo', 30, 1800],
  ['Sfumatura', 'Bassa, media o alta, rifinita a rasoio', 40, 2200],
  ['Barba', 'Modellatura, panno caldo, olio', 20, 1200],
  ['Sfumatura + barba', 'Il più richiesto', 60, 2800],
].map(([nome, descrizione, durata, prezzo], i) => ({
  id: `5000000${i + 1}-0000-4000-8000-000000000000`,
  nome,
  descrizione,
  durata_minuti: durata,
  prezzo_centesimi: prezzo,
}));
const barbieriServizi = servizi.flatMap((s) =>
  barbieri.map((b) => ({ barbiere_id: b.id, servizio_id: s.id })),
);
// Orari liberi da domani (giovedì 10) a sabato 12, ora di Roma (UTC+1).
const orariLiberi = [
  ['2026-12-10T08:30:00Z', 0],
  ['2026-12-10T10:00:00Z', 0],
  ['2026-12-10T14:45:00Z', 1],
  ['2026-12-10T16:30:00Z', 0],
  ['2026-12-11T09:00:00Z', 2],
  ['2026-12-12T15:00:00Z', 3],
].map(([inizio, b]) => ({ barbiere_id: barbieri[b].id, inizio }));
// Per "I tuoi appuntamenti" (miei_appuntamenti): un prossimo e qualche passato.
const mieiAppuntamenti = [
  ['a0000001', '2026-12-10T16:30:00Z', 60, 'prenotato', null, 3, 0],
  ['a0000002', '2026-11-28T10:00:00Z', 40, 'svolto', null, 1, 0],
  ['a0000003', '2026-11-14T11:00:00Z', 20, 'annullato', 'disdetta_cliente', 2, 1],
].map(([id, inizio, minuti, stato, motivo, s, b]) => ({
  id: `${id}-0000-4000-8000-000000000000`,
  inizio,
  fine: new Date(new Date(inizio).getTime() + minuti * 60_000).toISOString(),
  stato,
  motivo_annullamento: motivo,
  sostituisce_id: null,
  prezzo_centesimi: servizi[s].prezzo_centesimi,
  servizio_id: servizi[s].id,
  servizio_nome: servizi[s].nome,
  servizio_attivo: true,
  barbiere_id: barbieri[b].id,
  barbiere_nome: barbieri[b].nome,
  barbiere_attivo: true,
  modificabile_fino:
    stato === 'prenotato'
      ? new Date(new Date(inizio).getTime() - 3 * 3_600_000).toISOString()
      : null,
}));

const appuntamenti = [
  {
    id: 'a1',
    periodo: '["2026-12-10 16:30:00+00","2026-12-10 17:15:00+00")',
    prezzo_centesimi: 2800,
    servizi: { nome: 'Sfumatura + barba' },
    barbieri: { nome: 'Luigi G.' },
  },
];

const profilo = {
  nome: 'Marco',
  cognome: 'Rossi',
  data_nascita: null,
  telefono: '+39 333 1234567',
  consenso_promozioni: true,
  consenso_promozioni_il: '2026-11-02T10:00:00+00:00',
  creato_il: '2025-03-14T10:00:00.123456+00:00',
};

function tokenFinto() {
  const base64 = (valore) => Buffer.from(JSON.stringify(valore)).toString('base64url');
  const scadenza = Math.floor(adesso.getTime() / 1000) + 3600 * 24 * 365;
  return `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64({
    sub: idCliente,
    email: emailCliente,
    role: 'authenticated',
    aud: 'authenticated',
    exp: scadenza,
  })}.firma-finta`;
}

function sessioneFinta() {
  const scadenza = Math.floor(adesso.getTime() / 1000) + 3600 * 24 * 365;
  return {
    access_token: tokenFinto(),
    refresh_token: 'rinnovo-finto',
    token_type: 'bearer',
    expires_in: 3600 * 24 * 365,
    expires_at: scadenza,
    user: {
      id: idCliente,
      aud: 'authenticated',
      role: 'authenticated',
      email: emailCliente,
      email_confirmed_at: '2025-03-14T10:00:00Z',
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      identities: [],
      created_at: '2025-03-14T10:00:00Z',
      updated_at: '2026-12-09T08:00:00Z',
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Le schermate. `stato` dice come risponde il backend: normale, in attesa (caricamento), in errore.

const schermate = [
  { nome: 'home-visitatore', percorso: '/' },
  { nome: 'home-visitatore-caricamento', percorso: '/', stato: 'attesa' },
  { nome: 'home-visitatore-errore', percorso: '/', stato: 'errore' },
  { nome: 'benvenuto', percorso: '/accesso' },
  { nome: 'accesso-email', percorso: '/accesso/email' },
  { nome: 'accesso-email-errore', percorso: '/accesso/email', azione: accessoSbagliato },
  { nome: 'registrazione', percorso: '/accesso/registrazione' },
  { nome: 'registrazione-errori', percorso: '/accesso/registrazione', azione: registrazioneVuota },
  { nome: 'codice', percorso: '/accesso/registrazione', azione: registrazioneRiuscita },
  { nome: 'password-dimenticata', percorso: '/accesso/password' },
  { nome: 'password-nuova', percorso: '/accesso/password', azione: chiediCodicePassword },
  { nome: 'informativa', percorso: '/informativa' },
  { nome: 'termini', percorso: '/termini' },
  { nome: 'home-cliente', percorso: '/', cliente: true },
  { nome: 'home-cliente-caricamento', percorso: '/', cliente: true, stato: 'attesa' },
  { nome: 'home-cliente-errore', percorso: '/', cliente: true, stato: 'errore' },
  { nome: 'prenota', percorso: '/prenota', cliente: true },
  { nome: 'prenota-caricamento', percorso: '/prenota', cliente: true, stato: 'attesa' },
  {
    nome: 'prenota-orario',
    percorso: `/prenota/orario?servizio=${servizi[1].id}&barbiere=chiunque`,
    cliente: true,
  },
  {
    nome: 'prenota-orario-errore',
    percorso: `/prenota/orario?servizio=${servizi[1].id}&barbiere=chiunque`,
    cliente: true,
    stato: 'errore',
  },
  {
    nome: 'prenota-conferma',
    percorso: `/prenota/confermato?id=${mieiAppuntamenti[0].id}`,
    cliente: true,
  },
  { nome: 'appuntamenti', percorso: '/appuntamenti', cliente: true },
  { nome: 'appuntamenti-caricamento', percorso: '/appuntamenti', cliente: true, stato: 'attesa' },
  { nome: 'appuntamenti-errore', percorso: '/appuntamenti', cliente: true, stato: 'errore' },
  {
    nome: 'appuntamento',
    percorso: `/appuntamenti/${mieiAppuntamenti[0].id}`,
    cliente: true,
  },
  {
    nome: 'appuntamento-passato',
    percorso: `/appuntamenti/${mieiAppuntamenti[1].id}`,
    cliente: true,
  },
  { nome: 'carta', percorso: '/carta', cliente: true },
  { nome: 'profilo', percorso: '/profilo', cliente: true },
  { nome: 'profilo-caricamento', percorso: '/profilo', cliente: true, stato: 'attesa' },
  { nome: 'profilo-elimina', percorso: '/profilo', cliente: true, azione: apriEliminazione },
  { nome: 'dati-personali', percorso: '/profilo/dati', cliente: true },
  {
    nome: 'dati-personali-errori',
    percorso: '/profilo/dati',
    cliente: true,
    azione: datiSbagliati,
  },
];

function campo(pagina, etichetta) {
  return pagina.locator(`input:visible[aria-label="${etichetta}"]`);
}

async function accessoSbagliato(pagina) {
  await campo(pagina, 'Email').fill(emailCliente);
  await campo(pagina, 'Password').fill('sbagliata1');
  await pagina.getByRole('button', { name: 'Accedi' }).click();
  await pagina.locator('[role=alert]:visible').first().waitFor();
}

async function registrazioneVuota(pagina) {
  await campo(pagina, 'Email').fill('non-una-email@');
  await campo(pagina, 'Password').fill('corta');
  await campo(pagina, 'Data di nascita').fill('31022030');
  await pagina.getByRole('button', { name: 'Crea account' }).click();
  await pagina.locator('[role=alert]:visible').first().waitFor();
  await pagina.evaluate(() => document.activeElement?.blur());
}

async function registrazioneRiuscita(pagina) {
  await campo(pagina, 'Nome').fill('Marco');
  await campo(pagina, 'Cognome').fill('Rossi');
  await campo(pagina, 'Email').fill(emailCliente);
  await campo(pagina, 'Password').fill('password1');
  await pagina.getByRole('checkbox', { name: /informativa/ }).click();
  await pagina.getByRole('button', { name: 'Crea account' }).click();
  await pagina.getByText('Controlla la mail').waitFor();
}

async function chiediCodicePassword(pagina) {
  await campo(pagina, 'Email').fill(emailCliente);
  await pagina.getByRole('button', { name: 'Mandami il codice' }).click();
  await pagina.getByText('Nuova password.').waitFor();
}

async function apriEliminazione(pagina) {
  await pagina.getByRole('button', { name: "Elimina l'account" }).click();
  await pagina.getByText("Eliminare l'account?").waitFor();
  await pagina.waitForTimeout(600);
}

async function datiSbagliati(pagina) {
  await campo(pagina, 'Telefono').fill('12ab');
  await campo(pagina, 'Data di nascita').fill('01/01/2099');
  await pagina.getByRole('button', { name: 'Salva' }).click();
  await pagina.locator('[role=alert]:visible').first().waitFor();
  await pagina.evaluate(() => document.activeElement?.blur());
}

// ---------------------------------------------------------------------------------------------
// Risposte del backend finto

function rispondiJson(route, corpo, stato = 200) {
  return route.fulfill({
    status: stato,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(corpo),
  });
}

async function backendFinto(contesto, stato) {
  await contesto.route(`${backend}/**`, async (route) => {
    const richiesta = route.request();
    const url = new URL(richiesta.url());
    const metodo = richiesta.method();
    if (metodo === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': '*',
        },
      });
    }

    // Auth: impostazioni pubbliche, registrazione, accesso, codice.
    if (url.pathname === '/auth/v1/settings') {
      return rispondiJson(route, {
        external: { email: true, google: false, apple: false },
        disable_signup: false,
      });
    }
    if (url.pathname === '/auth/v1/signup') {
      return rispondiJson(route, {
        id: idCliente,
        email: emailCliente,
        identities: [{ id: idCliente, provider: 'email' }],
      });
    }
    if (url.pathname === '/auth/v1/token') {
      return rispondiJson(
        route,
        { code: 'invalid_credentials', msg: 'Invalid login credentials' },
        400,
      );
    }
    if (url.pathname === '/auth/v1/recover') return rispondiJson(route, {});
    if (url.pathname.startsWith('/auth/v1/')) return rispondiJson(route, {});

    // Database: in attesa (caricamento) o in errore, se lo chiede la schermata.
    if (stato === 'attesa') return; // nessuna risposta: resta lo skeleton
    if (stato === 'errore') return rispondiJson(route, { message: 'non disponibile' }, 503);

    const tabella = url.pathname.replace('/rest/v1/', '');
    const unoSolo = (richiesta.headers().accept ?? '').includes('vnd.pgrst.object');
    const righe = {
      impostazioni_salone: [impostazioni],
      barbieri,
      appuntamenti,
      profili: [profilo],
      servizi,
      barbieri_servizi: barbieriServizi,
      'rpc/orari_salone': orariSalone,
      'rpc/miei_appuntamenti': mieiAppuntamenti,
      'rpc/orari_liberi': orariLiberi,
      'rpc/primi_posti_liberi': orariLiberi.slice(0, 2),
    }[tabella];
    if (righe) return rispondiJson(route, unoSolo ? righe[0] : righe);
    return rispondiJson(route, []);
  });
}

// ---------------------------------------------------------------------------------------------
// Controlli sulla pagina, eseguiti nel browser

function controllaPagina(telefono) {
  const visibile = (el) =>
    el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? true;
  const larghezza = document.documentElement.clientWidth;
  // Dentro un elenco che scorre di lato un elemento oltre il bordo non esce dallo schermo: si
  // raggiunge scorrendo. Un contenitore che taglia (overflow nascosto) invece lo rende invisibile
  // in parte: è un errore anche quello, salvo le decorazioni nascoste ai lettori di schermo
  // (il prezzo in filigrana della card) e gli skeleton.
  const scorrevole = (el) => {
    for (let a = el.parentElement; a; a = a.parentElement) {
      const stile = getComputedStyle(a);
      if (['auto', 'scroll'].includes(stile.overflowX)) return a.scrollWidth > a.clientWidth;
    }
    return false;
  };
  const decorativo = (el) => Boolean(el.closest('[aria-hidden="true"], [data-skeleton]'));
  const descrivi = (el) =>
    (el.getAttribute('aria-label') || el.innerText || el.tagName).trim().slice(0, 60);
  const fuoriDalBordo = (r) => r.right > larghezza + 1 || r.left < -1;

  const fuori = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!visibile(el) || decorativo(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (fuoriDalBordo(r) && !scorrevole(el)) {
      // Si segnala solo l'elemento più interno che esce: i suoi contenitori sono la stessa cosa.
      const figlioFuori = [...el.children].some((f) => fuoriDalBordo(f.getBoundingClientRect()));
      if (!figlioFuori)
        fuori.push(`${descrivi(el)} (${Math.round(r.left)}–${Math.round(r.right)})`);
    }
  }

  // Titoli: nessuna parola spezzata a metà su due righe ("CONTROLL / A").
  const spezzate = [];
  for (const titolo of document.querySelectorAll('[role=heading], h1, h2, h3, h4, h5, h6')) {
    if (!visibile(titolo) || decorativo(titolo)) continue;
    const testi = document.createTreeWalker(titolo, NodeFilter.SHOW_TEXT);
    for (let nodo = testi.nextNode(); nodo; nodo = testi.nextNode()) {
      for (const parola of nodo.data.matchAll(/\S+/g)) {
        const intervallo = document.createRange();
        intervallo.setStart(nodo, parola.index);
        intervallo.setEnd(nodo, parola.index + parola[0].length);
        const righe = new Set([...intervallo.getClientRects()].map((r) => Math.round(r.top)));
        if (righe.size > 1) spezzate.push(`"${parola[0]}" in "${descrivi(titolo)}"`);
      }
    }
  }

  const piccole = [];
  if (telefono) {
    const toccabili = document.querySelectorAll(
      'button, [role=button], [role=link], a, [role=switch], [role=checkbox], [role=tab], input',
    );
    for (const el of toccabili) {
      if (!visibile(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // I collegamenti dentro una frase sono esclusi (WCAG 2.5.8, eccezione "in linea").
      const inLinea = el.tagName === 'A' && getComputedStyle(el).display === 'inline';
      // Un controllo piccolo dentro una riga che si tocca tutta (interruttore, casella) va bene.
      let rigaToccabile = false;
      for (let a = el.parentElement, i = 0; a && i < 4; a = a.parentElement, i += 1) {
        const ra = a.getBoundingClientRect();
        if (getComputedStyle(a).cursor === 'pointer' && ra.width >= 43.5 && ra.height >= 43.5) {
          rigaToccabile = true;
          break;
        }
      }
      if (!inLinea && !rigaToccabile && (r.width < 43.5 || r.height < 43.5)) {
        piccole.push(`${descrivi(el)} (${Math.round(r.width)}×${Math.round(r.height)})`);
      }
    }
  }

  const tagliati = [];
  for (const el of document.querySelectorAll('div[dir], span[dir]')) {
    if (!visibile(el) || el.children.length > 0) continue;
    const stile = getComputedStyle(el);
    // Una riga con i puntini che non ci sta, o un testo su più righe tagliato dopo l'ultima.
    const riga = stile.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1;
    const righe =
      stile.webkitLineClamp !== 'none' &&
      Number(stile.webkitLineClamp) > 1 &&
      el.scrollHeight > el.clientHeight + parseFloat(stile.lineHeight || '0') / 2;
    if (riga || righe) tagliati.push(descrivi(el));
  }
  return { fuori, spezzate, piccole, tagliati };
}

// Margini di sistema finti. Sul sito Expo Router dà sempre margini zero (il suo
// `WebSafeAreaProvider` non misura nulla): per la grandezza "android" il codice servito al browser
// li sostituisce con le misure delle barre del telefono simulato, e la pagina si disegna senza
// riprendere l'HTML statico, come nell'app. Se il punto da sostituire non si
// trova più (Expo Router cambiato) la schermata fallisce: meglio che un controllo che non controlla.
const marginiZeroNelCodice = 'Object.freeze({top:0,right:0,bottom:0,left:0})';
async function simulaBarreDiSistema(contesto, { alto, basso }, errori) {
  // Come sul telefono, l'app si disegna da zero invece di riprendere l'HTML statico, fatto con
  // margini zero: React non correggerebbe gli stili già scritti nella pagina.
  await contesto.addInitScript(() =>
    Object.defineProperty(globalThis, '__EXPO_ROUTER_HYDRATE__', { get: () => false, set() {} }),
  );
  await contesto.route('**/_expo/static/js/web/entry-*.js', async (route) => {
    const risposta = await route.fetch();
    const codice = await risposta.text();
    const volte = codice.split(marginiZeroNelCodice).length - 1;
    if (volte !== 1) {
      errori.push(
        `barre di sistema non simulate: "${marginiZeroNelCodice}" trovato ${volte} volte`,
      );
    }
    await route.fulfill({
      response: risposta,
      body: codice.replace(
        marginiZeroNelCodice,
        `Object.freeze({top:${alto},right:0,bottom:${basso},left:0})`,
      ),
    });
  });
}

// Scorre ogni zona che scorre dall'inizio alla fine e a ogni passo guarda cosa si vede:
// - a metà della barra di stato: lì il contenuto che scorre non deve mai passare (si sovrappone
//   all'ora e alle icone di sistema);
// - sotto e ai lati di ciò che galleggia in basso (la barra del menu): lì un pezzo di contenuto
//   che affiora sembra un elemento fuori posto (il logo del piè di pagina sotto il menu).
// Sotto la sola barra dei gesti di Android, senza niente che galleggi, il contenuto può passare:
// è il comportamento normale delle app a tutto schermo.
async function controllaZoneDiSistema({ alto }) {
  const larghezza = document.documentElement.clientWidth;
  const altezza = window.innerHeight;
  const descrivi = (el) =>
    (el.getAttribute?.('aria-label') || el.innerText || el.textContent || el.tagName)
      .trim()
      .slice(0, 40);
  const contenuto = (el) =>
    Boolean(el.closest('svg, img')) ||
    [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim());
  const zone = [...document.querySelectorAll('body *')].filter(
    (el) =>
      ['auto', 'scroll'].includes(getComputedStyle(el).overflowY) &&
      (el.checkVisibility?.() ?? true) &&
      el.clientHeight > 0,
  );
  const dentroUnaZona = (el) => zone.some((z) => z.contains(el));
  // Ciò che galleggia in basso: posizionato sopra le zone che scorre, con qualcosa da toccare.
  const galleggianti = [...document.querySelectorAll('body *')]
    .filter((el) => ['absolute', 'fixed'].includes(getComputedStyle(el).position))
    .filter((el) => !dentroUnaZona(el) && (el.checkVisibility?.() ?? true))
    .filter((el) => el.querySelector('button, a, [role=button], [role=link], [role=tab]'))
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.height > 0 && r.height < altezza / 3 && r.bottom > altezza - 120);
  // Punti da guardare: la riga a metà della barra di stato; per ogni elemento che galleggia, la
  // riga tra il suo bordo basso e lo schermo e la riga a metà della sua altezza ai suoi lati.
  const punti = [];
  const riga = (y, nome, salta = () => false) => {
    for (let x = 6; x < larghezza; x += 12) if (!salta(x)) punti.push({ x, y, nome });
  };
  if (alto > 0) riga(alto / 2, 'barra di stato');
  for (const r of galleggianti) {
    if (altezza - r.bottom >= 2) riga((r.bottom + altezza) / 2, 'barra del menu, sotto');
    riga(r.top + r.height / 2, 'barra del menu, ai lati', (x) => x >= r.left && x <= r.right);
  }
  const sotto = new Set();
  const fotogramma = () =>
    new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  for (const zona of zone) {
    const inizio = zona.scrollTop;
    const fine = zona.scrollHeight - zona.clientHeight;
    for (let pos = 0; ; pos = Math.min(pos + 120, fine)) {
      zona.scrollTop = pos;
      await fotogramma();
      for (const { x, y, nome } of punti) {
        const el = document.elementFromPoint(x, y);
        if (el && zona.contains(el) && contenuto(el)) sotto.add(`${nome}: ${descrivi(el)}`);
      }
      if (pos >= fine) break;
    }
    zona.scrollTop = inizio;
  }
  await fotogramma();
  return [...sotto];
}

// ---------------------------------------------------------------------------------------------
// Sito statico servito in locale (come lo servirà la VPS: /percorso → percorso.html)

// Una rotta con un segmento variabile (`/appuntamenti/<id>`) è esportata una volta sola, come
// `appuntamenti/[id].html`: il server deve dare quella pagina, non la 404, altrimenti React trova
// sulla pagina l'HTML della 404 e la riprende male (errore #418). Lo fa anche `npx expo serve`.
function rottaDinamica(cartella, percorso) {
  const cartellaRotta = path.posix.dirname(percorso);
  const dove = path.join(cartella, path.normalize(cartellaRotta));
  if (!dove.startsWith(cartella) || !fs.existsSync(dove) || !fs.statSync(dove).isDirectory()) {
    return [];
  }
  return fs
    .readdirSync(dove)
    .filter((nome) => /^\[[^\]]+\]\.html$/.test(nome))
    .map((nome) => path.posix.join(cartellaRotta, nome));
}

function servi(cartella) {
  const tipi = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.ttf': 'font/ttf',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
  };
  const server = http.createServer((req, res) => {
    const percorso = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const candidati = [
      percorso,
      `${percorso}.html`,
      path.posix.join(percorso, 'index.html'),
      ...rottaDinamica(cartella, percorso),
      '/+not-found.html',
    ];
    for (const candidato of candidati) {
      const file = path.join(cartella, path.normalize(candidato));
      if (!file.startsWith(cartella)) break;
      if (fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(candidato === '/+not-found.html' ? 404 : 200, {
          'content-type': tipi[path.extname(file)] ?? 'application/octet-stream',
        });
        fs.createReadStream(file).pipe(res);
        return;
      }
    }
    res.writeHead(404).end();
  });
  return new Promise((risolvi) => server.listen(0, '127.0.0.1', () => risolvi(server)));
}

// ---------------------------------------------------------------------------------------------

function esporta() {
  console.log('Export del sito con il backend finto…');
  const esito = spawnSync(
    process.execPath,
    [
      require.resolve('expo/bin/cli'),
      'export',
      '--platform',
      'web',
      '--output-dir',
      cartellaExport,
      // Senza la cache di Metro: con più copie della repo sullo stesso computer (worktree) la cache
      // può riportare le schermate di un'altra copia.
      '--clear',
    ],
    {
      cwd: radice,
      stdio: 'inherit',
      env: {
        ...process.env,
        EXPO_OFFLINE: '1',
        EXPO_PUBLIC_SUPABASE_URL: backend,
        EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: chiaveFinta,
        EXPO_PUBLIC_SITO_URL: '',
      },
    },
  );
  if (esito.status !== 0) process.exit(esito.status ?? 1);
}

async function main() {
  const argomenti = process.argv.slice(2);
  const indiceSolo = argomenti.indexOf('--solo');
  const solo = indiceSolo >= 0 ? argomenti[indiceSolo + 1]?.split(',') : null;
  if (!argomenti.includes('--senza-export')) esporta();

  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    console.error('Manca Playwright: lancia npm ci, poi una volta npx playwright install chromium');
    process.exit(1);
  }

  fs.rmSync(cartellaUscita, { recursive: true, force: true });
  fs.mkdirSync(cartellaUscita, { recursive: true });
  const server = await servi(cartellaExport);
  const indirizzo = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const rapporto = [];

  const scelte = grandezze.filter((g) => !solo || solo.includes(g.nome));
  for (const grandezza of scelte) {
    fs.mkdirSync(path.join(cartellaUscita, grandezza.nome), { recursive: true });
  }
  // Ogni schermata ha il suo contesto del browser: si fotografano più schermate insieme, una per
  // processore (al massimo 4): quasi tutto il tempo è attesa, e il giro completo passa da circa
  // mezz'ora a pochi minuti.
  const lavori = scelte.flatMap((grandezza) =>
    schermate.map((schermata) => ({ grandezza, schermata })),
  );
  const insieme = Math.max(1, Math.min(4, os.availableParallelism?.() ?? os.cpus().length));
  const fotografa = async ({ grandezza, schermata }) => {
    const contesto = await browser.newContext({
      viewport: { width: grandezza.larghezza, height: grandezza.altezza },
      deviceScaleFactor: grandezza.scala,
      isMobile: grandezza.telefono && grandezza.larghezza < 600,
      hasTouch: grandezza.telefono,
      locale: 'it-IT',
      timezoneId: 'Europe/Rome',
      reducedMotion: 'reduce',
    });
    await backendFinto(contesto, schermata.stato);
    if (schermata.cliente) {
      await contesto.addInitScript(
        ([nome, valore]) => localStorage.setItem(nome, valore),
        [nomeSessione, JSON.stringify(sessioneFinta())],
      );
    }
    const pagina = await contesto.newPage();
    await pagina.clock.setFixedTime(adesso);
    const errori = [];
    pagina.on('pageerror', (e) => errori.push(e.message));
    if (grandezza.barre) await simulaBarreDiSistema(contesto, grandezza.barre, errori);

    let fallita = null;
    try {
      await pagina.goto(indirizzo + schermata.percorso, { waitUntil: 'networkidle' });
      // L'apertura animata copre la pagina all'avvio (con "riduci movimento" circa un secondo):
      // si fotografa la pagina, non l'apertura (docs/guida/apertura.md).
      await pagina
        .locator('[data-testid="apertura"]')
        .waitFor({ state: 'detached', timeout: 15000 });
      await pagina.waitForTimeout(800);
      // Gli errori arrivano dopo i nuovi tentativi automatici (src/lib/dati/client.ts).
      if (schermata.stato === 'errore') {
        await pagina.getByText('Non riesco a caricare').first().waitFor({ timeout: 20000 });
      }
      if (schermata.azione) await schermata.azione(pagina);
      await pagina.waitForTimeout(400);
    } catch (e) {
      fallita = e.message.split('\n')[0];
    }
    const controlli = await pagina.evaluate(controllaPagina, grandezza.telefono);
    controlli.zoneDiSistema = grandezza.barre
      ? await pagina.evaluate(controllaZoneDiSistema, grandezza.barre)
      : [];
    // Le pagine scorrono dentro un contenitore, non nella finestra: per avere tutta la pagina
    // nell'immagine si allunga la finestra fino all'altezza del contenuto.
    const altezzaContenuto = await pagina.evaluate(() =>
      Math.max(
        ...[...document.querySelectorAll('body *')]
          .filter((el) => ['auto', 'scroll'].includes(getComputedStyle(el).overflowY))
          .filter((el) => el.checkVisibility?.() ?? true)
          .map((el) => el.scrollHeight - el.clientHeight + window.innerHeight),
        window.innerHeight,
      ),
    );
    if (altezzaContenuto > grandezza.altezza) {
      await pagina.setViewportSize({
        width: grandezza.larghezza,
        height: Math.min(altezzaContenuto, 6000),
      });
      await pagina.waitForTimeout(400);
    }
    const file = path.join(grandezza.nome, `${schermata.nome}.png`);
    await pagina.screenshot({ path: path.join(cartellaUscita, file) });
    rapporto.push({
      grandezza: grandezza.nome,
      schermata: schermata.nome,
      file,
      fallita,
      errori,
      ...controlli,
    });
    await contesto.close();
  };
  let prossimo = 0;
  await Promise.all(
    Array.from({ length: insieme }, async () => {
      while (prossimo < lavori.length) await fotografa(lavori[prossimo++]);
    }),
  );
  // Stesso ordine a ogni giro, qualunque sia l'ordine di arrivo.
  const ordine = (voce) =>
    scelte.findIndex((g) => g.nome === voce.grandezza) * schermate.length +
    schermate.findIndex((x) => x.nome === voce.schermata);
  rapporto.sort((a, b) => ordine(a) - ordine(b));

  await browser.close();
  server.close();
  fs.writeFileSync(path.join(cartellaUscita, 'rapporto.json'), JSON.stringify(rapporto, null, 2));

  let problemi = 0;
  for (const voce of rapporto) {
    const righe = [];
    if (voce.fallita) righe.push(`  ERRORE nella prova: ${voce.fallita}`);
    for (const e of voce.errori) righe.push(`  ERRORE della pagina: ${e}`);
    for (const f of voce.fuori) righe.push(`  ERRORE esce dallo schermo: ${f}`);
    for (const p of voce.spezzate) righe.push(`  ERRORE parola spezzata nel titolo: ${p}`);
    for (const z of voce.zoneDiSistema)
      righe.push(`  ERRORE contenuto che scorre visibile nella ${z}`);
    for (const p of voce.piccole) righe.push(`  avviso, area toccabile piccola: ${p}`);
    for (const t of voce.tagliati) righe.push(`  avviso, testo tagliato: ${t}`);
    problemi +=
      (voce.fallita ? 1 : 0) +
      voce.errori.length +
      voce.fuori.length +
      voce.spezzate.length +
      voce.zoneDiSistema.length;
    if (righe.length) console.log(`${voce.grandezza} · ${voce.schermata}\n${righe.join('\n')}`);
  }
  console.log(
    `\n${rapporto.length} schermate in ${path.relative(radice, cartellaUscita)}/, ${problemi} errori.`,
  );
  process.exit(problemi > 0 ? 1 : 0);
}

void main();
