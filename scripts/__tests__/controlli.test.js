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
    scriviEseguibile(
      'docker',
      [
        'shift 7',
        'case "$1" in',
        '  ps) printf "%s\\n" "$FINTO_PS" ;;',
        '  exec) [ -n "$FINTO_PSQL" ] || exit 2; printf "%s\\n" "$FINTO_PSQL" ;;',
        '  logs) printf "%s\\n" "$FINTO_LOGS" ;;',
        'esac',
      ].join('\n'),
    );
    // curl: la configurazione arriva dallo standard input, il testo dagli argomenti.
    scriviEseguibile(
      'curl',
      [
        `cat >> "${path.join(dir, 'config-curl')}"`,
        `for a in "$@"; do case "$a" in text=*) printf '%s\\n' "\${a#text=}" >> "${path.join(dir, 'messaggi')}" ;; esac; done`,
        `printf '%s\\n' "$*" >> "${path.join(dir, 'argomenti-curl')}"`,
        'exit "${FINTO_CURL:-0}"',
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
        ...finti,
      },
      encoding: 'utf8',
    });
  const messaggi = () => {
    const file = path.join(dir, 'messaggi');
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n') : [];
  };
  const stato = (chiave) => path.join(dir, 'stato', chiave);
  const invecchia = (chiave) =>
    fs.writeFileSync(stato(chiave), String(Date.now() / 1000 - 7 * 3600));

  test('con tutto in ordine non manda niente', () => {
    const esito = lancia();
    expect(esito.stderr).toBe('');
    expect(esito.status).toBe(0);
    expect(messaggi()).toEqual([]);
    expect(fs.readdirSync(path.join(dir, 'stato'))).toEqual([]);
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

  test('il token non è mai sulla riga di comando di curl: arriva dallo standard input', () => {
    lancia({ FINTO_PS: 'exited ' });
    expect(fs.readFileSync(path.join(dir, 'argomenti-curl'), 'utf8')).not.toContain(TOKEN);
    expect(fs.readFileSync(path.join(dir, 'config-curl'), 'utf8')).toBe(
      `url = "https://api.telegram.org/bot${TOKEN}/sendMessage"\n`,
    );
    expect(fs.readFileSync(path.join(dir, 'argomenti-curl'), 'utf8')).toContain('chat_id=-100123');
  });

  test('invio non riuscito: esce con errore e riprova al giro dopo', () => {
    const esito = lancia({ FINTO_PS: 'exited ', FINTO_CURL: '22' });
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
