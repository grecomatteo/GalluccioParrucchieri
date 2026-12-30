// Prova le regole del design system (scripts/eslint-design.js) su file di esempio.
const { readdirSync, readFileSync, statSync } = require('node:fs');
const { join, relative } = require('node:path');
const { ESLint } = require('eslint');

const { componentiDiBase } = require('../eslint-design');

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

describe('i pezzi già fatti', () => {
  // Una pagina e la cartella di una funzione: tutto quello che non è un componente di base.
  const pagine = ['src/app/(cliente)/esempio.tsx', 'src/components/esempio/esempio.tsx'];

  it.each([
    ["import { Pressable } from 'react-native';", 'Controllo fatto da zero'],
    ["import { View, TextInput } from 'react-native';", 'Controllo fatto da zero'],
    [
      'const a = <View style={{ padding: tema.spazio.m, borderRadius: tema.raggio.card, backgroundColor: tema.colori.superficie }} />;',
      'Riquadro disegnato a mano',
    ],
    ['const a = <View style={{ borderBottomWidth: 1 }} />;', 'Separatore disegnato a mano'],
    ['const a = <Titolo livello="m">Barbieri.</Titolo>;', 'Titolo di pagina messo a mano'],
    ['const a = <Titoletto>Orari</Titoletto>;', 'Titolo di un gruppo messo a mano'],
    ['const a = <Pillola titolo="Luigi" selezionata />;', 'Scelta tra pillole fatta a mano'],
    [
      'const a = <ModuloGestionale><ErroreSezione onRiprova={f} /></ModuloGestionale>;',
      'Attesa di una pagina fatta a mano',
    ],
    ['const a = <AvvisoInLinea>{errori.foto}</AvvisoInLinea>;', 'Errore di un campo nel riquadro'],
  ])('fuori dai componenti di base segnala %s', async (codice, atteso) => {
    for (const file of pagine) {
      expect(await errori(codice, file)).toContainEqual(expect.stringContaining(atteso));
    }
    expect(await errori(codice, 'src/components/card/index.tsx')).toEqual([]);
  });

  it('fuori dai componenti di base restano le regole sui valori', async () => {
    expect(await errori('const a = { padding: 16 };', pagine[0])).toHaveLength(1);
    expect(await errori("import { House } from 'phosphor-react-native';", pagine[0])).toHaveLength(
      1,
    );
  });

  it.each([
    "const a = <Testo>Elimina l'account</Testo>;",
    'const a = { titolo: "Annullare l\'avviso?" };',
    "const a = `Con ${nome} c'è posto`;",
  ])('apostrofo dritto in un testo: %s', async (codice) => {
    for (const file of [...pagine, 'src/components/card/index.tsx']) {
      expect(await errori(codice, file)).toEqual([expect.stringContaining('Apostrofo dritto')]);
    }
  });

  it.each([
    'const a = <Testo>Elimina l’account</Testo>;',
    'throw new Error("Manca l\'indirizzo del backend");',
  ])('apostrofo giusto, o messaggio per chi sviluppa: %s', async (codice) => {
    expect(await errori(codice)).toEqual([]);
  });

  it('ogni componente di base esiste ed è nella guida "Quale pezzo uso"', () => {
    const guida = readFileSync(join(radice, 'docs/guida/componenti.md'), 'utf8');
    const cartelle = readdirSync(join(radice, 'src/components'));
    expect(componentiDiBase.filter((nome) => !cartelle.includes(nome))).toEqual([]);
    expect(componentiDiBase.filter((nome) => !guida.includes(`\`${nome}/\``))).toEqual([]);
  });

  it('nessun componente si chiama come uno di base', () => {
    const esportati = (file) =>
      [
        ...readFileSync(file, 'utf8').matchAll(
          /^(?:export )?(?:function|const) ([A-Z][a-zA-Z]+)/gm,
        ),
      ].map((m) => m[1]);
    const tsx = fileSorgente(join(radice, 'src')).filter(
      (f) => f.endsWith('.tsx') && !f.includes('__tests__'),
    );
    const base = new Set(componentiDiBase.map((nome) => join(radice, 'src/components', nome)));
    const eDiBase = (file) => [...base].some((cartella) => file.startsWith(`${cartella}/`));
    const nomi = new Set(tsx.filter(eDiBase).flatMap(esportati));
    const doppi = tsx
      .filter((f) => !eDiBase(f))
      .flatMap((f) =>
        esportati(f)
          .filter((nome) => nomi.has(nome))
          .map((nome) => `${nome} in ${relative(radice, f)}`),
      );
    expect(doppi).toEqual([]);
  });
});

function fileSorgente(cartella) {
  return readdirSync(cartella).flatMap((nome) => {
    const percorso = join(cartella, nome);
    if (statSync(percorso).isDirectory()) return fileSorgente(percorso);
    return /\.(ts|tsx|js|jsx)$/.test(nome) ? [percorso] : [];
  });
}

describe('eccezioni', () => {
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
