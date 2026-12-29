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

  // Senza questi testi Auth manda i suoi, con un collegamento e senza codice: nessuno si registra.
  test('email di Auth: ogni testo di config.jsonc ha oggetto e file, dati dal gateway interno', () => {
    const progetto = path.join(infra, '..');
    const { email } = YAML.parse(
      fs
        .readFileSync(path.join(progetto, 'supabase/config.jsonc'), 'utf8')
        .replace(/^\s*\/\/.*$/gm, ''),
    ).auth;
    const attesi = {};
    const file = [];
    const aggiungi = (tipo, testo) => {
      const nome = path.basename(testo.content_path);
      file.push(nome);
      attesi[`GOTRUE_MAILER_TEMPLATES_${tipo}`] = `http://api-gw:8088/${nome}`;
      attesi[`GOTRUE_MAILER_SUBJECTS_${tipo}`] = testo.subject;
    };
    for (const [nome, t] of Object.entries(email.template)) aggiungi(nome.toUpperCase(), t);
    for (const [nome, t] of Object.entries(email.notification))
      aggiungi(`${nome.toUpperCase()}_NOTIFICATION`, t);
    const auth = compose.services.auth;
    const messi = Object.fromEntries(
      Object.entries(auth.environment).filter(([k]) =>
        /^GOTRUE_MAILER_(TEMPLATES|SUBJECTS)_/.test(k),
      ),
    );
    expect(messi).toEqual(attesi);
    // Senza, i resti degli accessi restano per sempre, anche di chi si è eliminato.
    expect(auth.environment.GOTRUE_DB_CLEANUP_ENABLED).toBe('true');
    // Auth parte quando il gateway che li serve risponde già.
    expect(auth.depends_on['api-gw'].condition).toBe('service_healthy');

    const gateway = leggi('supabase/api/envoy/lds.template.yaml').resources;
    const testi = gateway.find((r) => r.name === 'testi_email');
    expect(testi.address.socket_address.port_value).toBe(8088);
    const { routes } = testi.filter_chains[0].filters[0].typed_config.route_config.virtual_hosts[0];
    expect(routes.map((r) => r.match.path).sort()).toEqual(file.map((f) => `/${f}`).sort());
    for (const r of routes) {
      expect(r.direct_response.body.filename).toBe(`/etc/envoy/email${r.match.path}`);
      // Envoy non parte se una risposta diretta supera i 4096 byte.
      const peso = fs.statSync(path.join(progetto, 'supabase/templates', r.match.path)).size;
      expect(peso).toBeLessThanOrEqual(4096);
    }
    expect(compose.services['api-gw'].volumes).toContain(
      '../supabase/templates:/etc/envoy/email:ro',
    );
    // Il tunnel porta fuori solo l'API, mai questa porta.
    expect(JSON.stringify(leggi('cloudflared/config.yml'))).not.toContain('8088');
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
      if (/PASSWORD|TOKEN|CHIAVE/.test(nome)) expect(nome).toMatch(/_FILE$/);
      expect(String(valore)).not.toMatch(
        /SMTP_PASS|POSTINO_DB_PASSWORD|EXPO_ACCESS_TOKEN|APPLE_CHIAVE|APPLE_SECRET/,
      );
    }
  });

  test('il secondo fattore si può attivare: senza, lo staff resterebbe fuori con l’obbligo acceso', () => {
    expect(compose.services.auth.environment).toMatchObject({
      GOTRUE_MFA_TOTP_ENROLL_ENABLED: 'true',
      GOTRUE_MFA_TOTP_VERIFY_ENABLED: 'true',
      GOTRUE_MAILER_NOTIFICATIONS_MFA_FACTOR_ENROLLED_ENABLED: 'true',
      GOTRUE_MAILER_NOTIFICATIONS_MFA_FACTOR_UNENROLLED_ENABLED: 'true',
      GOTRUE_HOOK_MFA_VERIFICATION_ATTEMPT_ENABLED: 'true',
      GOTRUE_HOOK_MFA_VERIFICATION_ATTEMPT_URI:
        'pg-functions://postgres/private/tentativo_secondo_fattore',
    });
  });

  test('Auth usa l indirizzo vero del cliente per i limiti', () => {
    expect(compose.services.auth.environment.GOTRUE_RATE_LIMIT_HEADER).toBe('CF-Connecting-IP');
  });

  // Al livello normale Auth scrive email e indirizzo IP di ogni accesso, Storage l'indirizzo IP di
  // chi apre una foto: resterebbero nei registri di Docker anche dopo l'eliminazione dell'account.
  // Auth a "error" non basta: se la posta è ferma la riga del guasto ha ancora l'email.
  test('i registri dei container non tengono email e indirizzi IP dei clienti', () => {
    expect(compose.services.auth.environment.GOTRUE_LOG_LEVEL).toBe('fatal');
    expect(compose.services.storage.environment.LOG_LEVEL).toBe('error');
    expect(compose.services.rest.environment.PGRST_LOG_LEVEL).toBe('crit');
    expect(compose.services.db.command).toContain('log_min_messages=fatal');
  });

  test('il registro degli accessi resta nel database, dove ha una scadenza', () => {
    expect(compose.services.auth.environment).not.toHaveProperty(
      'GOTRUE_AUDIT_LOG_DISABLE_POSTGRES',
    );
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

  test('ogni notte toglie le registrazioni mai confermate (0107), con le eliminazioni sospendibili', () => {
    const testo = fs.readFileSync(script, 'utf8');
    expect(testo).toMatch(
      /if \[ "\$ELIMINA" = true \]; then\n[^\n]+\n[^\n]+select private\.togli_account_mai_confermati\(\)/,
    );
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
    expect(testo).toMatch(/select private\.togli_registrazioni_scadute\(\)/);
  });

  test('ogni notte toglie gli avvisi ricevuti da più di 90 giorni (tappa 5)', () => {
    const testo = fs.readFileSync(script, 'utf8');
    expect(testo).toMatch(/select private\.pulisci_avvisi_ricevuti\(\)/);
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

// Un backup si carica solo sullo schema da cui viene (revisione R2 della tappa 4): gli script veri con
// un `compose.sh` finto, che risponde come il database e annota quello che gli arriva.
suPosix('schema del backup e del database', () => {
  const { spawnSync } = require('node:child_process');
  const os = require('node:os');
  const zlib = require('node:zlib');
  const PRIMA = ['20261215165000', '20261215170000'];
  const PRIMA_0_4 = [...PRIMA, '20261223220815'];
  const cartelle = [];
  afterAll(() => cartelle.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

  const prepara = (applicate) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'schema-backup-'));
    cartelle.push(dir);
    const scripts = path.join(dir, 'infra/scripts');
    const migrazioni = path.join(dir, 'supabase/migrations');
    fs.mkdirSync(scripts, { recursive: true });
    fs.mkdirSync(migrazioni, { recursive: true });
    for (const nome of ['ripristina.sh', 'migrazioni.sh', 'backup.sh'])
      fs.copyFileSync(path.join(infra, 'scripts', nome), path.join(scripts, nome));
    for (const [i, versione] of PRIMA_0_4.entries())
      fs.writeFileSync(path.join(migrazioni, `${versione}_${i}.sql`), `-- file ${versione}\n`);
    fs.writeFileSync(path.join(dir, 'applicate'), applicate.map((v) => `${v}\n`).join(''));
    fs.writeFileSync(
      path.join(scripts, 'compose.sh'),
      `case "$*" in
  *"select version from supabase_migrations"*) cat "${dir}/applicate" ;;
  *"count(*) from auth.users"* | *"count(*) from pg_roles"*) echo 0 ;;
  *pg_dump*) echo "-- PostgreSQL database dump complete" ;;
  *"-czf"*) printf '' | gzip -c ;;
  *"--single-transaction"*) cat >> "${dir}/caricato"; echo "RIAPPLICATE=0" ;;
esac
`,
    );
    const copia = path.join(dir, 'backup/20261224T000000Z');
    fs.mkdirSync(copia, { recursive: true });
    fs.writeFileSync(
      path.join(copia, 'dati.sql.gz'),
      zlib.gzipSync('-- PostgreSQL database dump complete\n'),
    );
    return {
      dir,
      copia,
      elenco: (versioni) =>
        fs.writeFileSync(
          path.join(copia, 'migrazioni.txt'),
          versioni.map((v) => `${v}\n`).join(''),
        ),
      lancia: (nome, ...argomenti) =>
        spawnSync('sh', [path.join(scripts, nome), ...argomenti], {
          env: { PATH: process.env.PATH },
          encoding: 'utf8',
        }),
      caricato: () =>
        fs.existsSync(path.join(dir, 'caricato'))
          ? fs.readFileSync(path.join(dir, 'caricato'), 'utf8')
          : '',
    };
  };

  test('stesse migrazioni: carica', () => {
    const p = prepara(PRIMA_0_4);
    p.elenco(PRIMA_0_4);
    const esito = p.lancia('ripristina.sh', p.copia);
    expect(esito.stderr).not.toMatch(/Schema diverso|senza migrazioni\.txt/);
    expect(esito.status).toBe(0);
    expect(p.caricato()).toMatch(/dump complete/);
  });

  test.each([
    ['più nuovo', PRIMA_0_4, PRIMA],
    ['più vecchio', PRIMA, PRIMA_0_4],
    ['con una migrazione in mezzo che manca', PRIMA_0_4, [PRIMA_0_4[0], PRIMA_0_4[2]]],
  ])('database %s: si ferma, non carica niente e dice come fare', (_caso, qui, la) => {
    const p = prepara(qui);
    p.elenco(la);
    const esito = p.lancia('ripristina.sh', p.copia);
    expect(esito.status).toBe(1);
    expect(esito.stderr).toMatch(/Schema diverso/);
    expect(esito.stderr).toContain(`migrazioni.sh --fino-a ${la.at(-1)}`);
    expect(p.caricato()).toBe('');
  });

  test('backup senza elenco (0.3.0 o prima): si ferma sullo schema della 0.4.0, avvisa su quello vecchio', () => {
    const nuovo = prepara(PRIMA_0_4);
    const rifiutato = nuovo.lancia('ripristina.sh', nuovo.copia);
    expect(rifiutato.status).toBe(1);
    expect(rifiutato.stderr).toMatch(/senza migrazioni\.txt/);
    expect(nuovo.caricato()).toBe('');

    const vecchio = prepara(PRIMA);
    const accettato = vecchio.lancia('ripristina.sh', vecchio.copia);
    expect(accettato.status).toBe(0);
    expect(accettato.stderr).toMatch(/Attenzione: backup senza migrazioni\.txt/);
  });

  test('il backup salva le migrazioni applicate, e senza elenco non riesce', () => {
    const p = prepara(PRIMA_0_4);
    const base = path.join(p.dir, 'nuovi');
    expect(p.lancia('backup.sh', base).status).toBe(0);
    const [cartella] = fs.readdirSync(base);
    expect(fs.readFileSync(path.join(base, cartella, 'migrazioni.txt'), 'utf8')).toBe(
      PRIMA_0_4.map((v) => `${v}\n`).join(''),
    );
    const vuoto = prepara([]).lancia('backup.sh', path.join(p.dir, 'altri'));
    expect(vuoto.status).toBe(1);
    expect(vuoto.stderr).toMatch(/elenco delle migrazioni vuoto/);
  });

  test('migrazioni.sh --fino-a si ferma dopo quella indicata, anche con --prova', () => {
    const p = prepara([PRIMA[0]]);
    const prova = p.lancia('migrazioni.sh', '--prova', '--fino-a', PRIMA[1]);
    expect(prova.stdout).toContain(`da applicare: ${PRIMA[1]}`);
    expect(prova.stdout).not.toContain(PRIMA_0_4[2]);
    expect(p.caricato()).toBe('');
    expect(p.lancia('migrazioni.sh', '--fino-a', PRIMA[1]).status).toBe(0);
    expect(p.caricato()).toContain(`-- file ${PRIMA[1]}`);
    expect(p.caricato()).not.toContain(PRIMA_0_4[2]);
  });

  test.each([
    [['--fino-a'], /Uso:/],
    [['--fino-a', '0053'], /Uso:/],
    [['--fino-a', '20990101000000'], /Nessuna migrazione 20990101000000/],
    [['--provaa'], /Uso:/],
  ])('migrazioni.sh %j: rifiuta prima di toccare il database', (argomenti, messaggio) => {
    const p = prepara([]);
    const esito = p.lancia('migrazioni.sh', ...argomenti);
    expect(esito.status).toBe(1);
    expect(esito.stderr).toMatch(messaggio);
    expect(p.caricato()).toBe('');
  });
});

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

  test('scrive i file in sola lettura e genera la password del ruolo e la chiave di Apple se mancano', () => {
    const { env, file } = prepara(
      'SMTP_PASS="con spazio"\nEXPO_ACCESS_TOKEN=tok\nAPPLE_CHIAVE_P8=LS0t+/=\n',
    );
    const esito = lancia(env);
    expect(esito.status).toBe(0);
    const password = /^POSTINO_DB_PASSWORD=([0-9a-f]{64})$/m.exec(fs.readFileSync(env, 'utf8'));
    expect(password).not.toBeNull();
    expect(fs.statSync(env).mode & 0o777).toBe(0o600);
    expect(fs.readFileSync(file('postino-db'), 'utf8')).toBe(password[1]);
    expect(fs.readFileSync(file('smtp-password'), 'utf8')).toBe('con spazio');
    expect(fs.readFileSync(file('expo-token'), 'utf8')).toBe('tok');
    const cifratura = /^APPLE_CHIAVE_CIFRATURA=([0-9a-f]{64})$/m.exec(fs.readFileSync(env, 'utf8'));
    expect(cifratura[1]).not.toBe(password[1]);
    expect(fs.readFileSync(file('apple-cifratura'), 'utf8')).toBe(cifratura[1]);
    expect(fs.readFileSync(file('apple-p8'), 'utf8')).toBe('LS0t+/=');
    expect(esito.stderr).not.toContain(cifratura[1]);
    for (const nome of ['postino-db', 'smtp-password', 'expo-token', 'apple-p8', 'apple-cifratura'])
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
    expect(fs.readFileSync(env, 'utf8').match(/APPLE_CHIAVE_CIFRATURA/g)).toHaveLength(1);
    expect(fs.readdirSync(path.join(dir, 'segreti')).sort()).toEqual([
      'apple-cifratura',
      'apple-p8',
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
