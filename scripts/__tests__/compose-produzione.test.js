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

  test('escono verso internet solo Auth, cloudflared e Studio (a richiesta)', () => {
    const esterne = Object.entries(compose.networks)
      .filter(([, rete]) => !rete?.internal)
      .map(([nome]) => nome);
    const escono = servizi
      .filter(([, s]) => {
        const reti = Array.isArray(s.networks) ? s.networks : Object.keys(s.networks);
        return reti.some((r) => esterne.includes(r));
      })
      .map(([nome]) => nome);
    expect(escono.sort()).toEqual(['auth', 'cloudflared', 'studio']);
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
  const lancia = (giorni, eliminati = '90') =>
    spawnSync('sh', [script], {
      env: {
        PATH: process.env.PATH,
        PULIZIA_GIORNI: giorni,
        ELIMINATI_GIORNI: eliminati,
        GALLUCCIO_ENV: '/non/esiste',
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
