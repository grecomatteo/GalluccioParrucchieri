// Allarmi della VPS (infra/scripts/controlli.sh, T3-14). Lo script gira davvero, con `docker`,
// `curl` e `df` finti nel PATH: si controlla cosa arriverebbe su Telegram e quando.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const infra = path.join(__dirname, '../../infra');
const script = path.join(infra, 'scripts/controlli.sh');
const TOKEN = '123456:ABC-def_ghi';

// Gli script di infra/ girano sulla VPS (Linux): su Windows si saltano, la CI li prova sempre.
const suPosix = process.platform === 'win32' ? describe.skip : describe;

suPosix('controlli.sh', () => {
  let dir;
  let env;

  const scriviEseguibile = (nome, testo) => {
    const file = path.join(dir, 'bin', nome);
    fs.writeFileSync(file, `#!/bin/sh\n${testo}\n`, { mode: 0o755 });
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'controlli-'));
    fs.mkdirSync(path.join(dir, 'bin'));
    fs.mkdirSync(path.join(dir, 'segreti'), { mode: 0o700 });
    env = path.join(dir, 'supabase.env');
    fs.writeFileSync(
      env,
      `SEGRETI_DIR=${path.join(dir, 'segreti')}\nPOSTINO_DB_PASSWORD=abc\nSMTP_PASS=s\nEXPO_ACCESS_TOKEN=t\n` +
        `TELEGRAM_BOT_TOKEN=${TOKEN}\nTELEGRAM_CHAT_ID=-100123\n`,
      { mode: 0o600 },
    );
    // compose.sh lancia: docker compose --project-directory X --env-file Y -f Z <comando> ...
    // Per psql risponde secondo la query (l'ultimo argomento) e scrive le chiamate in sql.
    scriviEseguibile(
      'docker',
      [
        'shift 7',
        'for a in "$@"; do ultimo="$a"; done',
        'case "$1" in',
        '  ps) printf "%s\\n" "$FINTO_PS" ;;',
        '  logs) printf "%s\\n" "$FINTO_LOGS" ;;',
        '  exec)',
        `    case "$ultimo" in *_avvisi*) printf '%s\\n' "$ultimo" >> "${path.join(dir, 'sql')}" ;; esac`,
        '    case "$ultimo" in',
        '      *chat_avvisi_salone*) [ -n "$FINTO_PSQL" ] || exit 2; printf "%s %s\\n" "$FINTO_ORA_SALONE" "$FINTO_CHAT_SALONE" ;;',
        '      *database_vivo*) [ -n "$FINTO_PSQL" ] || exit 2; echo database_vivo ;;',
        '      *imposta_bot_avvisi*) [ -n "$FINTO_PSQL" ] || exit 2 ;;',
        '      *picco_errori_app*) [ -n "$FINTO_PSQL" ] || exit 2; printf "%s\\n" "$FINTO_ERRORI" ;;',
        '      *stato_accesso_apple*) [ -n "$FINTO_PSQL" ] || exit 2; printf "%s\\n" "$FINTO_APPLE" ;;',
        '      *stato_codici_sbagliati*) [ -n "$FINTO_PSQL" ] || exit 2; printf "%s\\n" "$FINTO_CODICI" ;;',
        '      *togli_chat_avvisi*) echo 1 ;;',
        '      *collega_chat_avvisi*) [ -n "$FINTO_COLLEGA" ] || exit 2; printf "%s\\n" "$FINTO_COLLEGA" ;;',
        '      *) [ -n "$FINTO_PSQL" ] || exit 2; printf "%s\\n" "$FINTO_PSQL" ;;',
        '    esac ;;',
        'esac',
      ].join('\n'),
    );
    // curl: la configurazione (con il token) arriva dallo standard input, il resto dagli argomenti.
    // sendMessage scrive "chat|testo" in messaggi e risponde con il codice HTTP: FINTO_HTTP per la
    // chat del tecnico (negativa), FINTO_HTTP_SALONE per quelle dei proprietari.
    scriviEseguibile(
      'curl',
      [
        'conf="$(cat)"',
        `printf '%s\\n' "$conf" >> "${path.join(dir, 'config-curl')}"`,
        `printf '%s\\n' "$*" >> "${path.join(dir, 'argomenti-curl')}"`,
        'case "$conf" in',
        '  */getMe\\"*) printf "%s" "$FINTO_GETME" ;;',
        '  */getUpdates\\"*) printf "%s" "$FINTO_UPDATES" ;;',
        '  */sendMessage\\"*)',
        '    [ -z "$FINTO_LENTO" ] || sleep "$FINTO_LENTO"',
        '    for a in "$@"; do case "$a" in chat_id=*) chat="${a#chat_id=}" ;; text=*) testo="${a#text=}" ;; esac; done',
        `    printf '%s|%s\\n' "$chat" "$testo" >> "${path.join(dir, 'messaggi')}"`,
        '    case "$chat" in -*) printf "%s" "${FINTO_HTTP:-200}" ;; *) printf "%s" "${FINTO_HTTP_SALONE:-200}" ;; esac ;;',
        'esac',
      ].join('\n'),
    );
    scriviEseguibile(
      'df',
      'printf "Filesystem 1024-blocks Used Available Capacity Mounted on\\n/dev/sda1 100 50 50 ${FINTO_DF:-50}%% /\\n"',
    );
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const lancia = (finti = {}, argomenti = []) =>
    spawnSync('sh', [script, ...argomenti], {
      env: {
        PATH: `${path.join(dir, 'bin')}:${process.env.PATH}`,
        GALLUCCIO_ENV: env,
        CONTROLLI_STATO: path.join(dir, 'stato'),
        POSTINO_UID: String(process.getuid()),
        FINTO_PS: 'running healthy',
        FINTO_PSQL: '0 10',
        FINTO_LOGS: '{"ora":"x","livello":"info","evento":"giro"}',
        FINTO_GETME: '{"ok":true,"result":{"id":1,"is_bot":true,"username":"GalluccioAllarmiBot"}}',
        FINTO_CHAT_SALONE: '',
        FINTO_ORA_SALONE: '12',
        FINTO_ERRORI: '0 - 0 0 - no',
        FINTO_APPLE: '0 0',
        FINTO_CODICI: '0',
        FINTO_LENTO: '',
        FINTO_UPDATES: '{"ok":true,"result":[]}',
        FINTO_COLLEGA: 'collegato',
        ...finti,
      },
      encoding: 'utf8',
    });
  const tutti = () => {
    const file = path.join(dir, 'messaggi');
    return fs.existsSync(file)
      ? fs
          .readFileSync(file, 'utf8')
          .trim()
          .split('\n')
          .map((r) => ({ chat: r.slice(0, r.indexOf('|')), testo: r.slice(r.indexOf('|') + 1) }))
      : [];
  };
  // Quelli arrivati al tecnico (la chat del file dei segreti) e a una chat del salone.
  const messaggi = () =>
    tutti()
      .filter((m) => m.chat === '-100123')
      .map((m) => m.testo);
  const alSalone = (chat) =>
    tutti()
      .filter((m) => m.chat === chat)
      .map((m) => m.testo);
  const sqlFatte = () => {
    const file = path.join(dir, 'sql');
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  };
  const stato = (chiave) => path.join(dir, 'stato', chiave);
  const invecchia = (chiave, ore = 7) =>
    fs.writeFileSync(stato(chiave), String(Math.floor(Date.now() / 1000 - ore * 3600)));
  const offset = () => fs.readFileSync(stato('telegram/offset'), 'utf8').trim();

  test('con tutto in ordine non manda niente', () => {
    const esito = lancia();
    expect(esito.stderr).toBe('');
    expect(esito.status).toBe(0);
    expect(messaggi()).toEqual([]);
    expect(fs.readdirSync(path.join(dir, 'stato'))).toEqual(['salone']);
    expect(fs.readdirSync(path.join(dir, 'stato', 'salone'))).toEqual([]);
  });

  test('postino "starting" nel minuto dopo un riavvio: nessun allarme', () => {
    lancia({ FINTO_PS: 'running starting' });
    expect(messaggi()).toEqual([]);
  });

  test('con il database giù gli avvisi di coda ed email restano, senza un falso "tutto a posto"', () => {
    lancia({ FINTO_PSQL: '40 90' });
    expect(messaggi()).toHaveLength(2);
    lancia({ FINTO_PSQL: '' });
    expect(messaggi()).toHaveLength(3);
    expect(messaggi()[2]).toMatch(/database non risponde/);
    expect(fs.existsSync(stato('coda'))).toBe(true);
    expect(fs.existsSync(stato('email'))).toBe(true);
  });

  test.each([
    ['restarting ', 'restarting'],
    ['running unhealthy', 'running unhealthy'],
    ['exited ', 'exited'],
    ['', 'assente'],
  ])('postino %p: un avviso, non ripetuto, poi "di nuovo in salute"', (ps, atteso) => {
    expect(lancia({ FINTO_PS: ps }).status).toBe(0);
    expect(messaggi()).toHaveLength(1);
    expect(messaggi()[0]).toMatch(/postino non è in salute/);
    expect(messaggi()[0]).toContain(atteso);
    lancia({ FINTO_PS: ps });
    expect(messaggi()).toHaveLength(1);
    lancia();
    expect(messaggi()).toHaveLength(2);
    expect(messaggi()[1]).toMatch(/postino è di nuovo in salute/);
    expect(fs.existsSync(stato('postino'))).toBe(false);
  });

  test('un problema che resta si ripete dopo 6 ore', () => {
    lancia({ FINTO_PS: 'exited ' });
    invecchia('postino');
    lancia({ FINTO_PS: 'exited ' });
    expect(messaggi()).toHaveLength(2);
  });

  test('un file di stato rovinato non blocca lo script: conta come vecchio', () => {
    fs.mkdirSync(path.join(dir, 'stato'));
    fs.writeFileSync(stato('postino'), 'rovinato');
    expect(lancia({ FINTO_PS: 'exited ' }).status).toBe(0);
    expect(messaggi()).toHaveLength(1);
  });

  test.each([
    ['15 0', 0],
    ['16 0', 1],
    ['600 0', 1],
  ])('coda con il messaggio più vecchio di %p minuti: %p avvisi', (psql, quanti) => {
    lancia({ FINTO_PSQL: psql });
    expect(messaggi()).toHaveLength(quanti);
    if (quanti) expect(messaggi()[0]).toMatch(/aspetta in coda da \d+ minuti/);
  });

  test.each([
    ['0 79', '', 0],
    ['0 80', '', 1],
    ['0 799', 'SWEEGO_EMAIL_AL_GIORNO=1000\n', 0],
    ['0 800', 'SWEEGO_EMAIL_AL_GIORNO=1000\n', 1],
  ])('email del giorno %p con %p: %p avvisi', (psql, quota, quanti) => {
    fs.appendFileSync(env, quota);
    lancia({ FINTO_PSQL: psql });
    expect(messaggi()).toHaveLength(quanti);
    if (quanti) expect(messaggi()[0]).toMatch(/email su (100|1000) della quota di Sweego/);
  });

  test.each(['', 'ERROR: relation does not exist', '3'])(
    'il database che non risponde (%p) è un problema',
    (psql) => {
      lancia({ FINTO_PSQL: psql });
      expect(messaggi()).toHaveLength(1);
      expect(messaggi()[0]).toMatch(/database non risponde/);
    },
  );

  test.each([
    ['85', 0],
    ['86', 1],
    ['100', 1],
  ])('disco usato al %p%%: %p avvisi', (usato, quanti) => {
    lancia({ FINTO_DF: usato });
    expect(messaggi()).toHaveLength(quanti);
    if (quanti) expect(messaggi()[0]).toMatch(/spazio libero sotto il 15%/);
  });

  test('errori del postino: un avviso per evento, solo il nome, e nessun "torna a posto"', () => {
    const logs = [
      '{"ora":"x","livello":"errore","evento":"smtp_configurazione","errore":"auth failed for luigi@esempio.it"}',
      '{"ora":"x","livello":"errore","evento":"smtp_configurazione","errore":"di nuovo"}',
      '{"ora":"x","livello":"avviso","evento":"push_rifiutata"}',
      '{"ora":"x","livello":"errore","evento":"postino_fermo","secondi":301}',
      'riga non JSON con "livello":"errore" ma senza evento',
      JSON.stringify({
        ora: 'x',
        livello: 'info',
        evento: 'giro',
        errore: '"livello":"errore","evento":"finto"',
      }),
    ].join('\n');
    lancia({ FINTO_LOGS: logs });
    expect(messaggi()).toHaveLength(2);
    expect(messaggi().join('\n')).toMatch(/'postino_fermo'/);
    expect(messaggi().join('\n')).toMatch(/'smtp_configurazione'/);
    expect(messaggi().join('\n')).not.toMatch(/@|luigi|finto/);
    lancia({ FINTO_LOGS: logs });
    expect(messaggi()).toHaveLength(2);
    lancia();
    expect(messaggi()).toHaveLength(2);
    invecchia('errore_postino_fermo');
    lancia();
    expect(fs.existsSync(stato('errore_postino_fermo'))).toBe(false);
    expect(fs.existsSync(stato('errore_smtp_configurazione'))).toBe(true);
    expect(messaggi()).toHaveLength(2);
  });

  test('tetto delle email del postino pieno (tetto_email, livello avviso): un avviso', () => {
    const logs = '{"ora":"x","livello":"avviso","evento":"tetto_email","rimandate":4}';
    lancia({ FINTO_LOGS: logs });
    lancia({ FINTO_LOGS: logs });
    expect(messaggi()).toHaveLength(1);
    expect(messaggi()[0]).toMatch(/tetto giornaliero delle email del postino è pieno/);
  });

  test("tanti errori dell'app: un avviso al tecnico, mai al salone, e uno quando tornano pochi", () => {
    lancia({ FINTO_ERRORI: '29 server 29 0 - no', FINTO_CHAT_SALONE: '555' });
    expect(messaggi()).toEqual([]);
    lancia({ FINTO_ERRORI: '30 server 21 0 - no', FINTO_CHAT_SALONE: '555' });
    lancia({ FINTO_ERRORI: '45 server 30 0 - no', FINTO_CHAT_SALONE: '555' });
    expect(messaggi()).toEqual([expect.stringMatching(/30 errori dell'app .* 'server' \(21\)/)]);
    lancia({ FINTO_ERRORI: '2 server 2 0 - no', FINTO_CHAT_SALONE: '555' });
    expect(messaggi()[1]).toMatch(/tutto a posto, gli errori dell'app sono tornati pochi/);
    expect(alSalone('555')).toEqual([]);
  });

  test("errori dell'app intorno alla soglia: un avviso solo, si chiude sotto la metà", () => {
    for (const n of [31, 29, 31, 15]) lancia({ FINTO_ERRORI: `${n} server ${n} 0 - no` });
    expect(messaggi()).toHaveLength(1);
    lancia({ FINTO_ERRORI: '14 server 14 0 - no' });
    expect(messaggi()[1]).toMatch(/tornati pochi/);
  });

  test("pochi difetti sicuri dell'app in un giorno: un avviso, chiuso sotto la metà", () => {
    lancia({ FINTO_ERRORI: '1 avvio 1 4 avvio no' });
    expect(messaggi()).toEqual([]);
    for (const n of [5, 4, 5, 3]) lancia({ FINTO_ERRORI: `0 - 0 ${n} avvio no` });
    expect(messaggi()).toEqual([
      expect.stringMatching(/5 difetti dell'app nelle ultime 24 ore, soprattutto 'avvio'/),
    ]);
    lancia({ FINTO_ERRORI: '0 - 0 2 avvio no' });
    expect(messaggi()[1]).toMatch(/difetti dell'app nelle ultime 24 ore sono tornati pochi/);
  });

  test("registro degli errori pieno: lo dice, e finché dura gli errori non sono mai 'tornati pochi'", () => {
    lancia({ FINTO_ERRORI: '60 server 20 0 - no' });
    lancia({ FINTO_ERRORI: '0 - 0 0 - tutto' });
    lancia({ FINTO_ERRORI: '0 - 0 0 - server' });
    expect(messaggi()).toEqual([
      expect.stringMatching(/60 errori dell'app/),
      expect.stringMatching(/registro degli errori dell'app è pieno per oggi/),
    ]);
    lancia({ FINTO_ERRORI: '0 - 0 0 - no' });
    expect(messaggi().slice(2).sort()).toEqual([
      expect.stringMatching(/gli errori dell'app sono tornati pochi/),
      expect.stringMatching(/ha di nuovo posto/),
    ]);
  });

  test('registro pieno per un codice solo: dice quale', () => {
    lancia({ FINTO_ERRORI: '0 - 0 0 - tempo_scaduto' });
    expect(messaggi()).toEqual([expect.stringMatching(/posto del giorno per 'tempo_scaduto'/)]);
  });

  test('conteggio degli errori rotto a database vivo: un problema suo, niente falso "tutto a posto"', () => {
    lancia({ FINTO_ERRORI: '30 server 30 6 avvio no' });
    lancia({ FINTO_ERRORI: '' });
    lancia({ FINTO_ERRORI: 'qualcosa; di strano' });
    lancia({ FINTO_PSQL: '' });
    expect(messaggi().filter((m) => m.includes('conteggio'))).toEqual([
      expect.stringMatching(/il database risponde ma il conteggio degli errori dell'app no/),
    ]);
    expect(messaggi().filter((m) => m.includes('tornati pochi'))).toEqual([]);
    lancia({ FINTO_ERRORI: '30 server 30 6 avvio no' });
    expect(messaggi().at(-1)).toMatch(/il conteggio degli errori dell'app funziona di nuovo/);
  });

  describe('accesso Apple', () => {
    test('una revoca ferma da un giorno: un avviso al tecnico, poi a posto', () => {
      lancia({ FINTO_APPLE: '1 0', FINTO_CHAT_SALONE: '555' });
      lancia({ FINTO_APPLE: '1 0', FINTO_CHAT_SALONE: '555' });
      expect(messaggi()).toEqual([expect.stringMatching(/ancora collegati ad Apple: 1\./)]);
      expect(alSalone('555')).toEqual([]);
      lancia();
      expect(messaggi()[1]).toMatch(/nessun account eliminato è rimasto collegato/);
    });

    test('persone senza chiave: due sono un caso, tre un allarme, che si chiude sotto la metà', () => {
      lancia({ FINTO_APPLE: '0 2' });
      expect(messaggi()).toEqual([]);
      for (const n of [3, 2, 3, 2]) lancia({ FINTO_APPLE: `0 ${n}` });
      expect(messaggi()).toEqual([expect.stringMatching(/3 persone entrate con Apple/)]);
      lancia({ FINTO_APPLE: '0 1' });
      expect(messaggi()[1]).toMatch(/ha di nuovo la chiave/);
    });

    test('il conteggio non risponde: lo dice, senza chiudere gli altri; con il database giù no', () => {
      lancia({ FINTO_APPLE: '1 0' });
      lancia({ FINTO_APPLE: '' });
      expect(messaggi()).toHaveLength(2);
      expect(messaggi()[1]).toMatch(/il conteggio dell'accesso Apple no/);
      lancia({ FINTO_PSQL: '' });
      expect(messaggi().filter((m) => /Apple/.test(m))).toHaveLength(2);
    });
  });

  describe('codici sbagliati del secondo fattore', () => {
    test('una persona alla soglia: un avviso al tecnico, poi a posto', () => {
      lancia({ FINTO_CODICI: '1', FINTO_CHAT_SALONE: '555' });
      lancia({ FINTO_CODICI: '1', FINTO_CHAT_SALONE: '555' });
      expect(messaggi()).toEqual([expect.stringMatching(/10 o più codici di accesso sbagliati/)]);
      expect(alSalone('555')).toEqual([]);
      lancia();
      expect(messaggi()[1]).toMatch(/nessuno ha più tanti codici/);
    });

    test('il conteggio non risponde: lo dice, senza chiudere l’altro; con il database giù no', () => {
      lancia({ FINTO_CODICI: '1' });
      lancia({ FINTO_CODICI: '' });
      expect(messaggi()).toHaveLength(2);
      expect(messaggi()[1]).toMatch(/il conteggio dei codici sbagliati no/);
      lancia({ FINTO_PSQL: '' });
      expect(messaggi().filter((m) => /codici/.test(m))).toHaveLength(2);
    });
  });

  describe('segreto di Apple per Auth', () => {
    const conSegreto = (valore) =>
      fs.appendFileSync(env, `SUPABASE_AUTH_EXTERNAL_APPLE_SECRET=${valore}\n`);
    // `chi` cambia la lunghezza: il base64 dei JWT non ha il riempimento finale.
    const jwt = (giorni, chi = 'TEAM') => {
      const p = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
      const exp = Math.floor(Date.now() / 1000 + giorni * 86400);
      return `${p({ alg: 'ES256' })}.${p({ iss: chi, iat: 1, exp, sub: 'è?>>~~' })}.firma`;
    };

    test('oltre 30 giorni, o senza Apple: niente', () => {
      for (const chi of ['TEAM', 'TEAMA', 'TEAMAA', 'TEAMAAA']) conSegreto(jwt(31, chi));
      expect(lancia().stderr).toBe('');
      conSegreto('');
      lancia();
      expect(messaggi()).toEqual([]);
    });

    test.each(['TEAM', 'TEAMA', 'TEAMAA'])(
      'scade entro 30 giorni (%s): un avviso, poi a posto',
      (chi) => {
        conSegreto(jwt(12.5, chi));
        lancia({ FINTO_CHAT_SALONE: '555' });
        lancia({ FINTO_CHAT_SALONE: '555' });
        expect(messaggi()).toEqual([expect.stringMatching(/scade tra 12 giorni/)]);
        expect(alSalone('555')).toEqual([]);
        conSegreto(jwt(180));
        lancia();
        expect(messaggi()[1]).toMatch(/segreto di Apple è stato rinnovato/);
      },
    );

    test.each([
      [jwt(-1), /è scaduto/],
      ['non-un-jwt', /non riesco a leggere/],
      ['a.%%%.c', /non riesco a leggere/],
    ])('%s: un avviso che non ripete il segreto', (segreto, atteso) => {
      conSegreto(segreto);
      expect(lancia().status).toBe(0);
      expect(messaggi()).toEqual([expect.stringMatching(atteso)]);
      expect(messaggi()[0]).not.toContain(segreto);
    });
  });

  test('tetto degli avvisi pieno (tetto_email_avvisi): nessun allarme', () => {
    lancia({
      FINTO_LOGS: '{"ora":"x","livello":"info","evento":"tetto_email_avvisi","rimandate":4}',
    });
    expect(messaggi()).toHaveLength(0);
  });

  test('il token non è mai sulla riga di comando di curl: arriva dallo standard input', () => {
    lancia({ FINTO_PS: 'exited ' });
    expect(fs.readFileSync(path.join(dir, 'argomenti-curl'), 'utf8')).not.toContain(TOKEN);
    expect(fs.readFileSync(path.join(dir, 'config-curl'), 'utf8')).toContain(
      `url = "https://api.telegram.org/bot${TOKEN}/sendMessage"\n`,
    );
    expect(fs.readFileSync(path.join(dir, 'argomenti-curl'), 'utf8')).toContain('chat_id=-100123');
  });

  test('invio non riuscito: esce con errore e riprova al giro dopo', () => {
    const esito = lancia({ FINTO_PS: 'exited ', FINTO_HTTP: '500' });
    expect(esito.status).toBe(1);
    expect(esito.stderr).toMatch(/Invio su Telegram non riuscito/);
    expect(fs.existsSync(stato('postino'))).toBe(false);
    lancia({ FINTO_PS: 'exited ' });
    expect(messaggi()).toHaveLength(2);
    expect(fs.existsSync(stato('postino'))).toBe(true);
  });

  test('senza Telegram configurato gli avvisi vanno nel journal e lo script esce con errore', () => {
    fs.writeFileSync(env, fs.readFileSync(env, 'utf8').replace(/^TELEGRAM_.*$/gm, ''));
    const esito = lancia({ FINTO_PS: 'exited ' });
    expect(esito.status).toBe(1);
    expect(esito.stderr).toMatch(/postino non è in salute/);
    expect(esito.stderr).toMatch(/Telegram non configurato/);
    expect(messaggi()).toEqual([]);
  });

  test('senza Telegram configurato il servizio fallisce anche quando va tutto bene', () => {
    fs.writeFileSync(env, fs.readFileSync(env, 'utf8').replace(/^TELEGRAM_CHAT_ID=.*$/m, ''));
    const esito = lancia();
    expect(esito.status).toBe(1);
    expect(esito.stderr).toMatch(/Telegram non configurato/);
  });

  test.each([
    ['TELEGRAM_BOT_TOKEN=123:abc"\nurl = "http://altro', /TELEGRAM_BOT_TOKEN/],
    ['TELEGRAM_BOT_TOKEN=senza-numero', /TELEGRAM_BOT_TOKEN/],
    ['TELEGRAM_CHAT_ID=1; rm -rf /', /TELEGRAM_CHAT_ID/],
    ['SWEEGO_EMAIL_AL_GIORNO=cento', /SWEEGO_EMAIL_AL_GIORNO/],
    ['SWEEGO_EMAIL_AL_GIORNO=0', /SWEEGO_EMAIL_AL_GIORNO/],
  ])('rifiuta %p prima di controllare o mandare qualcosa', (riga, errore) => {
    fs.appendFileSync(env, `${riga}\n`);
    const esito = lancia({ FINTO_PS: 'exited ' });
    expect(esito.status).not.toBe(0);
    expect(esito.stderr).toMatch(errore);
    expect(messaggi()).toEqual([]);
  });

  test('il nome del bot si scrive nel database a ogni giro, solo se valido', () => {
    lancia();
    expect(sqlFatte()).toContain("select private.imposta_bot_avvisi('GalluccioAllarmiBot')");
    fs.rmSync(path.join(dir, 'sql'));
    lancia({ FINTO_GETME: `{"ok":true,"result":{"username":"x'); drop table y; --bot"}}` });
    expect(sqlFatte()).not.toContain('imposta_bot_avvisi');
    lancia({ FINTO_GETME: 'non json' });
    expect(sqlFatte()).not.toContain('imposta_bot_avvisi');
  });

  describe('proprietari collegati', () => {
    test('ricevono con parole semplici solo gli avvisi che li riguardano, anche "tutto a posto"', () => {
      const salone = { FINTO_CHAT_SALONE: '111 222' };
      lancia({ ...salone, FINTO_PS: 'exited ', FINTO_DF: '95' });
      expect(messaggi()).toHaveLength(2);
      expect(alSalone('111')).toEqual([
        'Galluccio: le notifiche ai clienti sono ferme. Il tecnico riceve lo stesso avviso. Se hai appuntamenti a breve, conviene avvisare i clienti a voce.',
      ]);
      expect(alSalone('222')).toEqual(alSalone('111'));
      // Niente disco, niente stato tecnico, niente nome della macchina.
      expect(alSalone('111').join()).not.toMatch(/disco|exited|\(/);
      // Il primo giro senza problema fa partire la calma: niente ancora.
      lancia(salone);
      expect(alSalone('111')).toHaveLength(1);
      lancia(salone);
      expect(alSalone('111')).toHaveLength(1);
      // Dopo 15 minuti di calma: "a posto", una volta.
      invecchia('salone/postino', 0.26);
      lancia(salone);
      expect(alSalone('111')[1]).toBe('Galluccio: le notifiche ai clienti sono ripartite.');
      expect(alSalone('222')).toEqual(alSalone('111'));
      lancia(salone);
      expect(alSalone('111')).toHaveLength(2);
      expect(fs.existsSync(stato('salone/postino'))).toBe(false);
    });

    test('un problema che resta non si ripete al proprietario (al tecnico sì, ogni 6 ore)', () => {
      const giro = { FINTO_CHAT_SALONE: '111', FINTO_PS: 'exited ' };
      lancia(giro);
      invecchia('postino');
      lancia(giro);
      expect(messaggi()).toHaveLength(2);
      expect(alSalone('111')).toHaveLength(1);
    });

    test('problema che va e viene: al proprietario un messaggio solo, niente raffiche', () => {
      const salone = { FINTO_CHAT_SALONE: '111' };
      for (let i = 0; i < 4; i++) {
        lancia({ ...salone, FINTO_PS: 'exited ' });
        lancia(salone);
      }
      expect(alSalone('111')).toEqual([expect.stringMatching(/notifiche ai clienti sono ferme/)]);
      // Torna anche dopo che la calma era partita: la calma riparte da capo.
      invecchia('salone/postino', 0.2);
      lancia({ ...salone, FINTO_PS: 'exited ' });
      expect(fs.readFileSync(stato('salone/postino'), 'utf8').trim()).toBe('aperto');
    });

    test.each([
      ['23', true],
      ['0', true],
      ['7', true],
      ['8', false],
      ['20', false],
      ['21', true],
    ])('alle %p nel fuso del salone, fascia di silenzio: %p', (ora, silenzio) => {
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_PS: 'exited ', FINTO_ORA_SALONE: ora });
      expect(messaggi()).toHaveLength(1);
      expect(alSalone('111')).toHaveLength(silenzio ? 0 : 1);
    });

    test('di notte niente; se il problema è ancora lì, arriva alla fine della fascia', () => {
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_PS: 'exited ', FINTO_ORA_SALONE: '3' });
      expect(alSalone('111')).toEqual([]);
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_PS: 'exited ', FINTO_ORA_SALONE: '8' });
      expect(alSalone('111')).toHaveLength(1);
      // Risolto di notte: "a posto" solo dopo la fascia.
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_ORA_SALONE: '22' });
      invecchia('salone/postino', 1);
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_ORA_SALONE: '23' });
      expect(alSalone('111')).toHaveLength(1);
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_ORA_SALONE: '8' });
      expect(alSalone('111')[1]).toMatch(/ripartite/);
    });

    test('nato e chiuso di notte: il proprietario non riceve niente', () => {
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_PS: 'exited ', FINTO_ORA_SALONE: '2' });
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_ORA_SALONE: '3' });
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_ORA_SALONE: '9' });
      expect(alSalone('111')).toEqual([]);
      expect(messaggi()).toHaveLength(2);
    });

    test.each([
      ['AVVISI_SILENZIO_DALLE=24', /AVVISI_SILENZIO_DALLE e AVVISI_SILENZIO_ALLE/],
      ['AVVISI_SILENZIO_ALLE=otto', /AVVISI_SILENZIO_DALLE e AVVISI_SILENZIO_ALLE/],
    ])('fascia di silenzio assurda (%p): si ferma', (riga, errore) => {
      fs.appendFileSync(env, `${riga}\n`);
      const esito = lancia();
      expect(esito.status).not.toBe(0);
      expect(esito.stderr).toMatch(errore);
    });

    test('fascia di silenzio dal file dei segreti (anche senza passare la mezzanotte)', () => {
      fs.appendFileSync(env, 'AVVISI_SILENZIO_DALLE=13\nAVVISI_SILENZIO_ALLE=15\n');
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_PS: 'exited ', FINTO_ORA_SALONE: '14' });
      expect(alSalone('111')).toEqual([]);
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_PS: 'exited ', FINTO_ORA_SALONE: '23' });
      expect(alSalone('111')).toHaveLength(1);
    });

    test("se l'invio al tecnico non riesce, il proprietario riceve lo stesso", () => {
      const esito = lancia({ FINTO_CHAT_SALONE: '111', FINTO_PS: 'exited ', FINTO_HTTP: '500' });
      expect(esito.status).toBe(1);
      expect(alSalone('111')).toHaveLength(1);
      expect(fs.existsSync(stato('postino'))).toBe(false);
    });

    test('nessuna chat del salone consegna: il proprietario si riprova al giro dopo', () => {
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_PS: 'exited ', FINTO_HTTP_SALONE: '500' });
      expect(fs.existsSync(stato('salone/postino'))).toBe(false);
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_PS: 'exited ' });
      expect(alSalone('111')).toHaveLength(2);
      expect(fs.existsSync(stato('salone/postino'))).toBe(true);
    });

    test('il proprietario che si collega durante un problema lo riceve al giro dopo', () => {
      lancia({ FINTO_PS: 'exited ' });
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_PS: 'exited ' });
      expect(alSalone('111')).toHaveLength(1);
    });

    test('database giù durante la calma: la calma riparte quando torna', () => {
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_PS: 'exited ' });
      lancia({ FINTO_CHAT_SALONE: '111' });
      invecchia('salone/postino', 1);
      lancia({ FINTO_PSQL: '' });
      lancia({ FINTO_CHAT_SALONE: '111' });
      expect(alSalone('111')).toHaveLength(1);
    });

    test('database giù: ai proprietari niente, e niente "a posto" chiuso a metà', () => {
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_PS: 'exited ' });
      lancia({ FINTO_PSQL: '' });
      invecchia('salone/postino', 1);
      lancia({ FINTO_PSQL: '' });
      expect(fs.existsSync(stato('salone/postino'))).toBe(true);
      expect(alSalone('111')).toHaveLength(1);
    });

    test.each([
      ['coda', { FINTO_PSQL: '40 0' }, /in ritardo di 40 minuti/],
      ['email', { FINTO_PSQL: '0 85' }, /oggi sono partite 85 email su 100 disponibili/],
      [
        'tetto',
        { FINTO_LOGS: '{"ora":"x","livello":"avviso","evento":"tetto_email","rimandate":3}' },
        /partono domani alle 8/,
      ],
    ])('%s: arriva anche al proprietario', (_, finti, testo) => {
      lancia({ FINTO_CHAT_SALONE: '111', ...finti });
      expect(alSalone('111')).toHaveLength(1);
      expect(alSalone('111')[0]).toMatch(testo);
    });

    test('gli errori tecnici del postino non arrivano al proprietario', () => {
      lancia({
        FINTO_CHAT_SALONE: '111',
        FINTO_LOGS: '{"ora":"x","livello":"errore","evento":"smtp_configurazione"}',
      });
      expect(messaggi()).toHaveLength(1);
      expect(alSalone('111')).toEqual([]);
    });

    test('chi ha bloccato il bot (403) si toglie; un altro errore no', () => {
      lancia({ FINTO_CHAT_SALONE: '111', FINTO_PS: 'exited ', FINTO_HTTP_SALONE: '403' });
      expect(sqlFatte()).toContain('select private.togli_chat_avvisi(111)');
      fs.rmSync(path.join(dir, 'sql'));
      fs.rmSync(path.join(dir, 'stato'), { recursive: true });
      const esito = lancia({
        FINTO_CHAT_SALONE: '111',
        FINTO_PS: 'exited ',
        FINTO_HTTP_SALONE: '500',
      });
      expect(sqlFatte()).not.toContain('togli_chat_avvisi');
      expect(esito.status).toBe(0);
      expect(esito.stderr).toMatch(/Avviso al salone non consegnato/);
    });

    test('un elenco di chat strano dal database non arriva a curl', () => {
      lancia({ FINTO_CHAT_SALONE: '111; rm -rf /', FINTO_PS: 'exited ' });
      expect(tutti().filter((m) => m.chat !== '-100123')).toEqual([]);
    });
  });

  describe('--collega', () => {
    const codice = 'a'.repeat(32);
    const aggiornamenti = (...messaggi) =>
      JSON.stringify({
        ok: true,
        result: messaggi.map((m, i) => ({ update_id: 500 + i, message: m })),
      });
    const privato = (id, text) => ({ chat: { id, type: 'private' }, text });

    test('"/start <codice>" collega la chat, risponde, e l\'offset va avanti', () => {
      const esito = lancia({ FINTO_UPDATES: aggiornamenti(privato(42, `/start ${codice}`)) }, [
        '--collega',
      ]);
      expect(esito.status).toBe(0);
      expect(sqlFatte()).toContain(`select private.collega_chat_avvisi('${codice}', 42)`);
      expect(alSalone('42')[0]).toMatch(/^Fatto: qui riceverai gli avvisi/);
      expect(offset()).toBe('501');
      expect(fs.readFileSync(path.join(dir, 'argomenti-curl'), 'utf8')).toContain('offset=0');
      lancia({ FINTO_UPDATES: '{"ok":true,"result":[]}' }, ['--collega']);
      expect(fs.readFileSync(path.join(dir, 'argomenti-curl'), 'utf8')).toContain('offset=501');
    });

    test.each([
      ['codice_non_valido', /scaduto o è già stato usato/],
      ['non_proprietario', /solo per i proprietari/],
    ])('esito %s: lo dice alla chat', (esito, testo) => {
      lancia(
        { FINTO_UPDATES: aggiornamenti(privato(42, `/start ${codice}`)), FINTO_COLLEGA: esito },
        ['--collega'],
      );
      expect(alSalone('42')).toHaveLength(1);
      expect(alSalone('42')[0]).toMatch(testo);
    });

    test('database giù: niente risposta e il messaggio si rilegge al giro dopo', () => {
      const updates = aggiornamenti(
        privato(41, 'ciao'),
        privato(42, `/start ${codice}`),
        privato(43, 'altro'),
      );
      const esito = lancia({ FINTO_UPDATES: updates, FINTO_COLLEGA: '', FINTO_PSQL: '' }, [
        '--collega',
      ]);
      expect(esito.status).toBe(0);
      expect(esito.stderr).toMatch(/rimandato: il database non risponde/);
      expect(alSalone('42')).toEqual([]);
      expect(alSalone('43')).toEqual([]);
      expect(offset()).toBe('501');
    });

    test('codici malformati, gruppi e altri messaggi non arrivano al database', () => {
      const updates = aggiornamenti(
        privato(42, `/start ${codice}'); drop table x; --`),
        privato(43, `/start ${'A'.repeat(32)}`),
        { chat: { id: -100555, type: 'group' }, text: `/start ${codice}` },
        privato(44, 'ciao'),
        { chat: { id: 45, type: 'private' } },
      );
      lancia({ FINTO_UPDATES: updates }, ['--collega']);
      expect(sqlFatte()).not.toContain('collega_chat_avvisi');
      expect(alSalone('42')[0]).toMatch(/Per collegarti apri il gestionale/);
      expect(alSalone('44')[0]).toMatch(/Per collegarti apri il gestionale/);
      expect(alSalone('-100555')).toEqual([]);
      expect(offset()).toBe('505');
    });

    test('risposta di Telegram rotta o vuota: niente da fare, offset fermo', () => {
      for (const risposta of ['', 'non json', '{"ok":false}', '[1,2]']) {
        expect(lancia({ FINTO_UPDATES: risposta }, ['--collega']).status).toBe(0);
      }
      expect(fs.existsSync(stato('telegram/offset'))).toBe(false);
      expect(tutti()).toEqual([]);
    });

    test('la chat di prima di questo account riceve un messaggio che lo dice', () => {
      lancia(
        {
          FINTO_UPDATES: aggiornamenti(privato(1234567890, `/start ${codice}`)),
          FINTO_COLLEGA: 'collegato:98765',
        },
        ['--collega'],
      );
      expect(alSalone('1234567890')[0]).toMatch(/chat che finisce con 7890/);
      expect(alSalone('98765')).toEqual([
        expect.stringMatching(/arrivano a un'altra chat di Telegram, collegata dal tuo account/),
      ]);
    });

    test.each(['collegato:', 'collegato:1; rm -rf /', 'collegato:-5'])(
      'una chat di prima strana dal database (%p) non riceve niente',
      (esito) => {
        lancia(
          { FINTO_UPDATES: aggiornamenti(privato(42, `/start ${codice}`)), FINTO_COLLEGA: esito },
          ['--collega'],
        );
        expect(tutti().map((m) => m.chat)).toEqual(['42']);
      },
    );

    test("il giro dei controlli non cancella l'offset del collegamento", () => {
      lancia({ FINTO_UPDATES: aggiornamenti(privato(42, `/start ${codice}`)) }, ['--collega']);
      expect(offset()).toBe('501');
      lancia({ FINTO_PS: 'exited ' });
      lancia();
      expect(offset()).toBe('501');
      lancia({ FINTO_UPDATES: '{"ok":true,"result":[]}' }, ['--collega']);
      expect(fs.readFileSync(path.join(dir, 'argomenti-curl'), 'utf8')).toContain('offset=501');
    });

    test("l'offset della versione di prima si sposta, e il giro non lo tocca nel frattempo", () => {
      fs.mkdirSync(path.join(dir, 'stato'));
      fs.writeFileSync(stato('offset'), '777\n');
      lancia();
      expect(fs.readFileSync(stato('offset'), 'utf8').trim()).toBe('777');
      lancia({}, ['--collega']);
      expect(fs.existsSync(stato('offset'))).toBe(false);
      expect(offset()).toBe('777');
      expect(fs.readFileSync(path.join(dir, 'argomenti-curl'), 'utf8')).toContain('offset=777');
    });

    test('raffica di 100 messaggi da una chat con Telegram lento: una risposta, offset in fondo', () => {
      const raffica = Array.from({ length: 100 }, () => privato(66, 'spam'));
      const esito = lancia({ FINTO_UPDATES: aggiornamenti(...raffica), FINTO_LENTO: '0.2' }, [
        '--collega',
      ]);
      expect(esito.status).toBe(0);
      expect(alSalone('66')).toHaveLength(1);
      expect(offset()).toBe('600');
      // Al giro dopo, la stessa chat non riceve un'altra risposta per 10 minuti.
      lancia({ FINTO_UPDATES: aggiornamenti(privato(66, 'ancora')) }, ['--collega']);
      expect(alSalone('66')).toHaveLength(1);
    });

    test('raffica da 100 chat diverse con Telegram lento: al più 10 risposte, offset in fondo', () => {
      const raffica = Array.from({ length: 100 }, (_, i) => privato(1000 + i, 'spam'));
      lancia({ FINTO_UPDATES: aggiornamenti(...raffica), FINTO_LENTO: '0.2' }, ['--collega']);
      expect(tutti()).toHaveLength(10);
      expect(offset()).toBe('600');
    });

    test('al primo 429 il bot tace fino al giro dopo, ma legge tutto', () => {
      const raffica = Array.from({ length: 20 }, (_, i) => privato(1000 + i, 'spam'));
      const esito = lancia({ FINTO_UPDATES: aggiornamenti(...raffica), FINTO_HTTP_SALONE: '429' }, [
        '--collega',
      ]);
      expect(tutti()).toHaveLength(1);
      expect(esito.stderr).toMatch(/non accetta altre risposte/);
      expect(offset()).toBe('520');
    });

    test('chi ha bloccato il bot (403) non ferma le risposte agli altri', () => {
      const raffica = Array.from({ length: 3 }, (_, i) => privato(1000 + i, 'spam'));
      lancia({ FINTO_UPDATES: aggiornamenti(...raffica), FINTO_HTTP_SALONE: '403' }, ['--collega']);
      expect(tutti()).toHaveLength(3);
    });

    test('curl nel collegamento: al più 5 secondi e nessun nuovo tentativo', () => {
      lancia({ FINTO_UPDATES: aggiornamenti(privato(42, 'ciao')) }, ['--collega']);
      const argomenti = fs.readFileSync(path.join(dir, 'argomenti-curl'), 'utf8');
      expect(argomenti).toContain('--max-time 5');
      expect(argomenti).not.toContain('--retry');
    });

    test('errore del database su un messaggio (database su): dopo 3 giri si salta', () => {
      const updates = aggiornamenti(privato(42, `/start ${codice}`), privato(43, 'ciao'));
      const giro = () => lancia({ FINTO_UPDATES: updates, FINTO_COLLEGA: '' }, ['--collega']);
      expect(giro().stderr).toMatch(/errore del database su un messaggio \(1 di 3\)/);
      expect(offset()).toBe('500');
      expect(giro().stderr).toMatch(/\(2 di 3\)/);
      expect(alSalone('43')).toEqual([]);
      expect(giro().stderr).toMatch(/saltato dopo 3 errori/);
      expect(offset()).toBe('502');
      expect(alSalone('42')).toEqual([]);
      expect(alSalone('43')).toHaveLength(1);
      expect(fs.existsSync(stato('telegram/tentativi'))).toBe(false);
    });

    test('tempo del giro finito: si ferma dove è arrivato e il resto lo legge il giro dopo', () => {
      const raffica = Array.from({ length: 6 }, (_, i) => privato(1000 + i, 'spam'));
      const esito = lancia(
        {
          FINTO_UPDATES: aggiornamenti(...raffica),
          FINTO_LENTO: '0.7',
          COLLEGA_BUDGET_SECONDI: '1',
        },
        ['--collega'],
      );
      expect(esito.stderr).toMatch(/tempo del giro finito/);
      const letti = Number(offset()) - 500;
      expect(letti).toBeGreaterThan(0);
      expect(letti).toBeLessThan(6);
      expect(tutti()).toHaveLength(letti);
    });

    test('avvio lento, tempo già finito: un messaggio a giro si legge comunque', () => {
      const raffica = Array.from({ length: 3 }, (_, i) => privato(1000 + i, 'spam'));
      const esito = lancia(
        { FINTO_UPDATES: aggiornamenti(...raffica), COLLEGA_BUDGET_SECONDI: '0' },
        ['--collega'],
      );
      expect(esito.stderr).toMatch(/tempo del giro finito/);
      expect(offset()).toBe('501');
      expect(tutti()).toHaveLength(1);
    });

    test('una chat fuori dal bigint del database non arriva al database', () => {
      lancia({ FINTO_UPDATES: aggiornamenti(privato(2 ** 64, `/start ${codice}`)) }, ['--collega']);
      expect(sqlFatte()).not.toContain('collega_chat_avvisi');
      expect(offset()).toBe('501');
    });

    test('"Fatto" e l\'avviso alla chat sostituita partono anche dopo un 429 o a tetto pieno', () => {
      const raffica = Array.from({ length: 12 }, (_, i) => privato(1000 + i, 'spam'));
      lancia(
        {
          FINTO_UPDATES: aggiornamenti(...raffica, privato(42, `/start ${codice}`)),
          FINTO_COLLEGA: 'collegato:98765',
        },
        ['--collega'],
      );
      expect(alSalone('42')[0]).toMatch(/^Fatto/);
      expect(alSalone('98765')).toHaveLength(1);
      expect(fs.existsSync(stato('telegram/da_avvisare/98765'))).toBe(false);
    });

    test('avviso alla chat sostituita non consegnato: si riprova al giro dopo, poi basta', () => {
      const start = aggiornamenti(privato(42, `/start ${codice}`));
      lancia({ FINTO_UPDATES: start, FINTO_COLLEGA: 'collegato:98765', FINTO_HTTP_SALONE: '500' }, [
        '--collega',
      ]);
      expect(fs.existsSync(stato('telegram/da_avvisare/98765'))).toBe(true);
      lancia({}, ['--collega']);
      expect(alSalone('98765')).toHaveLength(2);
      expect(fs.existsSync(stato('telegram/da_avvisare/98765'))).toBe(false);
      lancia({}, ['--collega']);
      expect(alSalone('98765')).toHaveLength(2);
    });

    test('chat A, poi B, poi di nuovo A: il promemoria rimasto per A non parte più', () => {
      const start = (chat) => aggiornamenti(privato(chat, `/start ${codice}`));
      // B sostituisce A, ma l'avviso ad A non parte.
      lancia(
        {
          FINTO_UPDATES: start(222),
          FINTO_COLLEGA: 'collegato:111',
          FINTO_HTTP_SALONE: '500',
        },
        ['--collega'],
      );
      expect(fs.existsSync(stato('telegram/da_avvisare/111'))).toBe(true);
      // A si ricollega mentre Telegram non risponde ancora: resta da avvisare solo B.
      lancia(
        {
          FINTO_UPDATES: start(111),
          FINTO_COLLEGA: 'collegato:222',
          FINTO_HTTP_SALONE: '500',
        },
        ['--collega'],
      );
      expect(fs.readdirSync(stato('telegram/da_avvisare'))).toEqual(['222']);
      const primaDi = alSalone('111').length;
      lancia({}, ['--collega']);
      expect(alSalone('111')).toHaveLength(primaDi);
      expect(alSalone('222').at(-1)).toMatch(/arrivano a un'altra chat/);
    });

    test('un promemoria vecchio di un giorno o con un nome strano si butta', () => {
      fs.mkdirSync(path.join(dir, 'stato', 'telegram', 'da_avvisare'), { recursive: true });
      fs.writeFileSync(
        stato('telegram/da_avvisare/555'),
        String(Math.floor(Date.now() / 1000) - 90000),
      );
      fs.writeFileSync(stato('telegram/da_avvisare/5;rm'), '1');
      lancia({}, ['--collega']);
      expect(tutti()).toEqual([]);
      expect(fs.readdirSync(stato('telegram/da_avvisare'))).toEqual([]);
    });

    test('un file dei tentativi rovinato non blocca', () => {
      fs.mkdirSync(path.join(dir, 'stato', 'telegram'), { recursive: true });
      fs.writeFileSync(stato('telegram/tentativi'), '500 tanti');
      const esito = lancia(
        { FINTO_UPDATES: aggiornamenti(privato(42, `/start ${codice}`)), FINTO_COLLEGA: '' },
        ['--collega'],
      );
      expect(esito.status).toBe(0);
      expect(esito.stderr).toMatch(/\(1 di 3\)/);
    });

    test('senza token non fa niente', () => {
      fs.writeFileSync(env, fs.readFileSync(env, 'utf8').replace(/^TELEGRAM_BOT_TOKEN=.*$/m, ''));
      expect(lancia({}, ['--collega']).status).toBe(0);
      expect(fs.existsSync(path.join(dir, 'argomenti-curl'))).toBe(false);
    });
  });

  test('--prova manda solo il messaggio di prova', () => {
    const esito = lancia({ FINTO_PS: 'exited ' }, ['--prova']);
    expect(esito.status).toBe(0);
    expect(messaggi()).toHaveLength(1);
    expect(messaggi()[0]).toMatch(/messaggio di prova/);
  });

  test('senza file dei segreti si ferma', () => {
    const esito = spawnSync('sh', [script], {
      env: { PATH: process.env.PATH, GALLUCCIO_ENV: '/non/esiste' },
      encoding: 'utf8',
    });
    expect(esito.status).not.toBe(0);
    expect(esito.stderr).toMatch(/File dei segreti non leggibile/);
  });
});

describe('unità di systemd degli allarmi', () => {
  const unita = (file) => fs.readFileSync(path.join(infra, 'systemd', file), 'utf8');

  test('il servizio lancia lo script della repo installata e tiene lo stato in /var/lib', () => {
    const servizio = unita('galluccio-controlli.service');
    expect(servizio).toMatch(
      /^ExecStart=\/bin\/sh \/opt\/apps\/galluccio\/infra\/scripts\/controlli\.sh$/m,
    );
    expect(servizio).toMatch(/^StateDirectory=galluccio-controlli$/m);
  });

  test('il timer gira ogni 5 minuti, anche dopo un riavvio', () => {
    const timer = unita('galluccio-controlli.timer');
    expect(timer).toMatch(/^OnUnitActiveSec=5min$/m);
    expect(timer).toMatch(/^OnBootSec=/m);
  });

  test('il collegamento delle chat gira ogni 20 secondi con --collega, nella stessa cartella di stato', () => {
    const servizio = unita('galluccio-collega-telegram.service');
    expect(servizio).toMatch(
      /^ExecStart=\/bin\/sh \/opt\/apps\/galluccio\/infra\/scripts\/controlli\.sh --collega$/m,
    );
    expect(servizio).toMatch(/^StateDirectory=galluccio-controlli$/m);
    expect(unita('galluccio-collega-telegram.timer')).toMatch(/^OnUnitActiveSec=20s$/m);
  });

  test('ogni comando verso Docker e il database ha un tempo massimo', () => {
    const testo = fs.readFileSync(script, 'utf8');
    expect(testo).toMatch(/^COMPOSE="timeout -k 5 30 sh /m);
    expect(testo).toMatch(/set statement_timeout = '20s'; set lock_timeout = '5s';/);
  });

  test("l'immagine del postino è bloccata per versione e per digest", () => {
    const dockerfile = fs.readFileSync(
      path.join(__dirname, '../../servizi/postino/Dockerfile'),
      'utf8',
    );
    const basi = dockerfile.match(/^FROM .*$/gm);
    expect(basi).toHaveLength(2);
    for (const riga of basi)
      expect(riga).toMatch(/^FROM node:\d+\.\d+\.\d+-alpine@sha256:[0-9a-f]{64}( |$)/);
  });
});
