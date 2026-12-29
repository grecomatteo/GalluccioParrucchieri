// Messaggi senza appuntamento (migrazione 0065): dalla riga del database alla notifica e all'email.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  accodaPromemoriaConferma,
  creaCoda,
  type NotificaGiornata,
  type NotificaPremio,
} from '../src/coda.ts';
import { componiEmail } from '../src/email.ts';
import { CANALE_PROMEMORIA, CANALE_SALONE, decidi, messaggiPush } from '../src/esiti.ts';

const ADESSO = new Date('2027-01-12T18:30:00Z');
const riga = {
  id: '1',
  presa: 'p',
  fusoOrario: 'Europe/Rome',
  tentativi: 0,
  dispositivi: [
    { dispositivoId: 'd1', token: 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaa]' },
    { dispositivoId: 'd2', token: 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbb]' },
  ],
  email: null,
  salone: { indirizzo: 'Via Roma 1', citta: 'Bari', telefono: '+390801234567' },
};
const premio: NotificaPremio = { ...riga, tipo: 'premio_pronto', premioId: 'premio-1', timbri: 10 };
const giornata: NotificaGiornata = {
  ...riga,
  tipo: 'fine_giornata',
  email: 'titolare@example.com',
  giornata: '2027-01-12',
  daConfermare: 12,
};
const CONFIG = {
  nomeMittente: 'Galluccio Parrucchieri',
  sito: 'https://galluccio.example',
  mittente: 'noreply@galluccio.example',
};

test('carta piena: un messaggio per telefono, chiave dal premio, vale un giorno', () => {
  const m = messaggiPush(premio, ADESSO);
  assert.equal(m.length, 2);
  assert.deepEqual(m[0], {
    to: 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaa]',
    title: 'La carta è piena',
    body: 'Hai completato i 10 timbri. Mostrala in salone: finché non la usi, i nuovi tagli non danno timbri.',
    data: { tipo: 'premio_pronto' },
    sound: 'default',
    channelId: CANALE_PROMEMORIA,
    collapseId: 'premio-1',
    tag: 'premio-1',
    priority: 'default',
    ttl: 86_400,
  });
});

test("giornata da confermare: porta il giorno all'app, canale del salone, vale tre ore", () => {
  const [m] = messaggiPush(giornata, ADESSO);
  assert.deepEqual(m?.data, { tipo: 'fine_giornata', giornata: '2027-01-12' });
  assert.equal(m?.channelId, CANALE_SALONE);
  assert.equal(m?.collapseId, 'fine-giornata-2027-01-12');
  assert.equal(m?.tag, m?.collapseId);
  assert.equal(m?.ttl, 10_800);
});

test('email della giornata: data completa, nessun allegato, nessun contatto di clienti', () => {
  const e = componiEmail(giornata, CONFIG, ADESSO);
  assert.equal(e.a, 'titolare@example.com');
  assert.equal(e.oggetto, 'Da confermare: martedì 12 gennaio 2027');
  assert.match(
    e.testo,
    /^Ciao,\nci sono 12 appuntamenti di martedì 12 gennaio 2027 da confermare\./,
  );
  assert.match(e.testo, /perché gestisci il salone/);
  assert.equal(e.ics, null);
  assert.match(e.html, /src="cid:logo@galluccio-parrucchieri"/);
  assert.doesNotMatch(e.testo + e.html, /undefined|null|Invalid/);
});

test('la carta piena non va mai per email', () => {
  assert.throws(() => componiEmail({ ...premio, email: 'x@example.com' }, CONFIG, ADESSO));
});

test("push riuscita e tetto delle email pieno: la giornata si chiude, l'email non si riprova", () => {
  const ok = {
    tipo: 'ticket',
    ticket: [
      { stato: 'ok', id: 't1' },
      { stato: 'ok', id: 't2' },
    ],
  };
  const d = decidi(giornata, ok as Parameters<typeof decidi>[1], {
    tipo: 'definitivo',
    errore: 'email non spedita: tetto del giorno pieno',
  });
  assert.equal(d.azione, 'inviata');
});

function poolFinto(rows: Record<string, unknown>[]) {
  const domande: string[] = [];
  const pool = {
    async query(sql: string) {
      domande.push(sql);
      return { rows };
    },
  };
  return { pool: pool as unknown as Parameters<typeof creaCoda>[0], domande };
}

test('dal database: i tipi nuovi senza appuntamento, quelli sconosciuti a parte', async () => {
  const base = {
    presa: 'p',
    appuntamento_id: null,
    inizio: null,
    fine: null,
    servizio: null,
    barbiere: null,
    fuso_orario: 'Europe/Rome',
    tentativi: 0,
    dispositivi: [],
    email: null,
    salone_indirizzo: null,
    salone_citta: null,
    salone_telefono: null,
    cliente: null,
    serie: null,
    premio_id: null,
    premio_timbri: null,
    giornata_testo: null,
    da_confermare: null,
  };
  const { pool, domande } = poolFinto([
    { ...base, id: '7', tipo: 'premio_pronto', premio_id: 'premio-1', premio_timbri: 10 },
    { ...base, id: '8', tipo: 'fine_giornata', giornata_testo: '2027-01-12', da_confermare: 3 },
    { ...base, id: '9', tipo: 'tipo_di_domani' },
  ]);
  const [a, b, c] = await creaCoda(pool).prendiLotto(10);
  assert.ok(a && 'premioId' in a && a.premioId === 'premio-1' && a.timbri === 10);
  assert.ok(b && 'giornata' in b && b.giornata === '2027-01-12' && b.daConfermare === 3);
  assert.deepEqual(c, { id: '9', presa: 'p', tipoSconosciuto: 'tipo_di_domani' });
  // Il giorno arriva come testo: una data del driver dipenderebbe dal fuso del server.
  assert.match(domande[0]!, /giornata::text/);
});

test('accoda il promemoria e dice quanti ne ha creati', async () => {
  const { pool, domande } = poolFinto([{ quanti: 2 }]);
  assert.equal(await accodaPromemoriaConferma(pool), 2);
  assert.match(domande[0]!, /private\.accoda_promemoria_conferma\(\)/);
});
