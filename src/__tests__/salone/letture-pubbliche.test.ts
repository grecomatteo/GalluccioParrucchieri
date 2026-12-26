// Le letture dirette che fa chi non è entrato devono essere anche in scripts/letture-pubbliche.json: la
// prova di robustezza le ripete contro l'API vera. Cambiando quel file la CI fa girare anche il
// database, che per una PR della sola app salterebbe.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import letture from '../../../scripts/letture-pubbliche.json';

it('sono le stesse del codice', () => {
  const cartella = join(__dirname, '../../lib/salone');
  const codice = readdirSync(cartella)
    .filter((f) => f.endsWith('.ts'))
    .flatMap((f) => [
      ...readFileSync(join(cartella, f), 'utf8').matchAll(
        /\.from\('(\w+)'\)\s*\.select\(\s*'([^']+)'/g,
      ),
    ])
    .map(([, tabella, colonne]) => ({ tabella, colonne: colonne?.replace(/\s/g, '') }))
    // Gli appuntamenti li legge solo chi è entrato.
    .filter((l) => l.tabella !== 'appuntamenti')
    .sort((a, b) => String(a.tabella).localeCompare(String(b.tabella)));
  expect(codice).toEqual(letture);
});
