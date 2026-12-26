import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  Coda,
  Notifica,
  RicevutaDaSalvare,
  RigaSconosciuta,
  PrenotazioneEmail,
  StatoNotifica,
} from '../src/coda.ts';
import { decidi, messaggiPush } from '../src/esiti.ts';
import { inizioDelGiorno } from '../src/testi.ts';
import type { EsitoInvio, MessaggioPush, ServizioPush } from '../src/expo.ts';
import type { Campi } from '../src/log.ts';
import { aGruppi, creaPostino } from '../src/postino.ts';
import { senzaGiriMassimoMs } from '../src/ciclo.ts';

const ADESSO = new Date('2026-12-11T09:00:00Z');
let progressivo = 0;
const tok = (i: number) => `ExponentPushToken[telefono${String(i).padStart(4, '0')}]`;

function notifica(extra: Partial<Notifica> = {}): Notifica {
  progressivo += 1;
  return {
    id: String(progressivo),
    presa: `presa-${progressivo}`,
    tipo: 'confermata',
    appuntamentoId: `app-${progressivo}`,
    inizio: new Date('2026-12-12T16:30:00Z'),
    fine: new Date('2026-12-12T17:00:00Z'),
    servizio: 'Taglio',
    barbiere: 'Luigi',
    fusoOrario: 'Europe/Rome',
    tentativi: 0,
    dispositivi: [{ dispositivoId: `d-${progressivo}`, token: tok(progressivo) }],
    email: null,
    salone: { indirizzo: 'Via Roma 1', citta: 'Bari', telefono: '+390801234567' },
    ...extra,
  };
}

/** Coda finta: restituisce i lotti indicati e registra ogni chiamata in ordine. */
function codaFinta(
  lotti: (Notifica | RigaSconosciuta)[][],
  opzioni: {
    inviataRisponde?: boolean;
    /** Risposte di prenota_email in ordine; finite, sempre 'invia'. */
    tetto?: (PrenotazioneEmail | Error)[];
  } = {},
) {
  const chiamate: string[] = [];
  const inviate: { id: string; ricevute: RicevutaDaSalvare[] }[] = [];
  const fallite: { id: string; errore: string; riprova: boolean }[] = [];
  const parziali: { id: string; pushRiuscita: boolean; errore: string }[] = [];
  const rimandate: {
    id: string;
    pushRiuscita: boolean;
    telefoni: number;
    dopo: Date | null;
  }[] = [];
  const chiuse: { ticket: string; togli: boolean }[] = [];
  const coda: Coda = {
    async prendiLotto() {
      chiamate.push('prendi');
      return lotti.shift() ?? [];
    },
    async segnaInviata(id, _presa, ricevute) {
      chiamate.push(`inviata ${id}`);
      inviate.push({ id, ricevute });
      return opzioni.inviataRisponde ?? true;
    },
    async segnaFallita(id, _presa, errore, riprova): Promise<StatoNotifica> {
      chiamate.push(`fallita ${id}`);
      fallite.push({ id, errore, riprova });
      return riprova ? 'in_attesa' : 'fallita';
    },
    async segnaParziale(id, _presa, _ricevute, pushRiuscita, errore): Promise<StatoNotifica> {
      chiamate.push(`parziale ${id}`);
      parziali.push({ id, pushRiuscita, errore });
      return 'in_attesa';
    },
    async rimanda(id, _presa, ricevute, pushRiuscita, dopo = null): Promise<StatoNotifica> {
      chiamate.push(`rimandata ${id}`);
      rimandate.push({ id, pushRiuscita, telefoni: ricevute.length, dopo });
      return 'in_attesa';
    },
    async prenotaEmail(id) {
      chiamate.push(`prenota ${id}`);
      const r = opzioni.tetto?.shift() ?? { esito: 'invia' };
      if (r instanceof Error) throw r;
      return r;
    },
    async ricevuteDaControllare() {
      return ['t1', 't2', 't3', 't4'];
    },
    async chiudiRicevuta(ticket, togli) {
      chiuse.push({ ticket, togli });
    },
    async togliToken(token) {
      chiamate.push(`togli ${token}`);
      return true;
    },
  };
  return { coda, chiamate, inviate, fallite, parziali, rimandate, chiuse };
}

function pushFinto(risposta: (m: MessaggioPush[]) => EsitoInvio) {
  const richieste: MessaggioPush[][] = [];
  const push: ServizioPush = {
    async invia(m) {
      richieste.push(m);
      return risposta(m);
    },
    async ricevute() {
      return {
        tipo: 'ok',
        ricevute: new Map([
          ['t1', { stato: 'ok' }],
          ['t2', { stato: 'errore', codice: 'DeviceNotRegistered' }],
          ['t3', { stato: 'errore', codice: 'MessageTooBig' }],
        ]),
      };
    },
  };
  return { push, richieste };
}

const tuttiOk = (m: MessaggioPush[]): EsitoInvio => ({
  tipo: 'ok',
  ticket: m.map((_, i) => ({ stato: 'ok', id: `ticket-${i}` })),
});

function logRegistrato() {
  const righe: { livello: string; evento: string; campi: Campi }[] = [];
  return {
    righe,
    log: (livello: string, evento: string, campi: Campi = {}) =>
      void righe.push({ livello, evento, campi }),
  };
}

test('messaggi push: un messaggio per telefono, solo tipo e appuntamento nei dati, canale giusto', () => {
  const n = notifica({
    tipo: 'promemoria_giorno_prima',
    dispositivi: [
      { dispositivoId: 'a', token: tok(1) },
      { dispositivoId: 'b', token: tok(2) },
    ],
  });
  const m = messaggiPush(n, ADESSO);
  assert.equal(m.length, 2);
  assert.deepEqual(
    m.map((x) => x.to),
    [tok(1), tok(2)],
  );
  assert.deepEqual(m[0]?.data, {
    tipo: 'promemoria_giorno_prima',
    appuntamento_id: n.appuntamentoId,
  });
  assert.equal(m[0]?.channelId, 'promemoria');
  // Il promemoria del giorno prima non vale più dalla mezzanotte locale del giorno
  // dell'appuntamento: "domani" sarebbe falso.
  assert.equal(
    m[0]?.ttl,
    (inizioDelGiorno(n.inizio, 'Europe/Rome').getTime() - ADESSO.getTime()) / 1000,
  );
  assert.equal(m[0]?.tag, n.appuntamentoId);
  assert.equal(m[0]?.priority, 'default');
  assert.equal(messaggiPush(notifica(), ADESSO)[0]?.channelId, 'appuntamenti');
  // Gli avvisi ai barbieri escono sul canale del salone, che l'app crea solo per lo staff.
  for (const tipo of ['staff_nuova', 'staff_spostata', 'staff_disdetta'] as const) {
    assert.equal(messaggiPush(notifica({ tipo }), ADESSO)[0]?.channelId, 'salone');
  }
  // Appuntamento già iniziato (messaggio in ritardo): ttl minimo, mai negativo.
  assert.equal(
    messaggiPush(notifica({ inizio: new Date('2026-12-11T08:00:00Z') }), ADESSO)[0]?.ttl,
    60,
  );
});

test('decidi: ogni combinazione di esiti', () => {
  const due = notifica({
    dispositivi: [
      { dispositivoId: 'a', token: tok(1) },
      { dispositivoId: 'b', token: tok(2) },
    ],
  });
  const nessuna = { tipo: 'non_richiesta' } as const;
  const ok = { stato: 'ok', id: 'T' } as const;
  const nonReg = { stato: 'errore', codice: 'DeviceNotRegistered', messaggio: '' } as const;
  const tropp = { stato: 'errore', codice: 'MessageRateExceeded', messaggio: '' } as const;
  const altro = { stato: 'errore', codice: 'MessageTooBig', messaggio: '' } as const;

  assert.deepEqual(decidi(due, { tipo: 'ticket', ticket: [ok, nonReg] }, nessuna), {
    azione: 'inviata',
    ricevute: [{ dispositivo_id: 'a', ticket: 'T' }],
    tokenDaTogliere: [tok(2)],
    configurazionePush: false,
  });
  // Tutti i telefoni non registrati: si tolgono e si riprova (al giro dopo email o scarto).
  const tutti = decidi(due, { tipo: 'ticket', ticket: [nonReg, nonReg] }, nessuna);
  assert.equal(tutti.azione === 'fallita' && tutti.riprova, true);
  assert.deepEqual(tutti.tokenDaTogliere, [tok(1), tok(2)]);
  assert.equal(decidi(due, { tipo: 'ticket', ticket: [tropp, altro] }, nessuna).azione, 'fallita');
  assert.equal(
    (decidi(due, { tipo: 'ticket', ticket: [tropp, altro] }, nessuna) as { riprova: boolean })
      .riprova,
    true,
  );
  assert.equal(
    (decidi(due, { tipo: 'ticket', ticket: [altro, altro] }, nessuna) as { riprova: boolean })
      .riprova,
    false,
  );
  assert.deepEqual(decidi(due, { tipo: 'temporaneo', errore: 'HTTP 503' }, nessuna), {
    azione: 'fallita',
    errore: 'push: HTTP 503',
    riprova: true,
    tokenDaTogliere: [],
    configurazionePush: false,
  });
  assert.equal(
    (decidi(due, { tipo: 'definitivo', errore: 'HTTP 400' }, nessuna) as { riprova: boolean })
      .riprova,
    false,
  );
  // Avviso su telefono ed email (revisione finale): un canale riuscito e l'altro temporaneo è
  // parziale, si riprova solo l'altro; con l'altro definitivo è inviato.
  const avviso = notifica({ email: 'a@b.it' });
  assert.deepEqual(
    decidi(avviso, { tipo: 'ticket', ticket: [ok] }, { tipo: 'temporaneo', errore: '421 riprova' }),
    {
      azione: 'parziale',
      ricevute: [{ dispositivo_id: avviso.dispositivi[0]!.dispositivoId, ticket: 'T' }],
      pushRiuscita: true,
      errore: 'email: 421 riprova',
      tokenDaTogliere: [],
      configurazionePush: false,
    },
  );
  const soloMail = decidi(avviso, { tipo: 'temporaneo', errore: 'HTTP 503' }, { tipo: 'inviata' });
  assert.equal(soloMail.azione === 'parziale' && !soloMail.pushRiuscita, true);
  assert.equal(
    decidi(avviso, { tipo: 'ticket', ticket: [ok] }, { tipo: 'definitivo', errore: '550' }).azione,
    'inviata',
  );
  assert.equal(
    decidi(avviso, { tipo: 'definitivo', errore: 'HTTP 400' }, { tipo: 'inviata' }).azione,
    'inviata',
  );
  // Credenziali push sbagliate: si riprova, e va segnalato come errore di configurazione.
  const credenziali = decidi(
    avviso,
    { tipo: 'ticket', ticket: [{ stato: 'errore', codice: 'InvalidCredentials', messaggio: '' }] },
    nessuna,
  );
  assert.equal(credenziali.azione === 'fallita' && credenziali.riprova, true);
  assert.equal(credenziali.configurazionePush, true);
  assert.equal(
    decidi(due, { tipo: 'temporaneo', errore: 'HTTP 401: token' }, nessuna).configurazionePush,
    true,
  );
  // Esiti incoerenti (email riuscita senza email richiesta): basta un canale riuscito.
  assert.equal(
    decidi(due, { tipo: 'temporaneo', errore: 'x' }, { tipo: 'inviata' }).azione,
    'inviata',
  );
  const soloEmail = notifica({ dispositivi: [], email: 'a@b.it' });
  assert.equal(
    decidi(soloEmail, { tipo: 'ticket', ticket: [] }, { tipo: 'inviata' }).azione,
    'inviata',
  );
  assert.equal(
    (
      decidi(soloEmail, { tipo: 'ticket', ticket: [] }, { tipo: 'temporaneo', errore: 'smtp' }) as {
        riprova: boolean;
      }
    ).riprova,
    true,
  );
  // Riga senza telefoni né email (telefono tolto tra scarto e risultato): chiusa senza riprovare.
  assert.deepEqual(decidi(notifica({ dispositivi: [] }), { tipo: 'ticket', ticket: [] }, nessuna), {
    azione: 'fallita',
    errore: 'nessun destinatario',
    riprova: false,
    tokenDaTogliere: [],
    configurazionePush: false,
  });
});

test('aGruppi: al massimo 100 telefoni per richiesta, un messaggio mai spezzato', () => {
  const lotto = Array.from({ length: 30 }, () =>
    notifica({
      dispositivi: Array.from({ length: 7 }, (_, i) => ({ dispositivoId: `x${i}`, token: tok(i) })),
    }),
  );
  const gruppi = aGruppi(lotto);
  assert.deepEqual(gruppi.flat(), lotto);
  for (const g of gruppi) assert.ok(g.reduce((s, n) => s + n.dispositivi.length, 0) <= 100);
  assert.equal(gruppi.length, 3); // 14 + 14 + 2 messaggi
  assert.deepEqual(aGruppi([]), []);
});

test('giro: spedisce, segna inviate con i ticket giusti, una richiesta sola', async () => {
  const a = notifica();
  const b = notifica({
    dispositivi: [
      { dispositivoId: 'b1', token: tok(91) },
      { dispositivoId: 'b2', token: tok(92) },
    ],
  });
  const c = codaFinta([[a, b]]);
  const p = pushFinto(tuttiOk);
  const postino = creaPostino({
    attesaRitentativi: async () => {},
    coda: c.coda,
    push: p.push,
    log: () => {},
    adesso: () => ADESSO,
  });
  assert.deepEqual(await postino.giro(), { presi: 2, ancora: false });
  assert.equal(p.richieste.length, 1);
  assert.deepEqual(c.inviate, [
    {
      id: a.id,
      ricevute: [{ dispositivo_id: a.dispositivi[0]?.dispositivoId, ticket: 'ticket-0' }],
    },
    {
      id: b.id,
      ricevute: [
        { dispositivo_id: 'b1', ticket: 'ticket-1' },
        { dispositivo_id: 'b2', ticket: 'ticket-2' },
      ],
    },
  ]);
});

test('giro: con 429 ogni messaggio torna in coda per riprovare', async () => {
  const c = codaFinta([[notifica(), notifica()]]);
  const p = pushFinto(() => ({ tipo: 'temporaneo', errore: 'HTTP 429' }));
  await creaPostino({
    attesaRitentativi: async () => {},
    coda: c.coda,
    push: p.push,
    log: () => {},
  }).giro();
  assert.equal(c.fallite.length, 2);
  assert.ok(c.fallite.every((f) => f.riprova && f.errore === 'push: HTTP 429'));
});

test('giro: il token non registrato si toglie prima di chiudere la riga', async () => {
  const n = notifica();
  const c = codaFinta([[n]]);
  const p = pushFinto(() => ({
    tipo: 'ok',
    ticket: [{ stato: 'errore', codice: 'DeviceNotRegistered', messaggio: 'x' }],
  }));
  await creaPostino({
    attesaRitentativi: async () => {},
    coda: c.coda,
    push: p.push,
    log: () => {},
  }).giro();
  assert.deepEqual(c.chiamate, ['prendi', `togli ${tok(Number(n.id))}`, `fallita ${n.id}`]);
});

test('giro: lotto pieno, ne prende un altro; si ferma al primo lotto non pieno', async () => {
  const pieno = Array.from({ length: 100 }, () => notifica());
  const c = codaFinta([pieno, [notifica()]]);
  const p = pushFinto(tuttiOk);
  assert.deepEqual(
    await creaPostino({
      attesaRitentativi: async () => {},
      coda: c.coda,
      push: p.push,
      log: () => {},
    }).giro(),
    { presi: 101, ancora: false },
  );
  assert.equal(c.chiamate.filter((x) => x === 'prendi').length, 2);
  assert.equal(p.richieste.length, 2);
});

test('giro: messaggio solo per email senza email attiva, o senza destinatari: chiuso, non riprovato', async () => {
  const email = notifica({ dispositivi: [], email: 'cliente@example.com' });
  const vuota = notifica({ dispositivi: [] });
  const c = codaFinta([[email, vuota]]);
  const p = pushFinto(tuttiOk);
  const l = logRegistrato();
  await creaPostino({
    attesaRitentativi: async () => {},
    coda: c.coda,
    push: p.push,
    log: l.log,
  }).giro();
  assert.equal(p.richieste.length, 0);
  assert.deepEqual(
    c.fallite.map((f) => [f.riprova, f.errore]),
    // Le righe senza email da spedire si chiudono per prime.
    [
      [false, 'nessun destinatario'],
      [false, 'email: email non configurata'],
    ],
  );
  assert.doesNotMatch(JSON.stringify(l.righe), /cliente@example\.com/);
});

test('giro: presa non più valida (promemoria tolto nel frattempo) solo registrata', async () => {
  const c = codaFinta([[notifica()]], { inviataRisponde: false });
  const l = logRegistrato();
  await creaPostino({
    attesaRitentativi: async () => {},
    coda: c.coda,
    push: pushFinto(tuttiOk).push,
    log: l.log,
  }).giro();
  assert.equal(l.righe.at(-1)?.evento, 'presa_non_valida');
});

test('giro: un errore del servizio push lanciato, o del database su una riga, non ferma le altre', async () => {
  const [n1, n2] = [notifica(), notifica()];
  const c = codaFinta([[n1, n2]]);
  const tentativi: string[] = [];
  c.coda.segnaFallita = async (id) => {
    tentativi.push(id);
    if (id === n1.id) throw new Error('collegamento perso');
    c.fallite.push({ id, errore: '', riprova: true });
    return 'in_attesa';
  };
  const push: ServizioPush = {
    invia: async () => {
      throw new Error('imprevisto');
    },
    ricevute: async () => ({ tipo: 'ok', ricevute: new Map() }),
  };
  const l = logRegistrato();
  const attese: number[] = [];
  await creaPostino({
    attesaRitentativi: async (ms) => void attese.push(ms),
    coda: c.coda,
    push,
    log: l.log,
  }).giro();
  assert.equal(c.fallite.length, 1);
  // Il database che non risponde si riprova due volte (dopo 1 e 3 secondi) prima di arrendersi.
  assert.deepEqual(tentativi, [n1.id, n1.id, n1.id, n2.id]);
  assert.deepEqual(attese, [1000, 3000]);
  assert.ok(l.righe.some((r) => r.evento === 'chiusura_non_riuscita'));
});

test('giro: un singhiozzo del database su una riga si riprova e la chiude', async () => {
  const c = codaFinta([[notifica()]]);
  const segna = c.coda.segnaInviata;
  let prima = true;
  c.coda.segnaInviata = async (...a) => {
    if (prima) {
      prima = false;
      throw new Error('collegamento perso');
    }
    return segna(...a);
  };
  await creaPostino({
    attesaRitentativi: async () => {},
    coda: c.coda,
    push: pushFinto(tuttiOk).push,
    log: () => {},
  }).giro();
  assert.equal(c.inviate.length, 1);
});

test('giro: le righe solo push si chiudono prima delle email; email lente rimandate dopo il tempo massimo', async () => {
  const conEmail = [1, 2].map(() => notifica({ email: 'a@b.it' }));
  const soloPush = [1, 2].map(() => notifica());
  const c = codaFinta([[...conEmail, ...soloPush]]);
  let spedite = 0;
  await creaPostino({
    attesaRitentativi: async () => {},
    budgetEmailMs: 0,
    coda: c.coda,
    push: pushFinto(tuttiOk).push,
    log: () => {},
    email: async () => {
      spedite += 1;
      return { tipo: 'inviata' };
    },
  }).giro();
  // Le due righe solo push sono chiuse per prime, prima di qualsiasi email.
  assert.deepEqual(c.chiamate.slice(1, 3), [
    `inviata ${soloPush[0]!.id}`,
    `inviata ${soloPush[1]!.id}`,
  ]);
  // Tempo massimo già passato: si prova solo la prima email (la coda avanza comunque), l'altra
  // torna in coda senza consumare un tentativo, con la push segnata come fatta.
  assert.equal(spedite, 1);
  assert.deepEqual(
    c.inviate.map((i) => i.id),
    [soloPush[0]!.id, soloPush[1]!.id, conEmail[0]!.id],
  );
  assert.deepEqual(c.rimandate, [
    { id: conEmail[1]!.id, pushRiuscita: true, telefoni: 1, dopo: null },
  ]);
  assert.equal(c.parziali.length + c.fallite.length, 0);
});

test("giro: dopo il primo errore temporaneo dell'SMTP le altre email del giro si rimandano", async () => {
  const conEmail = [1, 2, 3].map(() => notifica({ dispositivi: [], email: 'a@b.it' }));
  const c = codaFinta([conEmail]);
  let tentate = 0;
  await creaPostino({
    attesaRitentativi: async () => {},
    coda: c.coda,
    push: pushFinto(tuttiOk).push,
    log: () => {},
    email: async () => {
      tentate += 1;
      return { tipo: 'temporaneo', errore: 'timeout' };
    },
  }).giro();
  assert.equal(tentate, 1);
  // Quella provata consuma un tentativo; le altre due tornano in coda senza consumarlo.
  assert.deepEqual(
    c.fallite.map((f) => [f.id, f.riprova]),
    [[conEmail[0]!.id, true]],
  );
  assert.deepEqual(
    c.rimandate.map((r) => [r.id, r.pushRiuscita]),
    [
      [conEmail[1]!.id, false],
      [conEmail[2]!.id, false],
    ],
  );
});

test('tetto del giorno raggiunto a metà del lotto: push subito, email domani alle 8, un avviso', async () => {
  const domani = new Date('2026-12-12T07:00:00Z');
  const conEmail = [1, 2, 3].map(() => notifica({ email: 'a@b.it' }));
  const soloEmail = notifica({ dispositivi: [], email: 'c@d.it' });
  const c = codaFinta([[...conEmail, soloEmail]], {
    tetto: [
      { esito: 'invia' },
      { esito: 'domani', riprovaIl: domani },
      { esito: 'domani', riprovaIl: domani },
      { esito: 'domani', riprovaIl: domani },
    ],
  });
  const p = pushFinto(tuttiOk);
  const l = logRegistrato();
  let spedite = 0;
  await creaPostino({
    attesaRitentativi: async () => {},
    coda: c.coda,
    push: p.push,
    log: l.log,
    email: async () => {
      spedite += 1;
      return { tipo: 'inviata' };
    },
  }).giro();
  // Le push partono tutte, subito, in una richiesta.
  assert.equal(p.richieste.length, 1);
  assert.equal(p.richieste[0]?.length, 3);
  // Una sola email spedita; la prenotazione viene sempre prima della spedizione.
  assert.equal(spedite, 1);
  assert.ok(
    c.chiamate.indexOf(`prenota ${conEmail[0]!.id}`) <
      c.chiamate.indexOf(`inviata ${conEmail[0]!.id}`),
  );
  assert.deepEqual(
    c.inviate.map((i) => i.id),
    [conEmail[0]!.id],
  );
  // Le altre tornano in coda per domani alle 8, senza tentativo; con la push fatta se c'era.
  assert.deepEqual(
    c.rimandate.map((r) => [r.id, r.pushRiuscita, r.dopo?.toISOString()]),
    [
      [conEmail[1]!.id, true, domani.toISOString()],
      [conEmail[2]!.id, true, domani.toISOString()],
      [soloEmail.id, false, domani.toISOString()],
    ],
  );
  assert.equal(c.fallite.length + c.parziali.length, 0);
  const avvisi = l.righe.filter((r) => r.evento === 'tetto_email');
  assert.deepEqual(avvisi, [{ livello: 'avviso', evento: 'tetto_email', campi: { rimandate: 3 } }]);
});

test('tetto: database che non risponde, presa scaduta, rinuncia', async () => {
  const [a, b, d, e] = [1, 2, 3, 4].map(() => notifica({ email: 'a@b.it' })) as [
    Notifica,
    Notifica,
    Notifica,
    Notifica,
  ];
  const soloEmail = notifica({ dispositivi: [], email: 'c@d.it' });
  const c = codaFinta([[a, b, d, e, soloEmail]], {
    tetto: [
      new Error('connessione persa'),
      { esito: 'presa_non_valida' },
      { esito: 'rinuncia' },
      { esito: 'invia' },
      { esito: 'rinuncia' },
    ],
  });
  let spedite = 0;
  await creaPostino({
    attesaRitentativi: async () => {},
    coda: c.coda,
    push: pushFinto(tuttiOk).push,
    log: () => {},
    email: async () => {
      spedite += 1;
      return { tipo: 'inviata' };
    },
  }).giro();
  // Solo quella con la prenotazione parte; il database giù non ferma le altre.
  assert.equal(spedite, 1);
  // Database giù e presa scaduta: l'email aspetta un minuto, senza tentativo e senza ora.
  assert.deepEqual(
    c.rimandate.map((r) => [r.id, r.pushRiuscita, r.dopo]),
    [
      [a.id, true, null],
      [b.id, true, null],
    ],
  );
  // Rinuncia: la push è arrivata, la riga si chiude inviata; solo email: fallita, senza riprovare.
  assert.deepEqual(
    c.inviate.map((i) => i.id),
    [d.id, e.id],
  );
  assert.deepEqual(
    c.fallite.map((f) => [f.id, f.riprova, f.errore]),
    [[soloEmail.id, false, 'email: email non spedita: tetto del giorno pieno']],
  );
});

test('tetto: le righe solo push non chiedono il tetto; con SMTP giù non si prenota niente', async () => {
  const soloPush = notifica();
  const conEmail = [1, 2].map(() => notifica({ dispositivi: [], email: 'a@b.it' }));
  const c = codaFinta([[soloPush, ...conEmail]]);
  await creaPostino({
    attesaRitentativi: async () => {},
    coda: c.coda,
    push: pushFinto(tuttiOk).push,
    log: () => {},
    email: async () => ({ tipo: 'temporaneo', errore: 'timeout' }),
  }).giro();
  // Una prenotazione per la prima email (provata e fallita); la seconda non si prova né si conta.
  assert.deepEqual(
    c.chiamate.filter((x) => x.startsWith('prenota')),
    [`prenota ${conEmail[0]!.id}`],
  );
  assert.deepEqual(
    c.rimandate.map((r) => [r.id, r.dopo]),
    [[conEmail[1]!.id, null]],
  );
});

test('decidi: email rimandata conta il tentativo solo se anche la push ha avuto un errore', () => {
  const rimandata = { tipo: 'rimandata', errore: 'email rimandata: giro lungo' } as const;
  const conTelefono = notifica({ email: 'a@b.it' });
  assert.equal(
    decidi(conTelefono, { tipo: 'temporaneo', errore: 'HTTP 503' }, rimandata).azione,
    'fallita',
  );
  const d = decidi(conTelefono, { tipo: 'ticket', ticket: [{ stato: 'ok', id: 'x' }] }, rimandata);
  assert.equal(d.azione, 'rimandata');
});

test('decidi: notifica rimandata non conta il tentativo, tranne se l’altro canale è andato o fallito', () => {
  const push = { tipo: 'rimandata', errore: 'rimandata: HTTP 503' } as const;
  const n = notifica({ email: 'a@b.it' });
  const domani = new Date('2027-01-13T07:00:00Z');
  const sola = decidi(notifica({ email: null }), push, { tipo: 'non_richiesta' });
  assert.deepEqual([sola.azione, 'dopo' in sola && sola.dopo], ['rimandata', null]);
  const tutte = decidi(n, push, { tipo: 'rimandata', errore: 'tetto', dopo: domani });
  assert.deepEqual(
    [tutte.azione, 'dopo' in tutte && tutte.dopo],
    ['rimandata', null],
    'la notifica non aspetta domani per il tetto delle email',
  );
  assert.equal(decidi(n, push, { tipo: 'inviata' }).azione, 'parziale');
  const rinuncia = { tipo: 'definitivo', errore: 'tetto pieno', nonProvata: true } as const;
  assert.equal(decidi(n, push, rinuncia).azione, 'rimandata', 'nessun canale provato');
  const persa = decidi(n, push, { tipo: 'definitivo', errore: 'indirizzo rifiutato' });
  assert.deepEqual([persa.azione, 'riprova' in persa && persa.riprova], ['fallita', true]);
});

test("guardiano: almeno 5 minuti, e tre intervalli e un minuto se l'intervallo è lungo", () => {
  assert.equal(senzaGiriMassimoMs(30_000), 300_000);
  assert.equal(senzaGiriMassimoMs(600_000), 1_860_000);
});

test('giro: un testo che non si compone (fuso sconosciuto) chiude solo quella riga', async () => {
  const strana = notifica({ fusoOrario: 'posix/Europe/Rome' });
  const buona = notifica();
  const c = codaFinta([[strana, buona]]);
  const l = logRegistrato();
  await creaPostino({
    attesaRitentativi: async () => {},
    coda: c.coda,
    push: pushFinto(tuttiOk).push,
    log: l.log,
  }).giro();
  assert.deepEqual(
    c.fallite.map((f) => [f.id, f.riprova]),
    [[strana.id, false]],
  );
  assert.deepEqual(
    c.inviate.map((i) => i.id),
    [buona.id],
  );
  assert.ok(l.righe.some((r) => r.evento === 'testo_non_componibile'));
});

test('log: mai token, email o testi dei messaggi', async () => {
  const n = notifica({ email: 'mario.rossi@example.com', servizio: 'Colore segreto' });
  const c = codaFinta([[n]]);
  const l = logRegistrato();
  const p = pushFinto(() => ({
    tipo: 'definitivo',
    errore: `HTTP 400: ${tok(Number(n.id))} mario.rossi@example.com`,
  }));
  await creaPostino({
    attesaRitentativi: async () => {},
    coda: c.coda,
    push: p.push,
    log: l.log,
  }).giro();
  const testo = JSON.stringify(l.righe);
  assert.doesNotMatch(testo, /ExponentPushToken\[t/);
  assert.doesNotMatch(testo, /mario\.rossi/);
  assert.doesNotMatch(testo, /Colore segreto/);
});

test('ricevute: chiude le pronte, toglie il telefono solo con DeviceNotRegistered, lascia le altre', async () => {
  const c = codaFinta([]);
  const chiuse = await creaPostino({
    coda: c.coda,
    push: pushFinto(tuttiOk).push,
    log: () => {},
  }).controllaRicevute();
  assert.equal(chiuse, 3);
  assert.deepEqual(c.chiuse, [
    { ticket: 't1', togli: false },
    { ticket: 't2', togli: true },
    { ticket: 't3', togli: false },
  ]);
});

test('giro: un tipo sconosciuto si chiude senza riprova e non blocca il lotto', async () => {
  const buona = notifica();
  const c = codaFinta([[{ id: '999', presa: 'p', tipoSconosciuto: 'chiusura_salone' }, buona]]);
  await creaPostino({
    attesaRitentativi: async () => {},
    coda: c.coda,
    push: pushFinto(tuttiOk).push,
    log: () => {},
  }).giro();
  assert.deepEqual(c.fallite, [
    { id: '999', errore: 'tipo sconosciuto: chiusura_salone', riprova: false },
  ]);
  assert.deepEqual(
    c.inviate.map((i) => i.id),
    [buona.id],
  );
});

test('giro: una richiesta rifiutata (400) si rimanda un messaggio per volta', async () => {
  const cattiva = notifica();
  const buona = notifica();
  const c = codaFinta([[cattiva, buona]]);
  const p = pushFinto((m) =>
    m.some((x) => x.to === cattiva.dispositivi[0]?.token)
      ? { tipo: 'definitivo', errore: 'HTTP 400' }
      : tuttiOk(m),
  );
  await creaPostino({
    attesaRitentativi: async () => {},
    coda: c.coda,
    push: p.push,
    log: () => {},
  }).giro();
  assert.equal(p.richieste.length, 3);
  assert.deepEqual(
    c.inviate.map((i) => i.id),
    [buona.id],
  );
  assert.deepEqual(
    c.fallite.map((f) => [f.id, f.riprova]),
    [[cattiva.id, false]],
  );
});

test('giro: con la chiusura in corso non prende altri lotti', async () => {
  const pieno = Array.from({ length: 100 }, () => notifica());
  const c = codaFinta([pieno, [notifica()]]);
  let fermo = false;
  const p = pushFinto((m) => {
    fermo = true; // SIGTERM arrivato durante il primo invio
    return tuttiOk(m);
  });
  assert.deepEqual(
    await creaPostino({
      attesaRitentativi: async () => {},
      coda: c.coda,
      push: p.push,
      log: () => {},
    }).giro(() => fermo),
    { presi: 100, ancora: false },
  );
  assert.equal(c.chiamate.filter((x) => x === 'prendi').length, 1);
});
