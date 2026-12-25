// Una `Testata` dentro un modulo sta alla stessa altezza delle altre pagine solo con `conTestata`.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = join(__dirname, '..', '..');
const file = ['app', 'components']
  .flatMap((c) =>
    readdirSync(join(src, c), { recursive: true, encoding: 'utf8' }).map((f) => join(c, f)),
  )
  .filter((f) => f.endsWith('.tsx'))
  .map((nome) => ({ nome, testo: readFileSync(join(src, nome), 'utf8') }))
  .filter(({ testo }) => testo.includes('<Testata') && testo.includes('<SchermataModulo'));

it('ogni modulo con la Testata lo dice', () => {
  expect(file.length).toBeGreaterThan(5);
  const senza = file.filter(({ testo }) => /<SchermataModulo(?!\s+conTestata)/.test(testo));
  expect(senza.map(({ nome }) => nome)).toEqual([]);
});
