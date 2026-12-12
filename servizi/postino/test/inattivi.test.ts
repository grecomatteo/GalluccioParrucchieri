import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componiEmailInattivita, creaSpedizioneAvvisi } from '../src/email.ts';
import type { EsitoEmail } from '../src/esiti.ts';
import {
  AVVISI_PER_GIRO,
  creaAvvisiInattivita,
  type AvvisoInattivita,
  type CodaAvvisi,
  type EsitoAvviso,
} from '../src/inattivi.ts';
import type { Campi } from '../src/log.ts';

const avviso = (i: number, extra: Partial<AvvisoInattivita> = {}): AvvisoInattivita => ({
  utenteId: `utente-${i}`,
  presa: `presa-${i}`,
  email: `cliente${i}@example.com`,
  nome: 'Anna',
  // Le 9:00 del 13 febbraio 2027 a Roma.
  cancellazioneDal: new Date('2027-02-13T08:00:00Z'),
  tentativi: 1,
  fusoOrario: 'Europe/Rome',
  salone: {
    indirizzo: 'Via Vanvitelli 2',
    citta: 'Mercato San Severino',
    telefono: '+393338772310',
  },
  ...extra,
});

function codaFinta(avvisi: AvvisoInattivita[], segnaRompe = false) {
  const daPrendere = [...avvisi];
  const segnati: [string, EsitoAvviso, string | null][] = [];
  let prese = 0;
  const coda: CodaAvvisi = {
    async prendi(quanti) {
      prese += 1;
      return daPrendere.splice(0, quanti);
    },
    async segna(utenteId, _presa, esito, errore) {
      if (segnaRompe) throw new Error('collegamento perso');
      segnati.push([utenteId, esito, errore]);
      return esito === 'inviato' ? 'inviato' : esito === 'definitivo' ? 'fallito' : 'in_attesa';
    },
  };
  return { coda, segnati, prese: () => prese };
}

function registro() {
  const righe: { livello: string; evento: string; campi: Campi | undefined }[] = [];
  return {
    log: (livello: string, evento: string, campi?: Campi) => righe.push({ livello, evento, campi }),
    righe,
  };
}

test('avvisi: spedisce quelli pronti e li chiude come inviati', async () => {
  const c = codaFinta([avviso(1), avviso(2)]);
  const spediti: string[] = [];
  const r = registro();
  const n = await creaAvvisiInattivita({
    coda: c.coda,
    log: r.log,
    invia: async (a) => {
      spediti.push(a.utenteId);
      return { tipo: 'inviata' };
    },
  }).spedisci();
  assert.equal(n, 2);
  assert.deepEqual(spediti, ['utente-1', 'utente-2']);
  assert.deepEqual(c.segnati, [
    ['utente-1', 'inviato', null],
    ['utente-2', 'inviato', null],
  ]);
});

test('avvisi: senza indirizzo si chiude senza provare, e si va avanti', async () => {
  const c = codaFinta([avviso(1, { email: null }), avviso(2)]);
  let provate = 0;
  await creaAvvisiInattivita({
    coda: c.coda,
    log: () => {},
    invia: async () => {
      provate += 1;
      return { tipo: 'inviata' };
    },
  }).spedisci();
  assert.equal(provate, 1);
  assert.deepEqual(c.segnati[0], ['utente-1', 'definitivo', 'email assente o mai confermata']);
  assert.deepEqual(c.segnati[1], ['utente-2', 'inviato', null]);
});

test('avvisi: al primo errore temporaneo del server email si ferma', async () => {
  const c = codaFinta([avviso(1), avviso(2), avviso(3)]);
  await creaAvvisiInattivita({
    coda: c.coda,
    log: () => {},
    invia: async (): Promise<EsitoEmail> => ({ tipo: 'temporaneo', errore: '421 riprova' }),
  }).spedisci();
  assert.equal(c.prese(), 1);
  assert.deepEqual(c.segnati, [['utente-1', 'temporaneo', '421 riprova']]);
});

test('avvisi: indirizzo rifiutato chiude quello e passa al successivo', async () => {
  const c = codaFinta([avviso(1), avviso(2)]);
  let primo = true;
  await creaAvvisiInattivita({
    coda: c.coda,
    log: () => {},
    invia: async (): Promise<EsitoEmail> => {
      if (primo) {
        primo = false;
        return { tipo: 'definitivo', errore: '550 casella inesistente' };
      }
      return { tipo: 'inviata' };
    },
  }).spedisci();
  assert.deepEqual(
    c.segnati.map(([u, e]) => [u, e]),
    [
      ['utente-1', 'definitivo'],
      ['utente-2', 'inviato'],
    ],
  );
});

test("avvisi: un'eccezione della spedizione è un errore temporaneo, senza l'indirizzo", async () => {
  const c = codaFinta([avviso(1)]);
  await creaAvvisiInattivita({
    coda: c.coda,
    log: () => {},
    invia: async () => {
      throw new Error('socket chiuso verso cliente1@example.com');
    },
  }).spedisci();
  assert.equal(c.segnati[0]?.[1], 'temporaneo');
  assert.doesNotMatch(c.segnati[0]?.[2] ?? '', /cliente1@example\.com/);
});

test('avvisi: al massimo dieci per giro, e niente dopo la chiusura del processo', async () => {
  const tanti = Array.from({ length: AVVISI_PER_GIRO + 5 }, (_, i) => avviso(i));
  const c = codaFinta(tanti);
  const invia = async (): Promise<EsitoEmail> => ({ tipo: 'inviata' });
  assert.equal(await creaAvvisiInattivita({ coda: c.coda, log: () => {}, invia }).spedisci(), 10);
  const ferma = codaFinta([avviso(1)]);
  assert.equal(
    await creaAvvisiInattivita({ coda: ferma.coda, log: () => {}, invia }).spedisci(() => true),
    0,
  );
  assert.equal(ferma.prese(), 0);
});

test('avvisi: se la chiusura sul database non riesce lo scrive nel registro e va avanti', async () => {
  const c = codaFinta([avviso(1), avviso(2)], true);
  const r = registro();
  const n = await creaAvvisiInattivita({
    coda: c.coda,
    log: r.log,
    invia: async () => ({ tipo: 'inviata' }),
  }).spedisci();
  assert.equal(n, 0);
  assert.equal(r.righe.filter((x) => x.evento === 'avviso_inattivita_non_chiuso').length, 2);
});

test('avvisi: il registro non contiene mai indirizzi né nomi', async () => {
  const c = codaFinta([avviso(1), avviso(2, { email: null })]);
  const r = registro();
  await creaAvvisiInattivita({
    coda: c.coda,
    log: r.log,
    invia: async () => ({ tipo: 'definitivo', errore: '550 rifiutato' }),
  }).spedisci();
  const testo = JSON.stringify(r.righe);
  assert.doesNotMatch(testo, /@example\.com/);
  assert.doesNotMatch(testo, /Anna/);
});

test('email di avviso: oggetto, date nel fuso del salone, nessun allegato', () => {
  const e = componiEmailInattivita(avviso(1), { nomeMittente: 'Galluccio Parrucchieri' });
  assert.equal(e.a, 'cliente1@example.com');
  assert.equal(e.oggetto, 'Il tuo account Galluccio Parrucchieri sta per essere eliminato');
  assert.match(e.testo, /^Ciao Anna,/);
  assert.match(e.testo, /da sabato 13 febbraio 2027 elimineremo il tuo account/);
  assert.match(e.testo, /entro venerdì 12 febbraio 2027/);
  assert.match(e.testo, /Via Vanvitelli 2, Mercato San Severino/);
  assert.match(e.testo, /messaggio di servizio, non pubblicità/);
  assert.equal(e.ics, null);
});

test('email di avviso: a mezzanotte e mezza di Roma vale già il giorno di Roma', () => {
  const e = componiEmailInattivita(
    avviso(1, { cancellazioneDal: new Date('2027-03-01T23:30:00Z') }),
    { nomeMittente: 'Galluccio Parrucchieri' },
  );
  assert.match(e.testo, /da martedì 2 marzo 2027/);
  assert.match(e.testo, /entro lunedì 1 marzo 2027/);
});

test('email di avviso: senza nome, e con un nome che prova a scrivere HTML', () => {
  const senza = componiEmailInattivita(avviso(1, { nome: '  ' }), { nomeMittente: 'G' });
  assert.match(senza.testo, /^Ciao,/);
  const strano = componiEmailInattivita(avviso(1, { nome: '<script>alert(1)</script>' }), {
    nomeMittente: 'G',
  });
  assert.doesNotMatch(strano.html, /<script>/);
  assert.match(strano.html, /&lt;script&gt;/);
});

test('email di avviso: senza indirizzo non si compone', () => {
  assert.throws(() => componiEmailInattivita(avviso(1, { email: null }), { nomeMittente: 'G' }));
});

test('spedizione degli avvisi: 550 sul destinatario è definitivo, 421 temporaneo', async () => {
  const config = {
    host: 'h',
    port: 587,
    tls: true,
    utente: 'u',
    password: 'p',
    mittente: 'm@example.com',
    nomeMittente: 'G',
    sito: null,
  };
  const errore = (responseCode: number) =>
    Object.assign(new Error(`${responseCode} errore`), { responseCode, command: 'RCPT TO' });
  const rifiutata = creaSpedizioneAvvisi(config, async () => {
    throw errore(550);
  });
  assert.equal((await rifiutata(avviso(1))).tipo, 'definitivo');
  const occupata = creaSpedizioneAvvisi(config, async () => {
    throw errore(421);
  });
  assert.equal((await occupata(avviso(1))).tipo, 'temporaneo');
  const ok = creaSpedizioneAvvisi(config, async () => {});
  assert.equal((await ok(avviso(1))).tipo, 'inviata');
});
