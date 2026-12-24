// Un campo di testo deve restare in vista con la tastiera aperta (0.3.0-P19). Nel browser delle prove
// la tastiera non c'è, quindi si controlla il codice: chi mette un campo in una lista o in una
// `ScrollView` semplice viene fermato qui. I campi stanno in `SchermataModulo` o in un pannello.
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

const radice = join(__dirname, '..', '..');

/** Perché qui va bene lo stesso. */
const eccezioni: Record<string, string> = {
  'components/clienti/elenco-clienti.tsx': 'il campo è in cima alla lista, mai sotto la tastiera',
  'components/salone/nuova-chiusura.tsx': 'scorrono solo le pillole; i campi sono nel modulo',
  'components/catalogo/index.tsx': 'pagina di sviluppo',
};

const file = readdirSync(radice, { recursive: true, encoding: 'utf8' })
  .map((f) => f.split(sep).join('/'))
  .filter((f) => f.endsWith('.tsx') && !f.startsWith('__tests__/'));

const semplice = /<(Animated\.)?(ScrollView|FlatList|SectionList)\b/;
const campo = /<(Campo\w*|TextInput)\b/;
const aRischio = file.filter((f) => {
  const testo = readFileSync(join(radice, f), 'utf8');
  return semplice.test(testo) && campo.test(testo);
});

describe('campi e tastiera', () => {
  it('nessun campo in uno scorrevole che non segue la tastiera', () => {
    expect(aRischio.filter((f) => !(f in eccezioni))).toEqual([]);
  });

  it('le eccezioni servono ancora', () => {
    expect(Object.keys(eccezioni).filter((f) => !aRischio.includes(f))).toEqual([]);
  });
});
