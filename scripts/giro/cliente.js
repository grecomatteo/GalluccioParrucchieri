// Righe 1-20 della guida del giro: quello che fa un cliente.
'use strict';

const fs = require('node:fs');

const { SITO, psql } = require('./ambiente');
const { PASSWORD, finche, inVista, verifica } = require('./aiuti');
const { eta, giornoBreve, giornoLungo, giornoAperto, prenota } = require('./passi');

module.exports = (h) => [
  async function primoAvvio(riga) {
    await riga(1, async () => {
      const p = await h.pagina(null);
      await p.vai('/accesso');
      await p.testo(/prima un.occhiata/).click();
      await finche(() => p.dove() === '/', 'si apre la Home');
      await p.id('barbieri').waitFor();
    });
  },

  async function registrazione(riga) {
    const p = await h.pagina(null);
    const email = `nuovo.${Date.now()}@example.com`;
    const conta = () => psql(`select count(*) from auth.users where email = '${email}'`);
    await riga(2, async () => {
      await p.vai('/accesso');
      await p.bottone(/Continua con l.email/).click();
      await p.bottone('Crea un account').click();
      await p.campo('Nome').fill('Nuovo');
      await p.campo('Cognome').fill('Cliente');
      await p.campo('Email').fill(email);
      await p.campo('Password').fill(PASSWORD);
      await p.campo('Data di nascita').pressSequentially(eta(13));
      await p.getByRole('checkbox', { name: /Accetto i termini/ }).click();
      await p.bottone('Crea account').click();
      await p.vede(/genitore/);
      verifica(conta() === '0', "l'account non nasce");
    });
    await riga(3, async () => {
      await p.campo('Data di nascita').fill('');
      await p.campo('Data di nascita').pressSequentially(eta(30));
      const termini = p.getByRole('checkbox', { name: /Accetto i termini/ });
      await termini.click();
      await p.bottone('Crea account').click();
      await p.vede(/accetta i termini/);
      // Si vede davvero, senza scorrere, anche su un telefono piccolo.
      await inVista(p, p.testo(/accetta i termini/));
      const piccolo = await h.pagina(null, { viewport: { width: 320, height: 568 } });
      await piccolo.vai('/accesso/registrazione');
      await piccolo.campo('Nome').fill('Nuovo');
      await piccolo.campo('Cognome').fill('Cliente');
      await piccolo.campo('Email').fill(email);
      await piccolo.campo('Password').fill(PASSWORD);
      await piccolo.campo('Data di nascita').pressSequentially(eta(30));
      await piccolo.bottone('Crea account').click();
      await inVista(piccolo, piccolo.testo(/accetta i termini/));
      verifica(conta() === '0', "senza termini l'account non nasce");
    });
    await riga(4, async () => {
      await p.getByRole('checkbox', { name: /Accetto i termini/ }).click();
      await p.bottone('Crea account').click();
      await finche(() => p.dove() === '/accesso/codice', 'chiede il codice');
      await p
        .locator('input:visible')
        .first()
        .pressSequentially(await h.codice(email));
      await finche(() => !p.dove().startsWith('/accesso'), 'si entra');
      const consenso = psql(`select consenso_promozioni from public.profili p
join auth.users u on u.id = p.id where u.email = '${email}'`);
      verifica(consenso === 'f', '"Offerte e sorprese" è spento');
    });
    await riga(5, async () => {
      await p.vai('/profilo');
      await p.bottone('Esci', true).click();
      await finche(async () => p.dove() !== '/profilo', 'si esce');
      await h.accedi(p, email, 'Sbagliata-123');
      const avviso = p.testo(/Email o password non corrett/);
      await avviso.waitFor();
      const [a, b] = [await avviso.boundingBox(), await p.bottone('Accedi', true).boundingBox()];
      verifica(a.y < b.y && b.y - a.y < 160, "l'avviso sta subito sopra Accedi");
      await h.accedi(p, email);
      await finche(() => !p.dove().startsWith('/accesso'), 'con quella giusta si entra');
    });
    await riga(6, async () => {
      await p.vai('/profilo');
      await p.bottone('Esci', true).click();
      await finche(async () => p.dove() !== '/profilo', 'si esce');
      await p.vai('/accesso/email');
      await p.bottone('Password dimenticata?').click();
      await finche(() => p.dove() === '/accesso/password', 'si apre Password dimenticata');
      await p.campo('Email').fill(email);
      psql(`update auth.users set confirmation_sent_at = null where email = '${email}'`);
      const vecchie = await h.giaArrivate(email);
      await p.bottone('Mandami il codice').click();
      await p.campo('Nuova password').waitFor();
      const codice = await h.codice(email, vecchie);
      await p.locator('input:visible').first().pressSequentially(codice);
      await p.campo('Nuova password').fill('Cambiata-nel-giro-27');
      await p.bottone('Salva la nuova password').click();
      await finche(() => !p.dove().startsWith('/accesso'), 'si entra');
      await h.entra(email, 'Cambiata-nel-giro-27');
    });
  },

  async function home(riga) {
    await riga(7, async () => {
      const p = await h.pagina(null);
      await p.vai('/');
      for (const nome of ['Luigi G.', 'Vincenzo V.', 'Vincenzo I.', 'Emanuele I.'])
        await p.vede(nome);
      await p.id('sezione-lavori').waitFor();
      await p.id('sezione-vetrina').waitFor();
      await p.bottone('Indicazioni per il salone').waitFor();
      await p.bottone('Chiama il salone').waitFor();
      // Una foto dei barbieri che non si carica lascia il posto alle iniziali: si contano.
      const caricate = (dove) =>
        p
          .id(dove)
          .evaluate(
            (e) =>
              [...e.querySelectorAll('img')].filter(
                (i) => /salone-pubblico/.test(i.src) && i.complete && i.naturalWidth > 0,
              ).length,
          );
      await finche(async () => (await caricate('barbieri')) === 4, 'si vedono le quattro foto');
      for (const dove of ['sezione-lavori', 'sezione-vetrina']) {
        await p.id(dove).scrollIntoViewIfNeeded();
        await finche(async () => (await caricate(dove)) > 0, `si vedono le foto in ${dove}`);
      }
    });
  },

  async function prenotazione(riga) {
    const io = await h.account('Marco');
    const p = await h.pagina(io);
    const giorno = giornoAperto(0);
    let id;
    const mio = (campo) => psql(`select ${campo} from public.appuntamenti where id = '${id}'`);
    await riga(8, async () => {
      await prenota(p, { giorno, ora: '10:00', barbiere: 'Luigi G.' });
      await p.id('passo-conferma').waitFor();
      const righe = psql(`select id from public.appuntamenti where cliente_id = '${io.id}'`);
      verifica(/^[0-9a-f-]{36}$/.test(righe), "c'è un appuntamento solo");
      id = righe;
    });
    await riga(9, async () => {
      const altro = await h.account('Sara');
      const v = await h.pagina(null);
      await v.vai('/');
      await v.bottone('Prenota', true).click();
      await finche(() => v.dove().startsWith('/accesso'), 'chiede di accedere');
      if (v.dove() === '/accesso') await v.bottone(/Continua con l.email/).click();
      await finche(() => v.dove() === '/accesso/email', "si apre l'accesso con email");
      await h.accedi(v, altro.email);
      await finche(() => v.dove().startsWith('/prenota'), 'si torna a prenotare, non alla Home');
      await prenota(v, { giorno, ora: '11:00', barbiere: 'Luigi G.', servizio: /^Barba,/ });
      await v.id('passo-conferma').waitFor();
    });
    await riga(10, async () => {
      await p.vai('/');
      const riquadro = p.id('prossimo-appuntamento');
      await riquadro.waitFor();
      const inHome = await riquadro.innerText();
      const data = new RegExp(giornoBreve(giorno), 'i');
      for (const cosa of [data, /10:00/, /Luigi G\./])
        verifica(cosa.test(inHome), `in Home si legge ${cosa}`);
      await p.vai('/appuntamenti');
      const elenco = p.id('elenco-appuntamenti');
      await elenco.getByText(/10:00/).first().waitFor();
      const testo = await elenco.innerText();
      for (const cosa of [data, /10:00/, /Luigi G\./])
        verifica(cosa.test(testo), `in Appuntamenti si legge ${cosa}`);
    });
    await riga(13, async () => {
      const email = await h.posta(io.email, new RegExp(id), 30000);
      const [, percorso] = new RegExp(`https://giro\\.example\\.com(/[^"\\s]*${id}[^"\\s]*)`).exec(
        email.HTML,
      );
      const v = await h.pagina(null);
      await v.goto(SITO + percorso.replace(/&amp;/g, '&'));
      await v.aperta();
      await finche(() => v.dove().startsWith('/accesso'), 'prima si accede');
      if (v.dove() === '/accesso') await v.bottone(/Continua con l.email/).click();
      await finche(() => v.dove() === '/accesso/email', "si apre l'accesso con email");
      await h.accedi(v, io.email);
      await finche(() => v.dove() === `/appuntamenti/${id}`, "si apre proprio quell'appuntamento");
      await v.id('dettaglio-appuntamento').waitFor();
    });
    await riga(11, async () => {
      await p.vai(`/appuntamenti/${id}`);
      await p.id('sposta').click();
      await finche(() => p.dove() === '/appuntamenti/sposta', 'si apre lo spostamento');
      await p.scegliOra(giorno, '15:00');
      await finche(
        () =>
          psql(`select count(*) from public.appuntamenti where cliente_id = '${io.id}'
and stato = 'prenotato' and lower(periodo) at time zone 'Europe/Rome' = '${giorno} 15:00'`) === '1',
        "l'orario nuovo è confermato",
      );
      id = psql(`select id from public.appuntamenti where cliente_id = '${io.id}'
and stato = 'prenotato'`);
      const v = await h.pagina(await h.account('Vede'));
      await v.apriOre({ giorno, barbiere: 'Luigi G.' });
      await v.getByRole('radio', { name: `${giornoLungo(giorno)}, 10:00, libero` }).waitFor();
    });
    await riga(12, async () => {
      await p.vai(`/appuntamenti/${id}`);
      await p.id('disdici').click();
      verifica(mio('stato') === 'prenotato', 'prima chiede conferma');
      await p.id('conferma-disdetta').click();
      await finche(() => mio('stato') !== 'prenotato', "l'appuntamento è disdetto");
      const v = await h.pagina(await h.account('Vede'));
      await v.apriOre({ giorno, barbiere: 'Luigi G.' });
      await v.getByRole('radio', { name: `${giornoLungo(giorno)}, 15:00, libero` }).waitFor();
    });
  },

  async function carta(riga) {
    await riga(14, async () => {
      const io = await h.account('Carlo');
      const p = await h.pagina(io);
      await p.vai('/carta');
      const gira = async () => {
        await p.id('carta-viva').getByRole('button').first().click();
        await p.id('faccia-retro').waitFor();
      };
      await p.id('faccia-fronte').waitFor();
      await gira();
      await p
        .id('faccia-retro')
        .getByText(/timbri allo sconto/i)
        .waitFor();
      verifica(!(await p.id('codice').isVisible()), "il codice non c'è prima dei 10 timbri");
      await h.timbri(io.id, 10);
      await p.vai('/carta');
      await p.id('carta-viva').waitFor();
      await gira();
      await p.id('codice').waitFor();
    });
  },

  async function lavoriEVetrina(riga) {
    await riga(15, async () => {
      const p = await h.pagina(await h.account('Lia'));
      await p.vai('/');
      await p.id('sezione-lavori').getByText('Vedi tutti').click();
      await finche(() => p.dove() === '/lavori', 'si apre I nostri lavori');
      const tessera = p.inizia('lavoro-').first();
      const piccola = await tessera.boundingBox();
      await tessera.click();
      const foto = p.id('lavoro').locator('img').first();
      await finche(() => foto.evaluate((i) => i.naturalWidth > 0), 'la foto si carica');
      const grande = await foto.boundingBox();
      verifica(grande.width > piccola.width, 'la foto si ingrandisce');
      await p.id('prenota-da-lavoro').click();
      await finche(() => p.dove().startsWith('/prenota'), 'si prenota');
      const autore = psql('select barbiere_id from public.lavori limit 1');
      verifica(p.url().includes(`barbiere=${autore}`), 'con chi ha fatto il taglio');
    });
    await riga(16, async () => {
      const p = await h.pagina(null);
      await p.vai('/vetrina');
      await p.vede('Cera di prova');
      await p.vede(/18,50/);
      const compra = p.getByRole('button', { name: /compra|acquista|carrello/i });
      verifica((await compra.count()) === 0, 'non si compra');
    });
  },

  async function avvisiEProfilo(riga) {
    const p = await h.pagina(await h.account('Gina'));
    await riga(17, async () => {
      await p.vai('/');
      await p.id('campanella').click();
      await p.vede(/Novità dal salone/i);
      await p.vede(/Qui trovi le offerte/);
    });
    await riga(18, async () => {
      const giovane = await h.pagina(await h.account('Teo', { nascita: eta(16, true) }));
      for (const [chi, adulto] of [
        [p, true],
        [giovane, false],
      ]) {
        await chi.vai('/profilo/notifiche');
        await chi.id('consenso').waitFor();
        verifica(!(await chi.id('consenso-abitudini').isVisible()), 'prima non si vede');
        await chi.getByRole('switch', { name: /^Offerte e sorprese/ }).click();
        await finche(
          () => chi.getByRole('switch', { name: /^Offerte e sorprese/ }).isChecked(),
          "l'interruttore si accende",
        );
        // Sotto i 18 anni l'interruttore si vede, ma il database non lo lascia accendere.
        const abitudini = chi.getByRole('switch', { name: /^Avvisi in base ai tuoi appuntamenti/ });
        await abitudini.click();
        if (adulto) await finche(() => abitudini.isChecked(), 'a 18 anni si accende');
        else {
          await chi.vede(/almeno 18 anni, e la tua data/);
          verifica(!(await abitudini.isChecked()), 'sotto i 18 anni resta spento');
        }
      }
    });
    await riga(19, async () => {
      await p.vai('/profilo');
      const [file] = await Promise.all([p.waitForEvent('download'), p.id('scarica-dati').click()]);
      const dati = fs.readFileSync(await file.path(), 'utf8');
      verifica(/Gina/.test(dati) && /1994/.test(dati), 'nel file ci sono i suoi dati');
    });
  },

  async function eliminazione(riga) {
    await riga(20, async () => {
      const io = await h.account('Addio');
      const p = await h.pagina(io);
      await p.vai('/profilo');
      await p.bottone('Elimina l’account').click();
      await p.bottone('Sì, elimina il mio account').click();
      await finche(() => p.dove() !== '/profilo', 'riporta fuori');
      const conta = psql(`select count(*) from auth.users where id = '${io.id}'`);
      verifica(conta === '0', "l'account non c'è più");
      const v = await h.pagina(null);
      await h.accedi(v, io.email);
      await v.vede(/Email o password non corrett/);
    });
  },
];
