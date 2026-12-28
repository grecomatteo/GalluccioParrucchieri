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

  const riserva = ci.jobs['schermate-riserva'];
  const azione = YAML.parse(
    fs.readFileSync(path.join(cartella, '../actions/schermate/action.yml'), 'utf8'),
  );
  const usaAzione = (job) => passi(job).find((p) => p.uses === './.github/actions/schermate');

  it('il totale dei gruppi viene dalla matrice, non da un numero scritto a mano', () => {
    const comando = passi(azione.runs).find((p) => /npm run schermate/.test(p.run ?? ''));
    expect(comando.run).toContain('--gruppo "$GRUPPO"');
    expect(comando.env.GRUPPO).toBe('${{ inputs.gruppo }}/${{ inputs.gruppi }}');
    for (const job of [schermate, riserva]) {
      expect(usaAzione(job).with).toMatchObject({
        gruppo: '${{ matrix.gruppo }}',
        gruppi: '${{ strategy.job-total }}',
      });
      expect(job.strategy['fail-fast']).toBe(false);
    }
  });

  // Un gruppo non provato perché la macchina era troppo lenta non deve mai sembrare passato.
  it('ogni gruppo può passare alla macchina di riserva, e nessuno si perde', () => {
    expect(riserva.strategy.matrix.gruppo).toEqual(gruppi);
    expect(Object.keys(schermate.outputs)).toEqual(gruppi.map((n) => `lenta_${n}`));
    for (const [nome, valore] of Object.entries(schermate.outputs))
      expect(valore).toBe(`\${{ steps.gruppo.outputs.${nome} }}`);
    expect(usaAzione(riserva).if).toBe(
      "needs.schermate.outputs[format('lenta_{0}', matrix.gruppo)] != 'false'",
    );
    expect(usaAzione(riserva).with['passa-se-lenta']).toBeUndefined();
    expect(azione.inputs['passa-se-lenta'].default).toBe('false');
  });

  it('più gruppi che dispositivi lascerebbero macchine vuote', () => {
    const { dispositivi } = require('../dispositivi');
    expect(gruppi.length).toBeLessThanOrEqual(dispositivi.length);
  });
});

describe('CI ok, lo script con gli esiti dei job', () => {
  const { spawnSync } = require('node:child_process');
  const script = passi(ciOk)[0].run;
  const esito = (valori) =>
    spawnSync('bash', ['-e', '-c', script], {
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        RESULTS: 'success skipped',
        VERIFY: 'success',
        LIGHT: 'skipped',
        CODE: 'true',
        SERVE_SCHERMATE: 'true',
        SERVE_DATABASE: 'false',
        SERVE_POSTINO: 'false',
        ESITO_ASPETTO: 'success',
        ESITO_SCHERMATE: 'success',
        ESITO_RISERVA: 'skipped',
        GRUPPI: '3',
        GRUPPI_LENTI: 'false false false',
        ...valori,
      },
    }).status;

  it('passa con ogni gruppo di schermate provato, e la riserva saltata', () => {
    expect(esito({})).toBe(0);
  });

  it.each(['true false false', 'false true false', 'false false true'])(
    'gruppi lenti "%s": vuole la macchina di riserva passata davvero',
    (GRUPPI_LENTI) => {
      expect(esito({ GRUPPI_LENTI })).toBe(1);
      expect(esito({ GRUPPI_LENTI, ESITO_RISERVA: 'success' })).toBe(0);
    },
  );

  it.each(['', 'false false', 'false false vero'])('gruppi lenti "%s": manca un esito', (g) => {
    expect(esito({ GRUPPI_LENTI: g })).toBe(1);
  });

  it('si aspetta un esito per ogni gruppo della matrice', () => {
    expect(passi(ciOk)[0].env.GRUPPI).toBe(ci.jobs.schermate.strategy.matrix.gruppo.length);
  });

  it('schermate che dovevano girare e sono saltate: rosso', () => {
    expect(esito({ ESITO_SCHERMATE: 'skipped' })).toBe(1);
  });
});

describe('sicurezza dei workflow', () => {
  const azioni = path.join(cartella, '../actions');
  const file = [
    ...fs.readdirSync(cartella).filter((f) => /\.ya?ml$/.test(f)),
    ...fs.readdirSync(azioni).map((nome) => `../actions/${nome}/action.yml`),
  ];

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
  // Le porte del Supabase locale si riservano prima di avviarlo, in ogni job che lo usa.
  it('ogni job che avvia Supabase riserva prima le sue porte', () => {
    const conSupabase = jobs.filter(([, job]) =>
      passi(job).some((p) => /supabase\.js start/.test(p.run ?? '')),
    );
    expect(conSupabase.length).toBeGreaterThan(0);
    for (const [, job] of conSupabase) {
      const comandi = passi(job).map((p) => p.run ?? '');
      const riserva = comandi.indexOf('node scripts/riserva-porte.js');
      expect(riserva).toBeGreaterThanOrEqual(0);
      expect(riserva).toBeLessThan(comandi.findIndex((c) => /supabase\.js start/.test(c)));
    }
  });
});
