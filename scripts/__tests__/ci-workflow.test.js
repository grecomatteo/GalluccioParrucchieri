// Regole della CI (.github/workflows/ci.yml) che proteggono il merge: un job dimenticato in
// "CI ok", un job saltato senza controllo o un gruppo di schermate perso farebbero passare una PR
// senza tutti i controlli. Perché esistono: docs/guida/controlli-automatici.md.
const fs = require('node:fs');
const path = require('node:path');
const YAML = require('yaml');

const cartella = path.join(__dirname, '../../.github/workflows');
const leggi = (file) => YAML.parse(fs.readFileSync(path.join(cartella, file), 'utf8'));
const ci = leggi('ci.yml');
const jobs = Object.entries(ci.jobs);
const ciOk = ci.jobs['ci-ok'];
const testoCiOk = JSON.stringify(ciOk);
const passi = (job) => job.steps ?? [];

describe('CI ok, il controllo obbligatorio del ruleset', () => {
  it('aspetta ogni altro job: un job fuori da needs non fermerebbe mai il merge', () => {
    const altri = jobs.map(([id]) => id).filter((id) => id !== 'ci-ok');
    expect([...ciOk.needs].sort()).toEqual(altri.sort());
  });

  it('gira sempre, anche quando un job fallisce o viene annullato', () => {
    expect(ciOk.if).toBe('always()');
  });

  // Un job che salta per i percorsi cambiati (scripts/ci-changes.js) GitHub lo conta come
  // superato: CI ok deve confrontare cosa serviva con cosa è passato davvero.
  it.each(
    jobs.filter(([, job]) => /needs\.changes\.outputs\.(schermate|database|postino)/.test(job.if)),
  )('%s: il suo esito è controllato da CI ok', (id, job) => {
    expect(testoCiOk).toContain(`needs.${id}.result`);
    const uscita = job.if.match(/needs\.changes\.outputs\.(schermate|database|postino)/)[1];
    expect(testoCiOk).toContain(`needs.changes.outputs.${uscita}`);
  });
});

describe('schermate divise tra più macchine', () => {
  const schermate = ci.jobs.schermate;
  const gruppi = schermate.strategy.matrix.gruppo;

  it('gruppi numerati da 1 senza buchi: nessun dispositivo resta fuori', () => {
    expect(gruppi).toEqual(Array.from({ length: gruppi.length }, (_, i) => i + 1));
  });

  it('il totale dei gruppi viene dalla matrice, non da un numero scritto a mano', () => {
    const comando = passi(schermate).find((p) => /npm run schermate/.test(p.run ?? '')).run;
    expect(comando).toContain('--gruppo ${{ matrix.gruppo }}/${{ strategy.job-total }}');
    expect(schermate.strategy['fail-fast']).toBe(false);
  });

  it('più gruppi che dispositivi lascerebbero macchine vuote', () => {
    const { dispositivi } = require('../dispositivi');
    expect(gruppi.length).toBeLessThanOrEqual(dispositivi.length);
  });
});

describe('sicurezza dei workflow', () => {
  const file = fs.readdirSync(cartella).filter((f) => /\.ya?ml$/.test(f));

  it.each(file)('%s: azioni di terzi bloccate su un commit preciso', (nome) => {
    const testo = fs.readFileSync(path.join(cartella, nome), 'utf8');
    for (const [, azione] of testo.matchAll(/uses:\s*([^\s#]+)/g)) {
      if (azione.startsWith('./')) continue;
      expect(azione).toMatch(/@[0-9a-f]{40}$/);
    }
  });

  it.each(file)('%s: niente eventi che danno segreti al codice di una PR', (nome) => {
    const testo = fs.readFileSync(path.join(cartella, nome), 'utf8');
    expect(testo).not.toMatch(/pull_request_target|workflow_run/);
  });

  it('permessi di sola lettura per tutta la CI', () => {
    expect(ci.permissions).toEqual({ contents: 'read' });
    for (const [, job] of jobs) {
      for (const [, livello] of Object.entries(job.permissions ?? {})) expect(livello).toBe('read');
    }
  });
});
