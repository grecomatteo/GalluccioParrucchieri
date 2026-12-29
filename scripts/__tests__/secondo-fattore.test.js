// Il comando del server per il secondo fattore dello staff (infra/scripts/secondo-fattore.sh,
// migrazione 0103). Lo script gira davvero con un `docker` finto nel PATH, che scrive cosa
// riceverebbe psql.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const script = path.join(__dirname, '../../infra/scripts/secondo-fattore.sh');
// Gli script di infra/ girano sulla VPS (Linux): su Windows si saltano, la CI li prova sempre.
const suPosix = process.platform === 'win32' ? describe.skip : describe;

suPosix('secondo-fattore.sh', () => {
  let dir;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secondo-fattore-'));
    fs.mkdirSync(path.join(dir, 'segreti'), { mode: 0o700 });
    fs.writeFileSync(
      path.join(dir, 'env'),
      `SEGRETI_DIR=${path.join(dir, 'segreti')}\nPOSTINO_DB_PASSWORD=a\nAPPLE_CHIAVE_CIFRATURA=${'0'.repeat(64)}\n`,
      {
        mode: 0o600,
      },
    );
    fs.writeFileSync(
      path.join(dir, 'docker'),
      `#!/bin/sh\nfor a in "$@"; do printf '%s\\n' "$a"; done > "${dir}/argomenti"\n` +
        `cat > "${dir}/sql"\n[ -z "$FINTO_ERRORE" ] || { echo "$FINTO_ERRORE" >&2; exit 3; }\n` +
        `echo "risposta del database"\n`,
      { mode: 0o755 },
    );
    // Sul server lo script gira da root e dà i segreti all'utente del postino; in CI non si può.
    fs.writeFileSync(path.join(dir, 'chown'), '#!/bin/sh\n', { mode: 0o755 });
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const lancia = (argomenti, extra = {}) =>
    spawnSync('sh', [script, ...argomenti], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        GALLUCCIO_ENV: path.join(dir, 'env'),
        ...extra,
      },
    });
  const letto = (nome) => {
    const file = path.join(dir, nome);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  };

  test.each([
    ['stato', 'private.stato_secondo_fattore()'],
    ['accendi', 'private.imposta_secondo_fattore(true)'],
    ['accendi anche-se-manca', 'private.imposta_secondo_fattore(true, true)'],
    ['spegni', 'private.imposta_secondo_fattore(false)'],
  ])('%s chiama %s e mostra la risposta', (comando, funzione) => {
    const esito = lancia(comando.split(' '));
    expect(esito.stderr).toBe('');
    expect(esito.status).toBe(0);
    expect(letto('sql')).toContain(`from ${funzione} s;`);
    expect(esito.stdout).toContain('risposta del database');
  });

  test('azzera: l’email passa come variabile di psql, mai dentro l’SQL', () => {
    const email = "o'neil');drop table x;--@example.com";
    const esito = lancia(['azzera', email]);
    expect(esito.status).toBe(0);
    expect(letto('sql')).toBe("select private.azzera_secondo_fattore_dal_server(:'email');\n");
    expect(letto('argomenti').split('\n')).toContain(`email=${email}`);
    expect(esito.stdout).toContain('Password dimenticata');
  });

  test.each([
    ['blocca', 'true', 'Bloccato'],
    ['sblocca', 'false', 'Sbloccato'],
  ])('%s passa %s, e l’email come variabile', (comando, valore, risposta) => {
    const esito = lancia([comando, 'a@example.com']);
    expect(esito.status).toBe(0);
    expect(letto('sql')).toBe(`select private.blocca_accesso_dal_server(:'email', ${valore});\n`);
    expect(letto('argomenti').split('\n')).toContain('email=a@example.com');
    expect(esito.stdout).toContain(risposta);
    expect(lancia([comando, 'a@example.com'], { FINTO_ERRORE: 'ERROR: no' }).stdout).toBe('');
  });

  test('se il database rifiuta, esce con errore e non dice di aver azzerato', () => {
    const esito = lancia(['azzera', 'a@example.com'], { FINTO_ERRORE: 'ERROR: non lavora' });
    expect(esito.status).not.toBe(0);
    expect(esito.stderr).toContain('non lavora');
    expect(esito.stdout).not.toContain('Azzerato');
  });

  test.each([
    [[]],
    [['boh']],
    [['azzera']],
    [['azzera', '']],
    [['blocca']],
    [['sblocca', 'marco']],
    [['spegni', 'anche-se-manca']],
    [['azzera', 'marco']],
    [['accendi', 'marco@example.com']],
    [['azzera', 'a@example.com', 'b@example.com']],
  ])('argomenti sbagliati %j: si ferma prima del database', (argomenti) => {
    const esito = lancia(argomenti);
    expect(esito.status).toBe(1);
    expect(esito.stderr).not.toBe('');
    expect(letto('sql')).toBeNull();
  });
});
