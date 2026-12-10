// Prova le regole del design system (scripts/eslint-design.js) su file di esempio.
const { readdirSync, readFileSync, statSync } = require('node:fs');
const { join, relative } = require('node:path');
const { ESLint } = require('eslint');

const radice = join(__dirname, '..', '..');
// Configurazione passata già caricata: in Jest ESLint non può importare il file da solo.
const eslint = new ESLint({
  cwd: radice,
  overrideConfigFile: true,
  overrideConfig: require('../../eslint.config.js'),
});

async function errori(codice, file = 'src/components/esempio/esempio.tsx') {
  const [risultato] = await eslint.lintText(codice, { filePath: join(radice, file) });
  return risultato.messages
    .filter((m) => ['no-restricted-syntax', 'no-restricted-imports'].includes(m.ruleId))
    .map((m) => m.message);
}

describe('regole del design system', () => {
  it.each([
    ["const a = { color: '#EBB526' };", 'Colore scritto a mano'],
    ["const a = { color: '#fff' };", 'Colore scritto a mano'],
    ["const a = { backgroundColor: 'rgba(0,0,0,0.5)' };", 'Colore scritto a mano'],
    ['const a = { color: `rgb(1,2,3)` };', 'Colore scritto a mano'],
    [
      "const a = { fontFamily: 'Barlow' };",
      'Font, misura o interlinea del testo scritti a mano (usa propsTesto)',
    ],
    [
      'const a = { fontSize: 16 };',
      'Font, misura o interlinea del testo scritti a mano (usa propsTesto)',
    ],
    [
      'const a = { lineHeight: 20 };',
      'Font, misura o interlinea del testo scritti a mano (usa propsTesto)',
    ],
    ['const a = { padding: 16 };', 'Spazio scritto a mano'],
    ['const a = { marginHorizontal: 20 };', 'Spazio scritto a mano'],
    ['const a = { marginTop: -8 };', 'Spazio scritto a mano'],
    ['const a = { gap: 12 };', 'Spazio scritto a mano'],
    ['const a = { borderRadius: 14 };', 'Raggio scritto a mano'],
    ['const a = { borderTopLeftRadius: 28 };', 'Raggio scritto a mano'],
    ['const a = { duration: 250 };', 'Durata scritta a mano'],
    ['const a = { delay: 100 };', 'Durata scritta a mano'],
    ['const a = { opacity: 0.4 };', 'Opacità scritta a mano'],
    ['const a = { opacity: .85 };', 'Opacità scritta a mano'],
    ['const a = { opacity: premuto ? 0.6 : 1 };', 'Opacità scritta a mano'],
    [
      'const a = <View accessibilityState={{ checked: true }} />;',
      'accessibilityState non arriva al sito',
    ],
    [
      "import { House } from 'phosphor-react-native';",
      'Le icone passano dal componente Icona (src/components/icona/)',
    ],
    [
      "import { HouseIcon } from 'phosphor-react-native/src/icons/House';",
      'Le icone passano dal componente Icona (src/components/icona/)',
    ],
  ])('segnala %s', async (codice, atteso) => {
    expect(await errori(codice)).toContainEqual(expect.stringContaining(atteso));
  });

  it.each([
    "import { tema } from '@/theme'; const a = { color: tema.colori.oro, padding: tema.spazio.m };",
    "import { tema } from '@/theme'; const a = { borderRadius: tema.raggio.card, gap: tema.spazio.s };",
    'const a = { padding: 0, margin: 0, borderRadius: 0 };',
    'const a = { flex: 1, opacity: 1, width: 44 };',
    'const a = { opacity: 0 };',
    "import { tema } from '@/theme'; const a = { opacity: tema.opacita.disattivato };",
    "const titolo = 'Cosa facciamo?';",
    "const id = '#ancora-della-pagina';",
    'const { fontSize, lineHeight } = stile;',
    'const a = <View aria-checked aria-busy={false} />;',
  ])('lascia passare %s', async (codice) => {
    expect(await errori(codice)).toEqual([]);
  });

  it('nel tema i valori a mano sono ammessi', async () => {
    expect(
      await errori("const a = { color: '#EBB526', fontSize: 16 };", 'src/theme/esempio.ts'),
    ).toEqual([]);
  });

  it('nei test i valori a mano sono ammessi', async () => {
    expect(
      await errori("expect(x).toBe('#EBB526');", 'src/__tests__/tema/esempio.test.ts'),
    ).toEqual([]);
  });

  it('il componente Icona può importare le icone', async () => {
    expect(
      await errori(
        "import { HouseIcon } from 'phosphor-react-native/src/icons/House';",
        'src/components/icona/icona.tsx',
      ),
    ).toEqual([]);
  });

  it('una riga esclusa con il motivo passa', async () => {
    const codice =
      "// eslint-disable-next-line no-restricted-syntax -- colori ufficiali del marchio Google\nconst a = { fill: '#4285F4' };";
    expect(await errori(codice)).toEqual([]);
  });
});

describe('eccezioni', () => {
  function fileSorgente(cartella) {
    return readdirSync(cartella).flatMap((nome) => {
      const percorso = join(cartella, nome);
      if (statSync(percorso).isDirectory()) return fileSorgente(percorso);
      return /\.(ts|tsx|js|jsx)$/.test(nome) ? [percorso] : [];
    });
  }

  it('ogni eslint-disable in src/ dice il motivo dopo "--"', () => {
    const senzaMotivo = fileSorgente(join(radice, 'src')).flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .map((riga, i) => ({ riga, posto: `${relative(radice, file)}:${i + 1}` }))
        .filter(
          ({ riga }) => /eslint-disable/.test(riga) && !/eslint-disable[^\n]* -- \S/.test(riga),
        )
        .map(({ posto }) => posto),
    );
    expect(senzaMotivo).toEqual([]);
  });
});
