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

test('email: niente tracciamento (T5-16), nessuna immagine da scaricare e collegamenti solo al sito', () => {
  const e = componiEmail(avviso(), { ...CONFIG, sito: 'https://galluccio.example/' }, ADESSO);
  const immagini = [...e.html.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(immagini, ['cid:logo@galluccio-parrucchieri']);
  const dove = [...e.html.matchAll(/href="([^"]*)"/g)].map((m) => m[1] ?? '');
  // Pulsante, telefono del salone e "Non riceverne più".
  assert.equal(dove.length, 3);
  for (const d of dove) assert.match(d, /^(https:\/\/galluccio\.example\/|tel:\+?\d+$)/);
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

/**
 * Una coda che si comporta come quella vera (prima il servizio, poi gli avvisi, chi si rimanda torna
 * dopo un minuto) e un Expo guasto o sano, con un orologio che va avanti solo quando si aspetta lui.
 */
function codaConExpo(righe: Messaggio[], email?: (n: Messaggio) => Promise<EsitoEmail>) {
  let ora = 0;
  const pronta = new Map(righe.map((n) => [n.id, 0]));
  const tutte = new Map(righe.map((n) => [n.id, n]));
  const tentativi = new Map<string, number>();
  const inviate: string[] = [];
  const richieste: string[][] = [];
  const eventi: string[] = [];
  const allarmi: [string, number][] = [];
  let prese = 0;
  let prima = () => {};
  const stato = { guasto: true, attesa: 15_000, sano: 100 };
  const riprova = (id: string, ms: number) => pronta.set(id, ora + ms);
  const coda = {
    prendiLotto: async (quanti: number) => {
      prima();
      prese += 1;
      const lotto = [...pronta]
        .filter(([, quando]) => quando <= ora)
        .map(([id]) => ({ ...tutte.get(id)!, tentativi: tentativi.get(id) ?? 0 }))
        .sort((a, b) => Number(a.tipo === 'avviso') - Number(b.tipo === 'avviso'))
        .slice(0, quanti);
      for (const n of lotto) pronta.delete(n.id);
      return lotto;
    },
    segnaInviata: async (id: string) => (inviate.push(id), true),
    segnaFallita: async (id: string) => {
      tentativi.set(id, (tentativi.get(id) ?? 0) + 1);
      riprova(id, 60_000);
      return 'in_attesa';
    },
    rimanda: async (id: string) => (riprova(id, 60_000), 'in_attesa'),
    prenotaEmail: async () => ({ esito: 'invia' }),
  } as unknown as Coda;
  const postino = creaPostino({
    coda,
    ...(email ? { email } : {}),
    push: {
      invia: async (messaggi) => {
        richieste.push(messaggi.map((m) => m.to));
        ora += stato.guasto ? stato.attesa : stato.sano;
        return stato.guasto
          ? { tipo: 'temporaneo', errore: 'rete: tempo scaduto' }
          : { tipo: 'ok', ticket: messaggi.map((m) => ({ stato: 'ok', id: `t-${m.to}` })) };
      },
      ricevute: async () => ({ tipo: 'errore', errore: '' }),
    },
    log: (livello, evento) => {
      eventi.push(evento);
      if (livello === 'errore') allarmi.push([evento, ora]);
    },
    orologio: () => ora,
  });
  return {
    postino,
    stato,
    inviate,
    richieste,
    eventi,
    allarmi,
    tentativi,
    aggiungi: (n: Messaggio) => (tutte.set(n.id, n), pronta.set(n.id, ora)),
    avanti: (ms: number) => (ora += ms),
    adesso: () => ora,
    /** Quante prese da quando si guarda. */
    lotti: () => prese,
    primaDellaPresa: (f: () => void) => ((prima = f), (prese = 0)),
  };
}
const conTelefoni = (n: Messaggio, quanti = 1): Messaggio => ({
  ...n,
  email: null,
  dispositivi: Array.from({ length: quanti }, (_, i) => ({
    dispositivoId: `d-${n.id}-${i}`,
    token: `ExponentPushToken[${n.id}-${i}]`,
  })),
});
const conta = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);

test('Expo non risponde: un giro con 500 avvisi si ferma al primo errore e non consuma gli altri', async () => {
  const f = codaConExpo(
    Array.from({ length: 500 }, (_, i) => conTelefoni(avviso({ id: `a${i}` }), 3)),
  );
  const giro = await f.postino.giro();
  assert.equal(f.richieste.length, 1, 'una richiesta sola');
  assert.equal(f.adesso(), 15_000);
  assert.ok(conta(f.tentativi) <= 34, 'tentano solo quelli della prima richiesta');
  assert.equal(giro.ancora, false, 'il giro dopo aspetta il timer');
  assert.equal(f.eventi.filter((e) => e === 'push_rimandate').length, 1);
});

test('Expo non risponde per un’ora: gli avvisi provano con uno solo ogni cinque minuti, poi partono tutti', async () => {
  const f = codaConExpo(
    Array.from({ length: 500 }, (_, i) => conTelefoni(avviso({ id: `a${i}` }))),
  );
  await f.postino.giro();
  const primi = conta(f.tentativi);
  while (f.adesso() < 3_600_000) {
    f.avanti(30_000);
    const prima = f.adesso();
    await f.postino.giro();
    assert.ok(f.adesso() - prima <= 15_000);
  }
  assert.equal(primi, 100);
  assert.ok(conta(f.tentativi) - primi <= 12, `${conta(f.tentativi) - primi} tentativi in un'ora`);
  assert.ok(Math.max(...f.tentativi.values()) < 4, 'nessuno arriva al quarto');
  // Dopo dieci minuti di guasto è un allarme, prima no.
  assert.equal(f.allarmi[0]?.[0], 'push_rimandate');
  assert.ok(f.allarmi[0]![1] >= 600_000 && f.allarmi[0]![1] < 700_000);
  // Una conferma appena nata: al ritorno di Expo parte per prima e porta con sé gli avvisi.
  f.stato.guasto = false;
  f.avanti(60_000);
  f.aggiungi(conTelefoni(conferma('c1')));
  await f.postino.giro();
  assert.equal(f.inviate[0], 'c1');
  assert.equal(f.inviate.length, 501);
});

test('Expo non risponde: anche una coda di soli messaggi di servizio tiene il giro entro 45 secondi', async () => {
  const f = codaConExpo(Array.from({ length: 300 }, (_, i) => conTelefoni(conferma(`c${i}`), 10)));
  const giro = await f.postino.giro();
  assert.ok(f.adesso() <= 45_000, `${f.adesso()} ms`);
  assert.equal(giro.ancora, false);
  assert.ok(conta(f.tentativi) <= 30, 'chi non è stato provato non perde un tentativo');
});

test('Expo lento ma sano: il giro finisce in tempo e il seguente riparte subito', async () => {
  const f = codaConExpo(Array.from({ length: 1000 }, (_, i) => conTelefoni(conferma(`c${i}`))));
  f.stato.guasto = false;
  f.stato.sano = 10_000;
  // Dieci secondi a richiesta: due stanno nel tempo del giro.
  const giro = await f.postino.giro();
  assert.ok(f.adesso() <= 45_000);
  assert.equal(giro.ancora, true);
  assert.equal(conta(f.tentativi), 0);
  assert.ok(f.inviate.length === 200, `${f.inviate.length} inviate`);
});

test('Expo non risponde: le email degli avvisi e delle conferme partono lo stesso', async () => {
  const prenotate: string[] = [];
  const righe = [avviso({ id: 'a1' }), conTelefoni(avviso({ id: 'a2' })), avviso({ id: 'a3' })];
  const { postino, esiti } = giroFinto(
    [righe],
    async (n) => (prenotate.push(n.id), { tipo: 'inviata' }),
  );
  await postino({
    push: {
      invia: async () => ({ tipo: 'temporaneo', errore: 'HTTP 503' }),
      ricevute: async () => ({ tipo: 'errore', errore: '' }),
    },
  }).giro();
  assert.deepEqual(prenotate, ['a1', 'a3']);
  assert.deepEqual(Object.fromEntries(esiti), { a1: 'inviata', a2: 'fallita', a3: 'inviata' });
});

test('Expo non risponde con una conferma sola: dopo dieci minuti è un allarme; due errori lontani no', async () => {
  const f = codaConExpo([conTelefoni(conferma('c1'))]);
  const passa = async (fino: number) => {
    while (f.adesso() < fino) {
      await f.postino.giro();
      f.avanti(30_000);
    }
  };
  await passa(9 * 60_000);
  assert.deepEqual(f.allarmi, []);
  await passa(30 * 60_000);
  assert.ok(f.allarmi.length > 0);
  // Ore senza niente da spedire, poi un errore isolato: non è lo stesso guasto.
  f.avanti(4 * 3_600_000);
  f.allarmi.length = 0;
  f.aggiungi(conTelefoni(conferma('c2')));
  f.aggiungi(conTelefoni(conferma('c3')));
  await f.postino.giro();
  assert.deepEqual(f.allarmi, []);
});

test('Expo in pausa per gli avvisi: una conferma nel lotto dopo prova lo stesso', async () => {
  const f = codaConExpo(
    Array.from({ length: 150 }, (_, i) => conTelefoni(avviso({ id: `a${i}` }))),
  );
  await f.postino.giro();
  f.stato.guasto = false;
  f.avanti(60_000);
  // Arriva mentre il giro sta già lavorando il primo lotto, di soli avvisi.
  let arrivata = false;
  f.primaDellaPresa(() => {
    if (!arrivata && f.lotti() === 1) {
      arrivata = true;
      f.aggiungi(conTelefoni(conferma('c1')));
    }
  });
  await f.postino.giro();
  assert.ok(f.inviate.includes('c1'));
});

test('email lente ed Expo sano: le notifiche del gruppo dopo partono nello stesso giro', async () => {
  const conEmail = Array.from({ length: 6 }, (_, i) => ({
    ...conferma(`e${i}`),
    email: 'anna@example.com',
  }));
  const f = codaConExpo(
    [...conEmail, ...Array.from({ length: 60 }, (_, i) => conTelefoni(conferma(`c${i}`), 2))],
    async () => (f.avanti(4_000), { tipo: 'inviata' }),
  );
  f.stato.guasto = false;
  await f.postino.giro();
  assert.equal(f.inviate.filter((id) => id.startsWith('c')).length, 60);
});
