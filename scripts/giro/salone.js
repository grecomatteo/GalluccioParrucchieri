// Righe 21-33 della guida del giro: quello che fanno il proprietario e il barbiere.
'use strict';

const { createHmac } = require('node:crypto');

const { psql } = require('./ambiente');
const { finche, pausa, verifica } = require('./aiuti');
const { giornoAperto, giornoLungo, iso, metti, prenota } = require('./passi');

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Le sei cifre che mostrerebbe l'app Password, dalla chiave in base32 (RFC 6238). */
function seiCifre(chiave, adesso = Date.now()) {
  const bit = [...chiave.replace(/\s/g, '')]
    .map((c) => BASE32.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  const segreto = Buffer.from(bit.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const passo = Buffer.alloc(8);
  passo.writeBigUInt64BE(BigInt(Math.floor(adesso / 30000)));
  const firma = createHmac('sha1', segreto).update(passo).digest();
  const inizio = firma[firma.length - 1] & 15;
  return String((firma.readUInt32BE(inizio) & 0x7fffffff) % 1e6).padStart(6, '0');
}

/** Compila "Nuovo appuntamento" per una persona nuova, senza salvare. */
async function nuovo(p, { nome, cognome, telefono, barbiere, giorno, ora, cadenza }) {
  await p.vai('/agenda/nuovo');
  await p.campo('Chi viene').fill(`${nome} ${cognome}`);
  await p.id('suggerimento-nuovo').click();
  if (telefono) await p.campo('Telefono, se lo hai').fill(telefono);
  await p.id('riga-servizio').click();
  await p
    .id('pannello')
    .getByRole('radio', { name: /^Taglio,/ })
    .click();
  await p.id('riga-barbiere').click();
  await p.id('pannello').getByRole('radio', { name: barbiere }).click();
  await p.id('riga-quando').click();
  await p.scegliGiorno(giorno);
  await p.id(`orario-${ora}`).click();
  if (cadenza) {
    await p.id('riga-ripete').click();
    await p.id(`cadenza-${cadenza}`).click();
  }
}

module.exports = (h) => {
  // Nascono alla prima prova che li usa, e poi sono gli stessi per tutte.
  const persone = {};
  const luigi = () =>
    (persone.luigi ??= h.account('Luigi', {
      cognome: 'G',
      ruolo: 'proprietario',
      scheda: 'Luigi G.',
    }));
  const vincenzo = () =>
    (persone.vincenzo ??= h.account('Vincenzo', {
      cognome: 'V',
      ruolo: 'barbiere',
      scheda: 'Vincenzo V.',
    }));
  const titolare = async (opzioni) => h.pagina(await luigi(), opzioni);
  const senzaApp = (telefono) =>
    psql(`select count(*) from public.clienti_senza_app where telefono_cifre = '${telefono}'`);

  return [
    // Per primo: aspetta che le sei cifre cambino, e intanto vanno avanti gli altri.
    async function codice(riga) {
      const chiavi = {};
      const collega = async (p) => {
        await p.vai('/salone/account');
        await p.id('codice-di-accesso').click();
        await finche(() => p.dove().startsWith('/salone/codice'), 'si apre il codice di accesso');
        await p.id('collega-telefono').click();
        await p.bottone('Collega il telefono').click();
        const chiave = await p.id('chiave-codice').innerText();
        await p.id('campo-codice').fill(seiCifre(chiave));
        // Alla sesta cifra parte da solo.
        await p.id('elenco-telefoni').waitFor();
        return chiave;
      };
      // Persone a parte: chi collega il codice cambia il modo di entrare di tutte le altre prove.
      const capo = await h.account('Capo', { ruolo: 'proprietario' });
      const aiuto = await h.account('Aiuto', { ruolo: 'barbiere', scheda: 'Emanuele I.' });
      await riga(32, async () => {
        const p = await h.pagina(null);
        await h.accedi(p, capo.email);
        await finche(() => p.dove() === '/agenda', 'si entra');
        chiavi.capo = await collega(p);
        await p.vai('/salone/account');
        await p.bottone('Esci', true).click();
        await finche(() => p.dove() !== '/salone/account', 'si esce');
        await h.accedi(p, capo.email);
        await finche(() => p.dove() === '/accesso/verifica', 'dopo la password chiede sei cifre');
        // Una cifra già usata non vale due volte: si aspetta la prossima.
        await pausa(30500 - (Date.now() % 30000));
        await p.locator('input:visible').first().fill(seiCifre(chiavi.capo));
        const avanti = p.bottone(/Entra|Conferma|Continua/);
        if (await avanti.isVisible()) await avanti.click().catch(() => {});
        await finche(() => p.dove() === '/agenda', 'con le sei cifre si entra');
        chiavi.pagina = p;
      });
      await riga(33, async () => {
        const b = await h.pagina(null);
        await h.accedi(b, aiuto.email);
        await finche(() => b.dove() === '/agenda', 'il barbiere entra');
        await collega(b);
        const p = chiavi.pagina;
        await p.vai('/salone/accessi');
        await p.id(`persona-${aiuto.id}`).click();
        await p.id('telefono-perso').click();
        await p.id('conferma-telefono-perso').click();
        await finche(
          () => psql(`select count(*) from auth.sessions where user_id = '${aiuto.id}'`) === '0',
          'il barbiere esce da tutti i dispositivi',
        );
        const v = await h.pagina(null);
        await h.accedi(v, aiuto.email);
        await v.vede(/Email o password non corrett/);
        await v.bottone('Password dimenticata?').click();
        await finche(() => v.dove() === '/accesso/password', 'si apre Password dimenticata');
        await v.campo('Email').fill(aiuto.email);
        const vecchie = await h.giaArrivate(aiuto.email);
        await v.bottone('Mandami il codice').click();
        await v.campo('Nuova password').waitFor();
        const cifre = await h.codice(aiuto.email, vecchie);
        await v.locator('input:visible').first().pressSequentially(cifre);
        await v.campo('Nuova password').fill('Rientrato-nel-giro-27');
        await v.bottone('Salva la nuova password').click();
        await finche(() => v.dove() === '/agenda', 'rientra da Password dimenticata');
        await collega(v);
      });
    },

    async function agenda(riga) {
      await riga(21, async () => {
        const cliente = await h.account('Aldo');
        const giorno = giornoAperto(1);
        await prenota(await h.pagina(cliente), { giorno, ora: '9:30', barbiere: 'Vincenzo V.' });
        const id = await finche(
          () => psql(`select id from public.appuntamenti where cliente_id = '${cliente.id}'`),
          'il cliente prenota',
        );
        const largo = { viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false };
        for (const chi of [luigi, vincenzo]) {
          const p = await h.pagina(await chi(), largo);
          await p.vai('/agenda');
          const oggi = giornoLungo(iso(new Date()));
          await p
            .getByRole('heading', { name: new RegExp(oggi, 'i') })
            .first()
            .waitFor();
          await p.vai(`/agenda?giorno=${giorno}`);
          await p
            .getByRole('heading', { name: new RegExp(giornoLungo(giorno), 'i') })
            .first()
            .waitFor();
          await p.vede(/Aldo P/);
          await p.id('segmento-elenco').click();
          await p.id(`elenco-${id}`).waitFor();
          await p.id('segmento-settimana').click();
          // La settimana mostra un barbiere alla volta.
          await p.getByRole('radio', { name: 'Vincenzo V.' }).filter({ visible: true }).click();
          await p.vede(/Aldo P/);
        }
        const b = await h.pagina(await vincenzo());
        await b.vai('/salone');
        await b.id('salone-account').waitFor();
        verifica(!(await b.id('menu-avvisi').isVisible()), 'il barbiere non ha gli Avvisi');
        verifica(!(await b.id('salone-numeri').isVisible()), 'il barbiere non ha i Numeri');
        verifica(!(await b.id('salone-accessi').isVisible()), 'il barbiere non ha Chi può entrare');
      });
    },

    async function senzaLApp(riga) {
      const p = await titolare();
      const telefono = `333${String(Date.now()).slice(-7)}`;
      const giorno = giornoAperto(2);
      const dati = { telefono, barbiere: 'Vincenzo I.', giorno };
      await riga(22, async () => {
        await nuovo(p, { ...dati, nome: 'Pino', cognome: 'Senzapp', ora: '10:00' });
        await p.id('salva-appuntamento').click();
        await finche(() => senzaApp(telefono) === '1', 'la persona nasce');
        await finche(() => p.dove() === '/agenda', "torna all'agenda");
        await p.scorriA(giorno);
        await p.vede(/Pino S/);
        await p.vai('/clienti');
        await p.id('cerca-cliente').fill('Senzapp');
        await p.vede(/Pino Senzapp/);
      });
      await riga(23, async () => {
        await nuovo(p, { ...dati, nome: 'Giuseppe', cognome: 'Altro', ora: '11:00' });
        await p.id('salva-appuntamento').click();
        await p.vede(/Questo telefono c.è già/i);
        await p.inizia('e-lui-').first().click();
        await finche(
          () =>
            psql(`select count(*) from public.appuntamenti a
join public.clienti_senza_app c on c.id = a.cliente_senza_app_id
where c.telefono_cifre = '${telefono}'`) === '2',
          "l'appuntamento va alla persona giusta",
        );
        verifica(senzaApp(telefono) === '1', 'nessuna persona doppia');
      });
      await riga(27, async () => {
        await p.vai('/clienti');
        await p.id('cerca-cliente').fill('Senzapp');
        await p.inizia('cliente-').filter({ hasText: 'Senzapp' }).first().click();
        await p.id('cambia-senza-carta').click();
        await p.id('anteprima-senza-carta').waitFor();
        await p.id('conferma-senza-carta').click();
        await p.bottone('Ridai la carta').waitFor();
      });
    },

    async function fissi(riga) {
      await riga(24, async () => {
        const p = await titolare();
        const giorno = giornoAperto(0);
        const dopo = iso(new Date(new Date(`${giorno}T12:00:00Z`).getTime() + 14 * 864e5));
        metti(await h.account('Occupa'), 'Emanuele I.', dopo, '16:00');
        const dati = { nome: 'Fisso', cognome: 'Settimanale', barbiere: 'Emanuele I.' };
        await nuovo(p, { ...dati, giorno, ora: '16:00', cadenza: 1 });
        await p.id('riepilogo-date').waitFor();
        await p
          .id(`data-${dopo}`)
          .getByText(/occupat/i)
          .waitFor();
      });
    },

    async function fineGiornata(riga) {
      await riga(25, async () => {
        const [viene, manca] = [await h.account('Viene'), await h.account('Manca')];
        const ieri = iso(new Date(Date.now() - 864e5));
        const [a, b] = [
          metti(viene, 'Luigi G.', ieri, '10:00'),
          metti(manca, 'Vincenzo V.', ieri, '11:00'),
        ];
        const timbri = (c) =>
          psql(`select coalesce(sum(timbri), 0) from public.carte where cliente_id = '${c.id}'`);
        const p = await titolare();
        await p.vai('/agenda');
        await p.getByRole('button', { name: /^Apri: .*da confermare/ }).click();
        await p.id(`scelta-${b}-nonVenuto`).click();
        await p.id('fine-giornata-conferma').click();
        await p.id('fine-giornata-esito').waitFor();
        verifica(timbri(viene) === '1', 'chi è venuto riceve il timbro');
        verifica(timbri(manca) === '0', 'chi manca non lo riceve');
        await p.id(`correggi-${b}`).click();
        await p.id('correzione-conferma').click();
        await finche(() => timbri(manca) === '1', 'la correzione dà il timbro');
        verifica(a !== b, 'due appuntamenti diversi');
      });
    },

    async function clienti(riga) {
      await riga(26, async () => {
        const cliente = await h.account('Renato', { cognome: 'Cercami' });
        psql(`update public.profili set telefono = '3331112233' where id = '${cliente.id}'`);
        metti(cliente, 'Vincenzo V.', giornoAperto(3), '10:00');
        for (const chi of [luigi, vincenzo]) {
          const p = await h.pagina(await chi());
          await p.vai('/clienti');
          await p.id('cerca-cliente').fill('cercami');
          await p.id(`cliente-${cliente.id}`).click();
          await p.id('scheda-carta').waitFor();
          await p.id('scheda-storia').waitFor();
          await p.id('riquadro-prossimo').getByText(/10:00/).waitFor();
          const telefono = p.id('scheda-telefono');
          await telefono.waitFor();
          const testo = (await telefono.innerText()).replace(/\D/g, '');
          verifica(testo.endsWith('3331112233'), 'si legge il telefono');
        }
      });
    },

    async function avvisi(riga) {
      await riga(28, async () => {
        const cliente = await h.account('Ada');
        await h.rpc(cliente, 'cambia_consenso', { quale: 'promozioni', valore: true, testo: null });
        const p = await titolare();
        await p.vai('/avvisi/pronti/compleanno');
        await p.id('anteprima-avviso').waitFor();
        await p.vai('/avvisi/nuovo');
        const titolo = `Novità ${Date.now() % 1e5}`;
        await p.campo('Titolo').fill(titolo);
        await p.campo('Testo').fill('Da domani apriamo prima.');
        const anteprima = await p.id('anteprima-avviso').innerText();
        verifica(anteprima.includes(titolo), "l'anteprima cambia mentre scrivi");
        await p.id('quando-subito').click();
        await p.id('salva-avviso').click();
        const conta = () => psql(`select count(*) from public.avvisi where titolo = '${titolo}'`);
        const rifiuto = p.testo(/^A quest’ora no/);
        await p.id('pannello-invia').or(rifiuto).first().waitFor();
        const orario = psql(
          "select (now() at time zone 'Europe/Rome')::time between '09:00' and '20:30'",
        );
        verifica(conta() === '0', 'prima di partire chiede conferma');
        if (orario === 't') await p.id('conferma-invia').click();
        else {
          // Presto la mattina o la sera tardi l'app rifiuta e propone la prima ora buona.
          verifica(await rifiuto.isVisible(), 'fuori orario non parte');
          await p.testo(/^Programma per/).click();
          await p.id('salva-avviso').click();
        }
        await finche(() => conta() === '1', "l'avviso è salvato");
        // L'ora la decide il motore: lo si fa girare a mezzogiorno del giorno scelto.
        psql(`update public.avvisi set invia_il = (current_date + time '11:59') at time zone 'Europe/Rome' where titolo = '${titolo}';
select private.accoda_avvisi_alle(500, (current_date + time '12:00') at time zone 'Europe/Rome');`);
        const c = await h.pagina(cliente);
        await c.vai('/i-tuoi-avvisi');
        await c.vede(titolo);
      });
    },

    async function impostazioni(riga) {
      await riga(29, async () => {
        const p = await titolare();
        // Ogni volta un prezzo diverso da quello che c'è, o la prova passerebbe senza salvare.
        const centesimi = () =>
          Number(psql("select prezzo_centesimi from public.servizi where nome = 'Taglio bambino'"));
        const prezzo = centesimi() === 1350 ? 1450 : 1350;
        const scritto = (prezzo / 100).toFixed(2).replace('.', ',');
        await p.vai('/salone/servizi');
        await p.inizia('servizio-').filter({ hasText: 'Taglio bambino' }).click();
        await p.id('campo-prezzo').locator('input').or(p.campo('Prezzo')).first().fill(scritto);
        await p.id('salva-servizio').click();
        await finche(() => centesimi() === prezzo, 'il prezzo è salvato');
        const c = await h.pagina(await h.account('Guarda'));
        await c.vai('/prenota');
        await c.getByRole('radio', { name: new RegExp(`^Taglio bambino.*${scritto}`) }).waitFor();
        for (const dove of ['barbieri', 'orari', 'regole', 'contatti', 'carta']) {
          await p.vai(`/salone/${dove}`);
          await p.getByRole('heading').filter({ visible: true }).first().waitFor();
          verifica(!(await p.testo(/Riprova/).isVisible()), `Salone, ${dove} si apre`);
        }
        const giorno = giornoAperto(5);
        const cliente = await h.account('Saltato');
        const id = metti(cliente, 'Emanuele I.', giorno, '18:00');
        await p.vai(`/salone/chiusure/nuova?dal=${giorno}&al=${giorno}`);
        await p.getByRole('radio', { name: 'Emanuele I.' }).click();
        await p.bottone('Vedi chi sono').click();
        await p.vede(/Saltato/);
        await p.id('chiudi').click();
        const conferma = p.id('conferma-annulla');
        await conferma.waitFor({ timeout: 2500 }).then(
          () => conferma.click(),
          () => {},
        );
        await finche(
          () => psql(`select stato from public.appuntamenti where id = '${id}'`) === 'annullato',
          "l'appuntamento salta",
        );
        await p.id('riepilogo-frase').waitFor();
        await p.id('riapri').click();
        await p.bottone('Sì, riapri').click();
      });
      await riga(30, async () => {
        const p = await titolare();
        for (const [dove, cosa] of [
          ['foto', 'totale-lavori'],
          ['vetrina', /1 prodotto/],
          ['numeri', 'numeri-appuntamenti'],
          ['calendari', /Quale calendario usi/],
        ]) {
          await p.vai(`/salone/${dove}`);
          if (typeof cosa === 'string') await p.id(cosa).waitFor();
          else await p.vede(cosa);
          verifica(!(await p.testo(/^Riprova$/).isVisible()), `Salone, ${dove} si apre`);
        }
      });
      await riga(31, async () => {
        const p = await titolare();
        await p.vai('/salone/accessi');
        for (const [chi, ruolo] of [
          [await luigi(), /Proprietario/],
          [await vincenzo(), /Barbiere/],
        ]) {
          const persona = p.id(`persona-${chi.id}`);
          await persona.waitFor();
          verifica(ruolo.test(await persona.innerText()), `si legge il ruolo di ${chi.nome}`);
        }
      });
    },
  ];
};

module.exports.seiCifre = seiCifre;
