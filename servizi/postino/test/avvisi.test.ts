// Avvisi ai clienti (migrazione 0086): dalla riga del database alla notifica e all'email, con il
// collegamento per smettere, e il motore richiamato finché ha lavoro.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  accodaAvvisi,
  creaCoda,
  type Coda,
  type Messaggio,
  type Notifica,
  type NotificaAvviso,
} from '../src/coda.ts';
import type { ConfigurazioneEmail } from '../src/configurazione.ts';
import {
  componiEmail,
  creaInvioSmtp,
  creaSpedizioneEmail,
  senzaCollegamento,
} from '../src/email.ts';
import { CANALE_NOVITA, messaggiPush, type EsitoEmail } from '../src/esiti.ts';
import { creaPostino, LOTTO, type Dipendenze } from '../src/postino.ts';
import { avviaSmtpFinto } from './smtp-finto.ts';

const ADESSO = new Date('2027-01-12T08:00:00Z');
const GETTONE = '7d0c3c4e-0000-4000-8000-00000000000a';
const avviso = (extra: Partial<NotificaAvviso> = {}): NotificaAvviso => ({
  id: '1',
  presa: 'p',
  tipo: 'avviso',
  avvisoId: '7d0c3c4e-0000-4000-8000-000000000001',
  titolo: 'Tanti auguri, Anna!',
  testo: 'Buon compleanno da tutto il salone.',
  azione: 'prenota',
  scadeIl: new Date('2027-01-12T20:00:00Z'),
  gettone: GETTONE,
  fusoOrario: 'Europe/Rome',
  tentativi: 0,
  dispositivi: [],
  email: 'anna@example.com',
  salone: { indirizzo: 'Via Roma 1', citta: '70100 Bari', telefono: '+390801234567' },
  ...extra,
});
const CONFIG = {
  nomeMittente: 'Galluccio Parrucchieri',
  sito: 'https://galluccio.example',
  mittente: 'noreply@galluccio.example',
};
const SMETTI = `https://galluccio.example/disiscrizione#g=${GETTONE}`;

const conferma = (id: string): Notifica => ({
  ...avviso(),
  id,
  tipo: 'confermata',
  appuntamentoId: '7d0c3c4e-0000-4000-8000-0000000000ff',
  inizio: new Date('2027-01-14T10:00:00Z'),
  fine: new Date('2027-01-14T10:30:00Z'),
  servizio: 'Taglio',
  barbiere: 'Luigi',
});

/** Un postino con i lotti dati: chi ha prenotato un'email e come si è chiusa ogni riga. */
function giroFinto(lotti: Messaggio[][], email: (n: Messaggio) => Promise<EsitoEmail>) {
  const prenotate: string[] = [];
  const esiti: [string, string][] = [];
  const coda = {
    prendiLotto: async () => lotti.shift() ?? [],
    prenotaEmail: async (id: string) => (prenotate.push(id), { esito: 'invia' }),
    segnaInviata: async (id: string) => (esiti.push([id, 'inviata']), true),
    segnaFallita: async (id: string) => (esiti.push([id, 'fallita']), 'fallita'),
    rimanda: async (id: string) => (esiti.push([id, 'rimandata']), 'in_attesa'),
  } as unknown as Coda;
  const postino = (extra: Partial<Dipendenze> = {}) =>
    creaPostino({
      coda,
      push: {
        invia: async () => ({ tipo: 'ok', ticket: [] }),
        ricevute: async () => ({ tipo: 'errore', errore: '' }),
      },
      log: () => {},
      email,
      ...extra,
    });
  return { prenotate, esiti, postino };
}

test('notifica: canale suo, priorità normale, solo tipo e id nei dati, scade con l’avviso', () => {
  const token = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaa]';
  const n = avviso({ email: null, dispositivi: [{ dispositivoId: 'd1', token }] });
  assert.deepEqual(messaggiPush(n, ADESSO), [
    {
      to: token,
      title: 'Tanti auguri, Anna!',
      body: 'Buon compleanno da tutto il salone.',
      data: { tipo: 'avviso', avviso_id: n.avvisoId },
      sound: 'default',
      channelId: CANALE_NOVITA,
      collapseId: n.avvisoId,
      tag: n.avvisoId,
      priority: 'normal',
      ttl: 12 * 3600,
    },
  ]);
  assert.equal(messaggiPush(n, n.scadeIl)[0]?.ttl, 60);
  // Vale tre giorni, ma un telefono riacceso di notte non suona: alle 9:00 di Roma restano 12 ore.
  const lungo = { ...n, scadeIl: new Date('2027-01-15T08:00:00Z') };
  assert.equal(messaggiPush(lungo, ADESSO)[0]?.ttl, 12 * 3600);
  assert.equal(messaggiPush(lungo, new Date('2027-01-12T19:59:50Z'))[0]?.ttl, 60);
});

test('email: oggetto, pulsante, motivo e collegamento per smettere nel testo e nell’HTML', () => {
  const e = componiEmail(avviso(), { ...CONFIG, sito: 'https://galluccio.example/' }, ADESSO);
  assert.equal(e.oggetto, 'Tanti auguri, Anna!');
  assert.equal(e.disiscrizione, SMETTI);
  assert.equal(e.ics, null);
  for (const corpo of [e.testo, e.html]) {
    assert.ok(corpo.includes('Buon compleanno da tutto il salone.'));
    assert.ok(corpo.includes('https://galluccio.example/prenota'));
    assert.ok(corpo.includes('perché hai scelto offerte e sorprese dal salone'));
    assert.ok(corpo.includes(SMETTI) && corpo.includes('Non riceverne più'));
    assert.ok(corpo.includes('Via Roma 1'));
    assert.doesNotMatch(corpo, /undefined|null|Invalid/);
  }
});

test('email: senza azione niente pulsante; i caratteri speciali non diventano HTML', () => {
  const e = componiEmail(
    avviso({
      azione: null,
      titolo: 'Ciao <b>"Anna" & co',
      testo: '<script>alert(1)</script> & altro',
    }),
    CONFIG,
    ADESSO,
  );
  assert.doesNotMatch(e.html, /<script>|<b>"|\/prenota/);
  assert.match(e.html, /Ciao &lt;b&gt;&quot;Anna&quot; &amp; co/);
  assert.match(e.testo, /<script>alert\(1\)<\/script> & altro/);
});

test('senza sito o senza gettone l’email non parte, e non consuma il tetto', async () => {
  const spedite: string[] = [];
  const invia = async (e: { a: string }) => void spedite.push(e.a);
  const con = (sito: string | null) =>
    creaSpedizioneEmail({ ...CONFIG, sito } as ConfigurazioneEmail, invia);
  assert.equal((await con(null)(avviso(), ADESSO)).tipo, 'definitivo');
  assert.equal((await con(CONFIG.sito)(avviso({ gettone: null }), ADESSO)).tipo, 'definitivo');
  assert.equal((await con(CONFIG.sito)(avviso(), ADESSO)).tipo, 'inviata');
  assert.deepEqual(spedite, ['anna@example.com']);

  const g = giroFinto([[avviso()]], async () => assert.fail('non si spedisce'));
  await g.postino({ emailImpossibile: (n) => senzaCollegamento(n, { sito: null }) }).giro();
  assert.deepEqual(g.prenotate, []);
  assert.deepEqual(g.esiti, [['1', 'fallita']]);
});

test('un avviso lento o rifiutato non rimanda la conferma del lotto dopo', async () => {
  // Il primo lotto è pieno di avvisi; la conferma arriva mentre partono.
  const lotti = () => [
    Array.from({ length: LOTTO }, (_, i) => avviso({ id: `a${i}` })),
    [conferma('c1')],
  ];
  const rifiutati = giroFinto(lotti(), async (n) =>
    n.tipo === 'avviso' ? { tipo: 'temporaneo', errore: '450' } : { tipo: 'inviata' },
  );
  await rifiutati.postino().giro();
  assert.deepEqual(rifiutati.esiti.at(-1), ['c1', 'inviata']);
  // Dopo il primo rifiuto gli altri avvisi aspettano senza essere provati.
  assert.equal(rifiutati.prenotate.length, 2);

  const lenti = giroFinto(lotti(), async (n) => {
    if (n.tipo === 'avviso') await new Promise((r) => setTimeout(r, 15));
    return { tipo: 'inviata' };
  });
  await lenti.postino({ budgetEmailMs: 10 }).giro();
  assert.deepEqual(
    lenti.esiti.filter(([, e]) => e === 'inviata').map(([id]) => id),
    ['a0', 'c1'],
  );

  // Al contrario sì: se il server rifiuta una conferma, gli avvisi non insistono.
  const giu = giroFinto([[conferma('c1'), avviso()]], async () => ({
    tipo: 'temporaneo',
    errore: '421',
  }));
  await giu.postino().giro();
  assert.deepEqual(giu.prenotate, ['c1']);
  assert.deepEqual(giu.esiti, [
    ['c1', 'fallita'],
    ['1', 'rimandata'],
  ]);
});

test('SMTP: List-Unsubscribe con lo stesso indirizzo, solo negli avvisi', async () => {
  const smtp = await avviaSmtpFinto();
  try {
    const invia = creaInvioSmtp({
      ...CONFIG,
      host: '127.0.0.1',
      port: smtp.porta,
      tls: false,
      utente: 'u',
      password: 'p',
    });
    const { disiscrizione, ...senza } = componiEmail(avviso(), CONFIG, ADESSO);
    await invia({ ...senza, disiscrizione: disiscrizione! });
    await invia(senza);
    const intestazioni = smtp.ricevute.map((r) =>
      r.grezza.split('\r\n\r\n')[0]!.replace(/\r\n\s+/g, ' '),
    );
    assert.ok(intestazioni[0]!.includes(`List-Unsubscribe: <${SMETTI}>`), intestazioni[0]);
    assert.doesNotMatch(intestazioni[1]!, /List-Unsubscribe/);
  } finally {
    await smtp.chiudi();
  }
});

test('dal database: la riga di un avviso con i suoi campi, un’azione sconosciuta si ignora', async () => {
  const riga = {
    id: '7',
    presa: 'p',
    tipo: 'avviso',
    fuso_orario: 'Europe/Rome',
    tentativi: 0,
    dispositivi: [],
    email: 'anna@example.com',
    avviso_ricevuto_id: 'a1',
    titolo: 'Titolo',
    testo: 'Testo',
    azione: 'altro',
    scade_il: ADESSO,
    gettone: GETTONE,
  };
  const pool = { query: async () => ({ rows: [riga, { ...riga, azione: 'vetrina' }] }) };
  const [a, b] = await creaCoda(pool as unknown as Parameters<typeof creaCoda>[0]).prendiLotto(10);
  assert.ok(a && 'avvisoId' in a && b && 'avvisoId' in b);
  assert.deepEqual([a.avvisoId, a.titolo, a.testo, a.azione], ['a1', 'Titolo', 'Testo', null]);
  assert.deepEqual([a.scadeIl, a.gettone, b.azione], [ADESSO, GETTONE, 'vetrina']);
});

test('motore: richiamato finché risponde zero, al più 20 volte, e si ferma alla chiusura', async () => {
  const conta = async (risposte: (volta: number) => number, fermato?: () => boolean) => {
    let volte = 0;
    const pool = { query: async () => ({ rows: [{ quanti: risposte((volte += 1)) }] }) };
    const totale = await accodaAvvisi(
      pool as unknown as Parameters<typeof accodaAvvisi>[0],
      fermato,
    );
    return [totale, volte];
  };
  assert.deepEqual(await conta((v) => (v <= 2 ? 500 : 0)), [1000, 3]);
  assert.deepEqual(await conta(() => 500), [10_000, 20]);
  assert.deepEqual(
    await conta(
      () => 500,
      () => true,
    ),
    [0, 0],
  );
});

test('tetto degli avvisi pieno: un evento suo, l’allarme delle conferme non suona', async () => {
  const domani = new Date('2027-01-13T08:00:00Z');
  const eventi: [string, string, unknown][] = [];
  const rimandate: unknown[] = [];
  let lotti = 0;
  const coda = {
    prendiLotto: async () => ((lotti += 1) === 1 ? [avviso(), avviso({ id: '2' })] : []),
    prenotaEmail: async () => ({ esito: 'domani', riprovaIl: domani }),
    rimanda: async (id: string, _p: string, _r: unknown, _u: boolean, dopo: Date) => {
      rimandate.push([id, dopo]);
      return 'in_attesa';
    },
  } as unknown as Coda;
  await creaPostino({
    coda,
    push: {
      invia: async () => ({ tipo: 'ok', ticket: [] }),
      ricevute: async () => ({ tipo: 'errore', errore: '' }),
    },
    log: (l, e, c) => void eventi.push([l, e, c]),
    email: async () => assert.fail('oltre il tetto non si spedisce'),
  }).giro();
  assert.deepEqual(rimandate, [
    ['1', domani],
    ['2', domani],
  ]);
  assert.deepEqual(
    eventi.filter(([, e]) => e.startsWith('tetto')),
    [['info', 'tetto_email_avvisi', { rimandate: 2 }]],
  );
});
