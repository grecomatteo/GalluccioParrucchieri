// Aiuti delle prove del giro: account, browser, casella di prova.
'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const path = require('node:path');

const { CARTELLA, POSTA, SITO, psql } = require('./ambiente');
const passi = () => require('./passi');

const PASSWORD = 'Prova-del-giro-26';
const TELEFONO = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

/** Una condizione che nella riga della guida "deve succedere". */
function verifica(vero, cosa) {
  if (!vero) throw new Error(`non succede: ${cosa}`);
}

/** Ripete finché risponde qualcosa di vero, o si ferma dopo il tempo dato. */
async function finche(prova, cosa, ms = 20000) {
  const fine = Date.now() + ms;
  for (;;) {
    const esito = await prova();
    if (esito) return esito;
    if (Date.now() > fine) throw new Error(`non succede entro ${ms / 1000} s: ${cosa}`);
    await pausa(200);
  }
}

/** Il testo è dentro lo schermo e niente lo copre: una persona lo legge senza scorrere. */
const inVista = (p, testo) =>
  finche(
    () =>
      testo.evaluate((e) => {
        const r = e.getBoundingClientRect();
        const sopra = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return r.top >= 0 && r.bottom <= innerHeight && (e.contains(sopra) || sopra?.contains(e));
      }),
    `si legge senza scorrere, a ${p.viewportSize().width} punti`,
    5000,
  );

function aiuti(browser, stato) {
  // Le pagine aperte da ogni percorso: i percorsi vanno insieme, le foto e la chiusura no.
  const percorso = new AsyncLocalStorage();
  const conPagine = (pagine, prova) => percorso.run(pagine, prova);
  /** La pagina toccata per ultima, a caricamenti e animazioni finiti. */
  const fotografaUltima = async (pagine, nome) => {
    const [ultima] = [...pagine].sort((a, b) => (b.usata ?? 0) - (a.usata ?? 0));
    await ultima.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => null);
    await pausa(700);
    await ultima.foto(nome);
  };
  const fotografa = (pagine, nome) =>
    Promise.all(
      pagine.map((p, i) => (p.isClosed() ? null : p.foto(`${nome}-${i + 1}`).catch(() => null))),
    );

  async function api(percorso, { metodo = 'POST', token, corpo, chiave = stato.chiave } = {}) {
    const risposta = await fetch(stato.api + percorso, {
      method: metodo,
      headers: {
        apikey: chiave,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const testo = await risposta.text();
    if (!risposta.ok) throw new Error(`${percorso}: ${risposta.status} ${testo.slice(0, 200)}`);
    return testo ? JSON.parse(testo) : null;
  }

  const entra = (email, password = PASSWORD) =>
    api('/auth/v1/token?grant_type=password', { corpo: { email, password } });

  /** Un account già confermato, con la sessione pronta. */
  async function account(nome, { cognome = 'Prova', nascita = '1994-05-12', ruolo, scheda } = {}) {
    const email = `${nome.toLowerCase()}.${randomUUID().slice(0, 8)}@example.com`;
    const { id } = await api('/auth/v1/admin/users', {
      token: stato.servizio,
      chiave: stato.servizio,
      corpo: {
        email,
        password: PASSWORD,
        email_confirm: true,
        user_metadata: { nome, cognome, data_nascita: nascita, consenso_promozioni: false },
      },
    });
    if (ruolo) {
      psql(`insert into public.ruoli_utente (utente_id, ruolo) values ('${id}', '${ruolo}');`);
      if (scheda) {
        psql(`insert into private.account_barbieri (barbiere_id, utente_id)
select id, '${id}' from public.barbieri where nome = '${scheda}'
on conflict (barbiere_id) do update set utente_id = excluded.utente_id;`);
      }
    }
    return { id, email, nome, cognome, sessione: await entra(email) };
  }

  /** Una pagina nuova, da telefono, già dentro con l'account dato (o da visitatore). */
  async function pagina(utente, opzioni = {}) {
    const contesto = await browser.newContext({
      locale: 'it-IT',
      timezoneId: 'Europe/Rome',
      ...TELEFONO,
      ...opzioni,
    });
    if (utente) {
      await contesto.addInitScript((sessione) => {
        if (sessionStorage.getItem('giro')) return;
        sessionStorage.setItem('giro', '1');
        localStorage.setItem('sb-127-auth-token', sessione);
      }, JSON.stringify(utente.sessione));
    }
    const p = await contesto.newPage();
    p.setDefaultTimeout(20000);
    percorso.getStore()?.push(p);
    p.errori = [];
    p.on('pageerror', (e) => p.errori.push(String(e).slice(0, 200)));
    // Dietro l'animazione di apertura la pagina c'è già, ma una persona non la vede: si aspetta.
    p.aperta = () => p.getByTestId('apertura').waitFor({ state: 'detached' });
    p.vai = async (dove) => {
      await p.goto(SITO + dove);
      await p.aperta();
    };
    p.dove = () => new URL(p.url()).pathname;
    p.id = (id) => {
      p.usata = performance.now();
      return p.getByTestId(id).filter({ visible: true }).first();
    };
    p.inizia = (id) => p.locator(`[data-testid^="${id}"]`).filter({ visible: true });
    p.bottone = (nome, exact = false) =>
      p.getByRole('button', { name: nome, exact }).filter({ visible: true }).last();
    p.campo = (nome) =>
      p
        .getByLabel(nome, { exact: true })
        .and(p.locator('input, textarea'))
        .filter({ visible: true })
        .first();
    p.testo = (testo) => {
      p.usata = performance.now();
      return p.getByText(testo).filter({ visible: true }).first();
    };
    p.vede = (testo, ms) => p.testo(testo).waitFor({ timeout: ms });
    p.foto = (nome) => p.screenshot({ path: path.join(CARTELLA, 'schermate', `${nome}.png`) });
    return passi().conPassi(p);
  }

  const arrivate = async (email) => {
    const { messages } = await (await fetch(`${POSTA}/api/v1/messages?limit=200`)).json();
    return messages.filter((m) => m.To.some((t) => t.Address === email));
  };

  /** Le email che ci sono già. Si contano così e non con l'ora: Docker e il computer non segnano la stessa. */
  const giaArrivate = async (email) => new Set((await arrivate(email)).map((m) => m.ID));

  /** L'ultima email arrivata a un indirizzo, con un oggetto o testo dato. */
  const posta = (email, cerca, ms = 15000, vecchie = new Set()) =>
    finche(
      async () => {
        for (const m of (await arrivate(email)).filter((x) => !vecchie.has(x.ID))) {
          const intero = await (await fetch(`${POSTA}/api/v1/message/${m.ID}`)).json();
          if (cerca.test(`${intero.Subject}\n${intero.Text}\n${intero.HTML}`)) return intero;
        }
        return null;
      },
      `arriva un'email a ${email}`,
      ms,
    );

  /** Il codice di sei cifre dell'ultima email, senza contare quelle vecchie. */
  const codice = async (email, vecchie) =>
    /\b\d{6}\b/.exec((await posta(email, /\b\d{6}\b/, 15000, vecchie)).Text)[0];

  /** Accesso dalla schermata, come una persona. */
  async function accedi(p, email, password = PASSWORD) {
    if (p.dove() !== '/accesso/email') await p.vai('/accesso/email');
    await p.campo('Email').fill(email);
    await p.campo('Password').fill(password);
    await p.bottone('Accedi', true).click();
  }

  const rpc = (utente, funzione, corpo = {}) =>
    api(`/rest/v1/rpc/${funzione}`, { token: utente?.sessione.access_token, corpo });

  /** Timbri dati a mano dal proprietario. */
  let titolare;
  const timbri = async (cliente, quanti) => {
    titolare ??= account('Titolare', { ruolo: 'proprietario' });
    return rpc(await titolare, 'salone_muovi_timbri', { cliente, quanti, richiesta: randomUUID() });
  };

  return {
    account,
    accedi,
    api,
    codice,
    conPagine,
    entra,
    fotografa,
    fotografaUltima,
    giaArrivate,
    pagina,
    posta,
    rpc,
    timbri,
  };
}

module.exports = { PASSWORD, aiuti, finche, inVista, pausa, verifica };
