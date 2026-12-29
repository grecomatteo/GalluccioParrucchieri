import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { after, afterEach, before, describe, test } from 'node:test';
import { cifra, creaApple, decifra, firmaSegreto, leggiApple, type Origine } from '../src/apple.ts';
import type { Livello } from '../src/log.ts';
import {
  creaRevocheApple,
  type CodaApple,
  type Consegna,
  type Revoca,
} from '../src/revoche-apple.ts';
import {
  ambienteApple,
  avviaAppleFinto,
  BUNDLE,
  CIFRATURA,
  configurazioneApple,
  P8,
  segretoValido,
} from './apple-finto.ts';

const CHIAVE = Buffer.from(CIFRATURA, 'hex');
let finto: Awaited<ReturnType<typeof avviaAppleFinto>>;
before(async () => void (finto = await avviaAppleFinto()));
after(() => finto.chiudi());
afterEach(() => finto.guasta(null));

const apple = (tempo?: number) =>
  creaApple(configurazioneApple(finto.url), () => new Date(), tempo);

describe('configurazione', () => {
  const env = ambienteApple('https://appleid.apple.com');
  const leggi = () => assert.fail('nessun file da leggere');

  test('spento senza il team; la chiave va bene in base64 e in chiaro', () => {
    assert.equal(leggiApple({}, leggi), null);
    assert.equal(leggiApple({ ...env, POSTINO_APPLE_TEAM_ID: ' ' }, leggi), null);
    assert.ok(leggiApple(env, leggi));
    assert.ok(leggiApple({ ...env, APPLE_CHIAVE_P8: P8 }, leggi));
  });

  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString();
  for (const [nome, valore] of [
    ['POSTINO_APPLE_TEAM_ID', 'corto'],
    ['POSTINO_APPLE_KEY_ID', ''],
    ['POSTINO_APPLE_BUNDLE_ID', 'con spazio'],
    ['POSTINO_APPLE_SERVICES_ID', ''],
    ['POSTINO_APPLE_URL', 'http://appleid.apple.com'],
    ['POSTINO_APPLE_URL', 'https://altro@appleid.apple.com'],
    ['APPLE_CHIAVE_P8', ''],
    ['APPLE_CHIAVE_P8', 'bm9uIHVuYSBjaGlhdmU='],
    ['APPLE_CHIAVE_P8', rsa],
    ['APPLE_CHIAVE_CIFRATURA', 'ab'],
  ] as const)
    test(`${nome} = ${JSON.stringify(valore.slice(0, 32))}: rifiutato senza ripetere il valore`, () => {
      assert.throws(
        () => leggiApple({ ...env, [nome]: valore }, leggi),
        (e: Error) => e.name === 'ErroreConfigurazione' && (!valore || !e.message.includes(valore)),
      );
    });
});

test('il segreto è firmato come vuole Apple, dura cinque minuti ed è per quel client', () => {
  const config = configurazioneApple(finto.url);
  const segreto = firmaSegreto(config, BUNDLE, new Date());
  assert.ok(segretoValido(segreto, BUNDLE));
  assert.ok(!segretoValido(segreto, 'altro'));
  assert.ok(!segretoValido(firmaSegreto(config, BUNDLE, new Date(Date.now() - 301_000)), BUNDLE));
});

test('la cifratura non si ripete, non si apre con un’altra chiave, un’altra strada o se toccata', () => {
  const a = cifra(CHIAVE, 'iphone', 'r.segreta');
  assert.notEqual(a, cifra(CHIAVE, 'iphone', 'r.segreta'));
  assert.match(a, /^v1(\.[A-Za-z0-9_-]+){3}$/);
  assert.equal(decifra(CHIAVE, 'iphone', a), 'r.segreta');
  assert.throws(() => decifra(CHIAVE, 'browser', a));
  assert.throws(() => decifra(Buffer.alloc(32), 'iphone', a));
  const [v, iv, sigillo, testo] = a.split('.');
  assert.throws(() => decifra(CHIAVE, 'iphone', [v, iv, sigillo, `AAAA${testo}`].join('.')));
  // Un sigillo accorciato si indovina più in fretta: Node deve rifiutarlo.
  assert.throws(() => decifra(CHIAVE, 'iphone', [v, iv, sigillo!.slice(0, 6), testo].join('.')));
  assert.throws(() => decifra(CHIAVE, 'iphone', 'r.in-chiaro'));
});

describe('chiamate ad Apple', () => {
  test('un codice vale una volta sola; la chiave si controlla e si revoca con il suo client', async () => {
    const codice = finto.codice('anna');
    const r = await apple().scambiaCodice(codice);
    assert.ok(r.tipo === 'ok' && r.soggetto === 'anna');
    assert.deepEqual(await apple().scambiaCodice(codice), {
      tipo: 'rifiutato',
      errore: 'invalid_grant',
    });
    assert.equal((await apple().revoca('browser', r.chiave)).tipo, 'rifiutato');
    assert.equal((await apple().revoca('iphone', r.chiave)).tipo, 'ok');
    const chiave = finto.chiaveBrowser('bea');
    assert.deepEqual(await apple().controllaChiave(chiave), {
      tipo: 'ok',
      chiave,
      soggetto: 'bea',
    });
  });

  const gettone = (dati: object) =>
    `x.${Buffer.from(JSON.stringify(dati)).toString('base64url')}.y`;
  for (const [nome, corpo, errore] of [
    ['senza id_token', { refresh_token: 'r' }, 'senza_id_token'],
    ['id_token rotto', { refresh_token: 'r', id_token: 'niente' }, 'id_token_non_valido'],
    [
      'per un’altra app',
      {
        refresh_token: 'r',
        id_token: gettone({ iss: 'https://appleid.apple.com', aud: 'altra', sub: 'a' }),
      },
      'id_token_non_valido',
    ],
    [
      'da un altro emittente',
      { refresh_token: 'r', id_token: gettone({ iss: 'https://x', aud: BUNDLE, sub: 'a' }) },
      'id_token_non_valido',
    ],
    [
      'senza chiave',
      { id_token: gettone({ iss: 'https://appleid.apple.com', aud: BUNDLE, sub: 'a' }) },
      'senza_refresh_token',
    ],
  ] as const)
    test(`risposta 200 ${nome}: non ci si fida`, async () => {
      finto.guasta(() => ({ stato: 200, corpo }));
      assert.deepEqual(await apple().scambiaCodice('c'), { tipo: 'strano', errore });
    });

  test('segreto rifiutato, server rotto, troppo lento, spento: si riprova, e l’errore non ripete niente', async () => {
    finto.guasta(() => ({ stato: 400, corpo: { error: 'invalid_client' } }));
    assert.deepEqual(await apple().revoca('iphone', 'r'), {
      tipo: 'temporaneo',
      errore: 'invalid_client',
      configurazione: true,
    });
    finto.guasta(({ campi }) => ({ stato: 503, corpo: { error: `Chiave ${campi.token}` } }));
    assert.deepEqual(await apple().revoca('iphone', 'r.segreta'), {
      tipo: 'temporaneo',
      errore: 'http_503',
      configurazione: false,
    });
    finto.guasta(() => new Promise((ok) => setTimeout(() => ok({ stato: 200 }), 300)));
    assert.equal((await apple(50).revoca('iphone', 'r')).tipo, 'temporaneo');
    const spento = creaApple(configurazioneApple('http://127.0.0.1:1'));
    assert.equal((await spento.scambiaCodice('c')).tipo, 'temporaneo');
  });
});

describe('i due passaggi', () => {
  const consegna = (origine: Origine, valore: string, soggetti = ['anna']): Consegna => ({
    utenteId: 'u',
    origine,
    presa: 'p',
    valore,
    soggetti,
  });
  const revoca = (chiave: string, tentativi = 1, origine: Origine = 'iphone'): Revoca => ({
    id: '1',
    presa: 'p',
    origine,
    chiaveCifrata: cifra(CHIAVE, origine, chiave),
    tentativi,
  });

  function prepara(consegne: Consegna[], revoche: Revoca[] = []) {
    const chiuse: { chiave: string | null; riprova: boolean }[] = [];
    const segnate: boolean[] = [];
    const eventi: { livello: Livello; evento: string; campi: unknown }[] = [];
    const coda: CodaApple = {
      prendiConsegne: async () => consegne.splice(0, 1),
      chiudiConsegna: async (c, cifrata, riprova = false) => {
        chiuse.push({ chiave: cifrata && decifra(CHIAVE, c.origine, cifrata), riprova });
        return 'x';
      },
      prendiRevoche: async () => revoche.splice(0, 1),
      segnaRevoca: async (_r, chiusa) => void segnate.push(chiusa),
    };
    const passi = creaRevocheApple({
      coda,
      apple: apple(200),
      chiaveCifratura: CHIAVE,
      log: (livello, evento, campi) => void eventi.push({ livello, evento, campi }),
    });
    return { ...passi, chiuse, segnate, eventi, consegne, revoche };
  }

  /** Una chiave nata con il bundle, che il Services ID non può usare. */
  async function codiceIphoneComeChiave() {
    const r = await apple().scambiaCodice(finto.codice('anna'));
    assert.ok(r.tipo === 'ok');
    return r.chiave;
  }

  test('codice e chiave validi si salvano; di un altro, scaduti o già usati si scartano', async () => {
    const usato = finto.codice('anna');
    await apple().scambiaCodice(usato);
    const browser = finto.chiaveBrowser('anna');
    const segreti = [
      finto.codice('anna'),
      usato,
      finto.codice('bea'),
      browser,
      finto.chiaveBrowser('bea'),
    ];
    const p = prepara([
      ...segreti.slice(0, 3).map((c) => consegna('iphone', c)),
      ...segreti.slice(3).map((c) => consegna('browser', c)),
    ]);
    await p.scambia();
    assert.match(p.chiuse[0]!.chiave!, /^r\./);
    assert.deepEqual(p.chiuse.slice(1), [
      { chiave: null, riprova: false },
      { chiave: null, riprova: false },
      { chiave: browser, riprova: false },
      { chiave: null, riprova: false },
    ]);
    const registro = JSON.stringify(p.eventi);
    for (const s of [...segreti, p.chiuse[0]!.chiave!, 'bea', 'anna'])
      assert.ok(!registro.includes(s), 'niente codici, chiavi o persone nel registro');
  });

  test('Apple giù: il codice si rimanda, la chiave del browser si cifra subito, gli altri aspettano', async () => {
    finto.guasta(() => ({ stato: 500 }));
    const p = prepara([consegna('iphone', 'c.1'), consegna('iphone', 'c.2')]);
    await p.scambia();
    assert.deepEqual(p.chiuse, [{ chiave: null, riprova: true }]);
    assert.equal(p.consegne.length, 1);
    const b = prepara([consegna('browser', 'r.1')]);
    await b.scambia();
    assert.deepEqual(b.chiuse, [{ chiave: 'r.1', riprova: false }]);
  });

  test('segreto di Apple sbagliato: errore nel registro, che fa partire l’allarme', async () => {
    finto.guasta(() => ({ stato: 400, corpo: { error: 'invalid_client' } }));
    const p = prepara([consegna('iphone', 'c.1')]);
    await p.scambia();
    assert.ok(p.eventi.some((e) => e.livello === 'errore' && e.evento === 'apple_configurazione'));
  });

  test('revoca: fatta, già inutile, da riprovare; allarme dal quinto tentativo', async () => {
    const chiave = finto.chiaveBrowser('anna');
    const p = prepara([], [revoca(chiave, 1, 'browser'), revoca(chiave, 1, 'iphone')]);
    await p.revoca();
    // La seconda ha il client sbagliato: può essere un id sbagliato sul server, quindi si riprova.
    assert.deepEqual(p.segnate, [true, false]);
    assert.ok(finto.revocate.includes(chiave));

    finto.guasta(() => ({ stato: 503 }));
    for (const [tentativi, livello] of [
      [4, 'avviso'],
      [5, 'errore'],
    ] as const) {
      const r = prepara([], [revoca('r', tentativi), revoca('altra')]);
      await r.revoca();
      assert.deepEqual(r.segnate, [false]);
      assert.equal(r.revoche.length, 1, 'con Apple giù le altre aspettano');
      assert.equal(r.eventi[0]!.livello, livello);
    }
  });

  test('un rifiuto si riprova per quasi un giorno, e chiudere senza un sì è un errore nel registro', async () => {
    for (const error of ['invalid_grant', 'invalid_request']) {
      finto.guasta(() => ({ stato: 400, corpo: { error } }));
      for (const [tentativi, chiusa, livello] of [
        [1, false, 'avviso'],
        [5, false, 'errore'],
        [11, false, 'errore'],
        [12, true, 'errore'],
      ] as const) {
        const p = prepara([], [revoca('r', tentativi), revoca('altra')]);
        await p.revoca();
        assert.deepEqual(p.segnate, [chiusa, false], 'un rifiuto non ferma le altre');
        assert.equal(p.eventi[0]!.livello, livello);
      }
    }
  });

  test('bundle sbagliato sul server: nessuna revoca persa, e corretto l’id riesce', async () => {
    const chiave = finto.chiaveBrowser('anna');
    const scambiata = prepara([], [revoca(chiave, 5, 'iphone')]);
    await scambiata.revoca();
    assert.deepEqual(scambiata.segnate, [false]);
    assert.ok(!finto.revocate.includes(chiave));
    const corretta = prepara([], [revoca(chiave, 6, 'browser')]);
    await corretta.revoca();
    assert.deepEqual(corretta.segnate, [true]);
    // Nello scambio il codice è perso, ma resta scritto che è stato un rifiuto.
    const p = prepara([consegna('browser', await codiceIphoneComeChiave())]);
    await p.scambia();
    assert.deepEqual(p.chiuse, [{ chiave: null, riprova: false }]);
    assert.match(JSON.stringify(p.eventi), /"esito":"rifiutata".*invalid_grant/);
  });

  test('Apple dice sì ma senza dire di chi: si scarta, con un errore riconoscibile', async () => {
    for (const [corpo, errore] of [
      [{ refresh_token: 'r' }, 'senza_id_token'],
      [{ refresh_token: 'r', id_token: 'a.b.c' }, 'id_token_non_valido'],
    ] as const) {
      finto.guasta(() => ({ stato: 200, corpo }));
      const p = prepara([consegna('iphone', 'c.1')]);
      await p.scambia();
      assert.deepEqual(p.chiuse, [{ chiave: null, riprova: false }]);
      assert.deepEqual(p.eventi.at(-1), {
        livello: 'errore',
        evento: 'apple_risposta_strana',
        campi: { origine: 'iphone', errore },
      });
    }
  });

  test('chiave di cifratura persa: errore e si riprova, senza fermare le altre', async () => {
    const buona = finto.chiaveBrowser('anna');
    const illeggibile = { ...revoca('r'), chiaveCifrata: cifra(Buffer.alloc(32), 'iphone', 'r') };
    const p = prepara([], [illeggibile, revoca(buona, 1, 'browser')]);
    await p.revoca();
    assert.deepEqual(p.segnate, [false, true]);
    assert.equal(p.eventi[0]!.evento, 'apple_chiave_illeggibile');
  });

  test('database che cade a metà o chiusura in corso: il giro va avanti', async () => {
    const p = prepara([consegna('iphone', 'c.1')]);
    await p.scambia(() => true);
    assert.equal(p.consegne.length, 1);
    const eventi: string[] = [];
    const rotto = async () => {
      throw new Error('database giù');
    };
    const passi = creaRevocheApple({
      coda: {
        prendiConsegne: rotto,
        chiudiConsegna: rotto,
        prendiRevoche: rotto,
        segnaRevoca: rotto,
      },
      apple: apple(),
      chiaveCifratura: CHIAVE,
      log: (_l, evento) => void eventi.push(evento),
    });
    await passi.scambia();
    await passi.revoca();
    assert.deepEqual(eventi, ['apple_non_riuscito', 'apple_non_riuscito']);
  });
});
