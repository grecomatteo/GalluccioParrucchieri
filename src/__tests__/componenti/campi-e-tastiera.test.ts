// Un campo di testo deve restare in vista con la tastiera aperta (0.3.0-P19). Nel browser delle prove
// la tastiera non c'è, quindi si controlla il codice: chi mette un campo in una lista o in una
// `ScrollView` semplice viene fermato qui. I campi stanno in `SchermataModulo` o in un pannello.
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

import { stileCampo, tema } from '@/theme';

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

// 0.3.0-P20: su iPhone l'interlinea abbassa il testo di un campo a riga singola. Nel browser non si
// vede, quindi si controlla che ogni `TextInput` scritto a mano prenda lo stile da `stileCampo`.
describe('testo al centro dei campi', () => {
  /** Qui il testo del campo è trasparente: si vedono le caselle. */
  const senzaTesto = ['components/campo-codice/index.tsx'];

  it('ogni TextInput usa stileCampo', () => {
    const senzaStile = file.filter((f) => {
      const testo = readFileSync(join(radice, f), 'utf8');
      return /<TextInput\b/.test(testo) && !/\bstileCampo\(/.test(testo);
    });
    expect(senzaStile).toEqual(senzaTesto);
  });

  it('stileCampo toglie l interlinea e su iPhone stacca il cursore', () => {
    const { lineHeight, ...resto } = tema.testo.corpo.stile;
    expect(lineHeight).toBeDefined();
    expect(stileCampo('corpo')).toEqual({ ...resto, letterSpacing: expect.any(Number) });
  });
});

describe('campi e tastiera', () => {
  it('nessun campo in uno scorrevole che non segue la tastiera', () => {
    expect(aRischio.filter((f) => !(f in eccezioni))).toEqual([]);
  });

  it('le eccezioni servono ancora', () => {
    expect(Object.keys(eccezioni).filter((f) => !aRischio.includes(f))).toEqual([]);
  });
});
