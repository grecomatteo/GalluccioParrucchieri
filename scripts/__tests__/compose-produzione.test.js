// Regole del backend di produzione (infra/): le stesse della VPS, controllate a ogni PR.
// Perché esistono: docs/guida/produzione.md.
const fs = require('node:fs');
const path = require('node:path');
const YAML = require('yaml');

const infra = path.resolve(require.resolve('../../infra/compose.yml'), '..');
const leggi = (file) =>
  YAML.parse(fs.readFileSync(path.join(infra, file), 'utf8'), { merge: true });

const compose = leggi('compose.yml');
const servizi = Object.entries(compose.services);

describe('compose di produzione', () => {
  test.each(servizi)('%s: immagine fissata a una versione', (_nome, s) => {
    expect(s.image).toMatch(/^[\w./-]+:[\w.-]+$/);
    expect(s.image).not.toMatch(/:latest$/);
  });

  test.each(servizi)('%s: limiti di memoria e CPU, dentro il budget del progetto', (_nome, s) => {
    expect(s.mem_limit).toBeDefined();
    expect(s.cpus).toBeGreaterThan(0);
    expect(s.cpus).toBeLessThanOrEqual(1);
    expect(s.cgroup_parent).toBe('${CGROUP_PARENT:-}');
  });

  test.each(servizi)('%s: niente privilegi, host o socket di Docker', (_nome, s) => {
    expect(s.privileged).toBeFalsy();
    expect(s.network_mode).toBeUndefined();
    expect(s.container_name).toBeUndefined();
    expect(s.security_opt).toContain('no-new-privileges:true');
    expect(JSON.stringify(s.volumes ?? [])).not.toContain('docker.sock');
    expect(s.restart).toBe('unless-stopped');
  });

  test('nessuna porta pubblicata, tranne Studio su 127.0.0.1 nel profilo pannello', () => {
    const conPorte = servizi.filter(([, s]) => s.ports);
    expect(conPorte.map(([nome]) => nome)).toEqual(['studio']);
    const studio = compose.services.studio;
    expect(studio.profiles).toEqual(['pannello']);
    for (const porta of studio.ports) expect(porta).toMatch(/^127\.0\.0\.1:/);
  });

  test('Studio e postgres-meta spenti di default', () => {
    expect(compose.services.meta.profiles).toEqual(['pannello']);
  });

  test('database e servizi interni solo sulla rete interna senza uscita', () => {
    expect(compose.networks.interna.internal).toBe(true);
    for (const nome of ['db', 'rest', 'realtime', 'storage', 'imgproxy', 'api-gw', 'meta']) {
      const reti = compose.services[nome].networks;
      expect(Array.isArray(reti) ? reti : Object.keys(reti)).toEqual(['interna']);
    }
  });

  test('cap_drop ALL su tutti tranne Postgres, gateway e Studio', () => {
    const senza = servizi.filter(([, s]) => !(s.cap_drop ?? []).includes('ALL'));
    expect(senza.map(([nome]) => nome).sort()).toEqual(['api-gw', 'db', 'studio']);
  });

  test('escono verso internet solo Auth, cloudflared, il postino e Studio (a richiesta)', () => {
    const esterne = Object.entries(compose.networks)
      .filter(([, rete]) => !rete?.internal)
      .map(([nome]) => nome);
    const escono = servizi
      .filter(([, s]) => {
        const reti = Array.isArray(s.networks) ? s.networks : Object.keys(s.networks);
        return reti.some((r) => esterne.includes(r));
      })
      .map(([nome]) => nome);
    expect(escono.sort()).toEqual(['auth', 'cloudflared', 'postino', 'studio']);
  });

  test('servizi sempre accesi dentro il budget della slice (2,5 GiB)', () => {
    const mega = (v) => {
      const [, n, u] = /^(\d+)([mg])$/.exec(v);
      return Number(n) * (u === 'g' ? 1024 : 1);
    };
    const sempre = servizi.filter(([, s]) => !s.profiles);
    const totale = sempre.reduce((somma, [, s]) => somma + mega(s.mem_limit), 0);
    expect(totale).toBeLessThanOrEqual(2560);
  });

  test('postino: sola lettura, utente del container, segreti solo come file', () => {
    const p = compose.services.postino;
    expect(p.read_only).toBe(true);
    expect(p.tmpfs).toEqual([expect.stringMatching(/^\/tmp:/)]);
    expect(p.user).toBeUndefined(); // vale USER node del Dockerfile
    expect(p.pull_policy).toBe('build');
    expect(p.build.context).toBe('../servizi/postino');
    expect(Number.parseInt(p.stop_grace_period, 10)).toBeGreaterThanOrEqual(30);
    expect(p.depends_on.db.condition).toBe('service_healthy');
    for (const nome of p.secrets) {
      expect(compose.secrets[nome].file).toMatch(/^\$\{SEGRETI_DIR:-\/etc\/galluccio\/secrets\}\//);
    }
    // Nessun segreto nelle variabili, che si leggono con docker inspect.
    const variabili = Object.entries(p.environment);
    for (const [nome, valore] of variabili) {
      if (/PASSWORD|TOKEN/.test(nome)) expect(nome).toMatch(/_FILE$/);
      expect(String(valore)).not.toMatch(/SMTP_PASS|POSTINO_DB_PASSWORD|EXPO_ACCESS_TOKEN/);
    }
  });

  test('Auth usa l indirizzo vero del cliente per i limiti', () => {
    expect(compose.services.auth.environment.GOTRUE_RATE_LIMIT_HEADER).toBe('CF-Connecting-IP');
  });
});

describe('regole del tunnel', () => {
  const { ingress } = leggi('cloudflared/config.yml');
  // Come cloudflared: vince la prima regola che corrisponde; senza path vale per tutto.
  const servizio = (percorso) =>
    ingress.find((r) => !r.path || new RegExp(r.path).test(percorso)).service;
  const api = 'http://api-gw:8000';

  test.each([
    '/rest/v1/servizi',
    '/auth/v1/token',
    '/auth/v1/verify',
    '/storage/v1/object/public/vetrina/foto.jpg',
    '/storage/v1/upload/resumable',
    '/realtime/v1/websocket',
  ])('passa: %s', (percorso) => {
    expect(servizio(percorso)).toBe(api);
  });

  test.each([
    '/',
    '/project/default',
    '/pg/query',
    '/mcp',
    '/api/mcp',
    '/graphql/v1',
    '/functions/v1/prova',
    '/auth/v1/admin/users',
    '/realtime/v1/api/tenants',
    '/rest/v1/../../pg/query',
    '/rest/v1/%2e%2e/pg/query',
    '/rest/v1/%2E%2E/pg/query',
    '/auth/v1//admin/users',
    '/auth/v1/./admin/users',
    '/auth/v1/%2fadmin/users',
    '/realtime/v1//api/tenants',
    '/rest/v1/\\..\\pg',
    '/rest/v1/.',
  ])('bloccato: %s', (percorso) => {
    expect(servizio(percorso)).not.toBe(api);
  });

  test("l'ultima regola risponde 404 a tutto il resto", () => {
    expect(ingress.at(-1)).toEqual({ service: 'http_status:404' });
  });
});

describe('pulizia del registro degli accessi', () => {
  const { spawnSync } = require('node:child_process');
  const script = path.join(infra, 'scripts/pulizia-registro.sh');
  const lancia = (giorni, eliminati = '90', extra = {}) =>
    spawnSync('sh', [script], {
      env: {
        PATH: process.env.PATH,
        PULIZIA_GIORNI: giorni,
        ELIMINATI_GIORNI: eliminati,
        GALLUCCIO_ENV: '/non/esiste',
        ...extra,
      },
      encoding: 'utf8',
    });
  const unita = (file) => fs.readFileSync(path.join(infra, 'systemd', file), 'utf8');

  test.each(['abc', '90; drop table x', '-1', '7', '29'])(
    'rifiuta PULIZIA_GIORNI=%p prima di toccare il database',
    (giorni) => {
      const esito = lancia(giorni);
      expect(esito.status).not.toBe(0);
      expect(esito.stderr).toMatch(/PULIZIA_GIORNI/);
    },
  );

  test.each(['abc', '13', '-1', '0'])(
    "rifiuta ELIMINATI_GIORNI=%p: l'elenco deve durare almeno quanto i backup locali",
    (eliminati) => {
      const esito = lancia('90', eliminati);
      expect(esito.status).not.toBe(0);
      expect(esito.stderr).toMatch(/ELIMINATI_GIORNI/);
    },
  );

  test('ogni notte gestisce anche gli account inattivi (T2-13), con le eliminazioni sospendibili', () => {
    const testo = fs.readFileSync(script, 'utf8');
    expect(testo).toMatch(/from private\.gestisci_account_inattivi\(\$ELIMINA\) as a/);
    expect(testo).toMatch(/avvisi_in_ritardo/);
  });

  test('ogni notte toglie dal registro degli accessi dello staff le righe oltre i 24 mesi (T3-13)', () => {
    const testo = fs.readFileSync(script, 'utf8');
    expect(testo).toMatch(/select private\.pulisci_storico_staff\(\)/);
  });

  test('ogni notte toglie le schede dei clienti senza app oltre i 24 mesi (T2-12)', () => {
    const testo = fs.readFileSync(script, 'utf8');
    expect(testo).toMatch(/select private\.pulisci_clienti_senza_app\(\)/);
  });

  test('ogni notte toglie le voci del registro delle modifiche oltre i 24 mesi (T3-08)', () => {
    const testo = fs.readFileSync(script, 'utf8');
    expect(testo).toMatch(/select private\.pulisci_storico_appuntamenti\(\)/);
  });

  test('ogni notte toglie chiusure e periodi di orario finiti da più di 12 mesi (T3-02)', () => {
    const testo = fs.readFileSync(script, 'utf8');
    expect(testo).toMatch(/from private\.pulisci_chiusure_e_periodi\(\) as c/);
  });

  test('ogni notte toglie gli appuntamenti fissi finiti da più di 24 mesi o senza cliente (T3-07)', () => {
    const testo = fs.readFileSync(script, 'utf8');
    expect(testo).toMatch(/select private\.pulisci_serie\(\)/);
    expect(testo).toMatch(/select private\.pulisci_fedelta\(\)/);
  });

  test.each(['', 'forse', 'NO', 'true; drop table x'])(
    'rifiuta ACCOUNT_INATTIVI_ELIMINA=%p prima di toccare il database',
    (valore) => {
      const esito = lancia('90', '90', { ACCOUNT_INATTIVI_ELIMINA: valore });
      expect(esito.status).not.toBe(0);
      expect(esito.stderr).toMatch(/ACCOUNT_INATTIVI_ELIMINA/);
    },
  );

  test.each(['si', 'no'])('accetta ACCOUNT_INATTIVI_ELIMINA=%p', (valore) => {
    const esito = lancia('90', '90', { ACCOUNT_INATTIVI_ELIMINA: valore });
    expect(esito.stderr).toMatch(/File dei segreti non leggibile/);
  });

  test('il ripristino toglie gli avvisi di inattività: si ricreano con 30 giorni nuovi', () => {
    const testo = fs.readFileSync(path.join(infra, 'scripts', 'ripristina.sh'), 'utf8');
    expect(testo).toMatch(/delete from private\.avvisi_inattivita;/);
  });

  test('con un valore valido arriva al database (qui manca il file dei segreti)', () => {
    const esito = lancia('90');
    expect(esito.status).not.toBe(0);
    expect(esito.stderr).toMatch(/File dei segreti non leggibile/);
  });

  test('il servizio lancia lo script della repo installata in /opt/apps/galluccio', () => {
    expect(unita('galluccio-pulizia.service')).toMatch(
      /^ExecStart=\/bin\/sh \/opt\/apps\/galluccio\/infra\/scripts\/pulizia-registro\.sh$/m,
    );
  });

  test('il timer gira ogni notte e recupera le notti perse', () => {
    const timer = unita('galluccio-pulizia.timer');
    expect(timer).toMatch(/^OnCalendar=\*-\*-\* 03:30:00$/m);
    expect(timer).toMatch(/^Persistent=true$/m);
  });
});

// Gli script dei segreti girano sulla VPS (Linux): usano `sh`, i permessi POSIX dei file, l'utente
// del processo e `python3`. Su Windows non si possono provare e si saltano (report di prova della
// 0.2.0, P5); la CI, su Linux, li prova sempre.
const suPosix = process.platform === 'win32' ? describe.skip : describe;

suPosix('segreti del postino', () => {
  const { spawnSync } = require('node:child_process');
  const os = require('node:os');
  const script = path.join(infra, 'scripts/segreti-postino.sh');
  const prepara = (contenuto) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'segreti-postino-'));
    const env = path.join(dir, 'supabase.env');
    fs.writeFileSync(env, `SEGRETI_DIR=${dir}/segreti\n${contenuto}`, { mode: 0o600 });
    return { dir, env, file: (nome) => path.join(dir, 'segreti', nome) };
  };
  const lancia = (env) =>
    spawnSync('sh', [script, env], {
      env: { PATH: process.env.PATH, POSTINO_UID: String(process.getuid()) },
      encoding: 'utf8',
    });

  test('scrive i tre file in sola lettura e genera la password del ruolo se manca', () => {
    const { env, file } = prepara('SMTP_PASS="con spazio"\nEXPO_ACCESS_TOKEN=tok\n');
    const esito = lancia(env);
    expect(esito.status).toBe(0);
    const password = /^POSTINO_DB_PASSWORD=([0-9a-f]{64})$/m.exec(fs.readFileSync(env, 'utf8'));
    expect(password).not.toBeNull();
    expect(fs.statSync(env).mode & 0o777).toBe(0o600);
    expect(fs.readFileSync(file('postino-db'), 'utf8')).toBe(password[1]);
    expect(fs.readFileSync(file('smtp-password'), 'utf8')).toBe('con spazio');
    expect(fs.readFileSync(file('expo-token'), 'utf8')).toBe('tok');
    for (const nome of ['postino-db', 'smtp-password', 'expo-token'])
      expect(fs.statSync(file(nome)).mode & 0o777).toBe(0o400);
  });

  test('una seconda volta non cambia nulla; un valore nuovo riscrive solo il suo file', () => {
    const { env, file, dir } = prepara(
      'POSTINO_DB_PASSWORD=abc\nSMTP_PASS=s\nEXPO_ACCESS_TOKEN=t1\n',
    );
    expect(lancia(env).status).toBe(0);
    const prima = fs.statSync(file('postino-db')).ino;
    fs.appendFileSync(env, 'EXPO_ACCESS_TOKEN=t2\n');
    expect(lancia(env).status).toBe(0);
    expect(fs.statSync(file('postino-db')).ino).toBe(prima);
    expect(fs.readFileSync(file('expo-token'), 'utf8')).toBe('t2');
    expect(fs.readFileSync(env, 'utf8').match(/POSTINO_DB_PASSWORD/g)).toHaveLength(1);
    expect(fs.readdirSync(path.join(dir, 'segreti')).sort()).toEqual([
      'expo-token',
      'postino-db',
      'smtp-password',
    ]);
  });

  test('una riga vuota nel modello si riempie al suo posto', () => {
    const { env } = prepara('POSTINO_DB_PASSWORD=\nSMTP_PASS=s\n');
    expect(lancia(env).status).toBe(0);
    const testo = fs.readFileSync(env, 'utf8');
    expect(testo.match(/POSTINO_DB_PASSWORD/g)).toHaveLength(1);
    expect(testo).toMatch(/^POSTINO_DB_PASSWORD=[0-9a-f]{64}$/m);
  });

  test('senza file dei segreti si ferma', () => {
    const esito = lancia('/non/esiste');
    expect(esito.status).not.toBe(0);
    expect(esito.stderr).toMatch(/File dei segreti non leggibile/);
  });

  test('migrazioni.sh dà al ruolo postino solo il verificatore SCRAM, mai la password', () => {
    const testo = fs.readFileSync(path.join(infra, 'scripts/migrazioni.sh'), 'utf8');
    expect(testo).toMatch(/\*\[!A-Za-z0-9\]\*/);
    expect(testo).toMatch(/password '%s'.*"\$verificatore"/);
    expect(testo).not.toMatch(/password '%s'.*"\$password"/);
  });

  test('scram.py: verificatore SCRAM-SHA-256 corretto, con sale nuovo ogni volta', () => {
    const crypto = require('node:crypto');
    const calcola = (password) =>
      spawnSync('python3', ['-I', path.join(infra, 'scripts/scram.py')], {
        input: password,
        encoding: 'utf8',
      }).stdout.trim();
    const v = calcola('Abc123');
    const [, iter, sale, stored, server] = /^SCRAM-SHA-256\$(\d+):([^$]+)\$([^:]+):(.+)$/.exec(v);
    expect(iter).toBe('4096');
    // Stesso calcolo di Postgres (RFC 5802), rifatto con Node.
    const salata = crypto.pbkdf2Sync('Abc123', Buffer.from(sale, 'base64'), 4096, 32, 'sha256');
    const hmac = (k, t) => crypto.createHmac('sha256', k).update(t).digest();
    const client = hmac(salata, 'Client Key');
    expect(stored).toBe(crypto.createHash('sha256').update(client).digest('base64'));
    expect(server).toBe(hmac(salata, 'Server Key').toString('base64'));
    expect(calcola('Abc123')).not.toBe(v);
  });

  test('valore-env.sh legge come Compose: ultimo valore, senza virgolette né CR', () => {
    const { env } = prepara('A=uno\nA="due"\r\nB=\'tre\'\nC=x=y\n');
    const leggi = (nome) =>
      spawnSync(
        'sh',
        [
          '-c',
          `. "${path.join(infra, 'scripts/valore-env.sh')}"; valore_env "$1" "$2"`,
          'sh',
          env,
          nome,
        ],
        { encoding: 'utf8' },
      ).stdout;
    expect(leggi('A')).toBe('due');
    expect(leggi('B')).toBe('tre');
    expect(leggi('C')).toBe('x=y');
    expect(leggi('D')).toBe('');
  });
});
