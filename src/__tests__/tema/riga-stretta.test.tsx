// Le lettere dei titoli non si tagliano su iPhone e Android (report di prova 0.3.0, P13). La prova
// delle schermate gira nel browser, che disegna anche fuori dalla riga, e non può accorgersene: qui
// si rifà il conto che fa il telefono, con le misure vere dei file dei font, su ogni stile del tema.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen } from '@testing-library/react-native';
import { Dimensions, Platform, StyleSheet, type TextStyle } from 'react-native';

import { fileDeiFont } from '../../../app.config';
import { Testo, Titolo } from '@/components/testo';
import { tema, type NomeStile } from '@/theme';
import { fontTitoli } from '@/theme/font';
import { misureVerticali, spazioRigaStretta } from '@/theme/riga-stretta';

/** Le misure verticali scritte in un file TrueType, in frazioni della misura del testo. */
function leggiFont(file: string) {
  const b = readFileSync(join(__dirname, '..', '..', '..', file));
  const tabelle = new Map<string, number>();
  for (let i = 0; i < b.readUInt16BE(4); i++) {
    const voce = 12 + i * 16;
    tabelle.set(b.toString('latin1', voce, voce + 4), b.readUInt32BE(voce + 8));
  }
  const t = (nome: string) => {
    const dove = tabelle.get(nome);
    if (dove === undefined) throw new Error(`${file}: manca la tabella ${nome}`);
    return dove;
  };
  const em = b.readUInt16BE(t('head') + 18);
  const lunghi = b.readInt16BE(t('head') + 50) === 1;

  // Dal carattere al suo disegno: la tabella cmap di formato 4 (tutti i caratteri italiani).
  let mappa = 0;
  for (let i = 0; i < b.readUInt16BE(t('cmap') + 2); i++) {
    const dove = t('cmap') + b.readUInt32BE(t('cmap') + 4 + i * 8 + 4);
    if (b.readUInt16BE(dove) === 4) mappa = dove;
  }
  if (!mappa) throw new Error(`${file}: nessuna cmap di formato 4`);
  const doppi = b.readUInt16BE(mappa + 6);
  function disegno(codice: number): number {
    for (let s = 0; s < doppi; s += 2) {
      if (b.readUInt16BE(mappa + 14 + s) < codice) continue;
      const inizio = b.readUInt16BE(mappa + 16 + doppi + s);
      const delta = b.readUInt16BE(mappa + 16 + 2 * doppi + s);
      const posto = mappa + 16 + 3 * doppi + s;
      const salto = b.readUInt16BE(posto);
      if (codice < inizio) break;
      if (salto === 0) return (codice + delta) & 0xffff;
      return (b.readUInt16BE(posto + salto + 2 * (codice - inizio)) + delta) & 0xffff;
    }
    throw new Error(`${file}: manca il carattere ${String.fromCodePoint(codice)}`);
  }
  const lettera = (carattere: string) => {
    const n = disegno(carattere.codePointAt(0) ?? 0);
    const dove = lunghi ? b.readUInt32BE(t('loca') + n * 4) : 2 * b.readUInt16BE(t('loca') + n * 2);
    const glifo = t('glyf') + dove;
    return { basso: -b.readInt16BE(glifo + 4) / em, alto: b.readInt16BE(glifo + 8) / em };
  };
  const lettere = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZÀÈÉÌÒÙÇÑ0123456789.,?!€'].map(lettera);
  return {
    ascendente: b.readInt16BE(t('hhea') + 4) / em,
    discendente: -b.readInt16BE(t('hhea') + 6) / em,
    alto: Math.max(...lettere.map((l) => l.alto)),
    basso: Math.max(...lettere.map((l) => l.basso)),
  };
}

const fileTitoli = fileDeiFont.filter((f) => /Saira/.test(f));
const fileTesto = fileDeiFont.filter((f) => !/Saira/.test(f));
const veri = {
  titoli: fileTitoli.map(leggiFont),
  testo: fileTesto.map(leggiFont),
};

it.each(['titoli', 'testo'] as const)(
  'le misure del font %s sono quelle dei suoi file',
  (quale) => {
    expect(veri[quale].length).toBeGreaterThan(0);
    const nostre = misureVerticali[quale];
    for (const vero of veri[quale]) {
      expect(nostre.ascendente).toBeCloseTo(vero.ascendente, 3);
      expect(nostre.discendente).toBeCloseTo(vero.discendente, 3);
      expect(nostre.alto).toBeGreaterThanOrEqual(vero.alto);
      expect(nostre.basso).toBeGreaterThanOrEqual(vero.basso);
    }
  },
);

/**
 * Dove il telefono mette le lettere di un testo di una riga, partendo dallo stile disegnato: quanto
 * spazio resta sopra e sotto dentro il riquadro (negativo = tagliate) e l'altezza della base
 * rispetto all'ingombro.
 */
function disegna(stile: TextStyle, sistema: 'ios' | 'android', scala: number) {
  const n = (v: unknown) => (typeof v === 'number' ? v : 0);
  const vero = (stile.fontFamily === fontTitoli ? veri.titoli : veri.testo)[0];
  if (!vero) throw new Error('nessun font');
  const misura = n(stile.fontSize) * scala;
  const naturale = (vero.ascendente + vero.discendente) * misura;
  const riga = stile.lineHeight === undefined ? naturale : n(stile.lineHeight) * scala;
  // Riga più bassa del font: Android divide a metà, iPhone tiene il fondo del font sul fondo della riga.
  const sotto =
    sistema === 'ios' && riga < naturale
      ? vero.discendente * misura
      : vero.discendente * misura + (riga - naturale) / 2;
  const base = n(stile.paddingTop) + riga - sotto;
  return {
    sopra: base - vero.alto * misura,
    sotto: n(stile.paddingTop) + riga + n(stile.paddingBottom) - base - vero.basso * misura,
    base: n(stile.marginTop) + base,
    ingombro:
      n(stile.marginTop) +
      n(stile.paddingTop) +
      riga +
      n(stile.paddingBottom) +
      n(stile.marginBottom),
    baseVoluta: (riga - naturale) / 2 + vero.ascendente * misura,
    riga,
  };
}

const vera = Dimensions.get('window');
afterEach(() => {
  Dimensions.set({ window: vera, screen: vera });
  jest.restoreAllMocks();
});

const stili = Object.keys(tema.testo) as NomeStile[];
describe.each(['ios', 'android'] as const)('su %s', (sistema) => {
  // Testo di sistema: normale, tetto dei titoli, 200%, il massimo di iPhone.
  describe.each([1, 1.3, 2, 3.1])('con il testo a %d volte', (fontScale) => {
    it.each(stili)(
      'lo stile %s non taglia le lettere e sta dove lo mette il sito',
      async (stile) => {
        jest.replaceProperty(Platform, 'OS', sistema);
        Dimensions.set({ window: { ...vera, width: 390, fontScale }, screen: vera });
        await render(<Testo stile={stile}>È</Testo>);
        const { props } = screen.getByText('È');
        const scala = Math.min(fontScale, props.maxFontSizeMultiplier ?? Infinity);
        const lettere = disegna(StyleSheet.flatten(props.style), sistema, scala);
        expect(lettere.sopra).toBeGreaterThanOrEqual(0);
        expect(lettere.sotto).toBeGreaterThanOrEqual(0);
        expect(lettere.base).toBeCloseTo(lettere.baseVoluta, 3);
        expect(lettere.ingombro).toBeCloseTo(lettere.riga, 3);
      },
    );
  });

  it('nemmeno un titolo rimpicciolito perché la parola è lunga', async () => {
    jest.replaceProperty(Platform, 'OS', sistema);
    Dimensions.set({ window: { ...vera, width: 280, fontScale: 1.3 }, screen: vera });
    await render(<Titolo livello="xl">È Massimiliano.</Titolo>);
    const stile = StyleSheet.flatten(screen.getByRole('header').props.style);
    expect(stile.fontSize).toBeLessThan(tema.testo.titoloXl.stile.fontSize ?? 0);
    const lettere = disegna(stile, sistema, 1.3);
    expect(lettere.sopra).toBeGreaterThanOrEqual(0);
    expect(lettere.sotto).toBeGreaterThanOrEqual(0);
  });
});

it('senza lo spazio il titolo su iPhone sarebbe tagliato: il conto se ne accorge', () => {
  const { sopra } = disegna(tema.testo.titoloXl.stile, 'ios', 1);
  // Nel video della prova mancava quasi un terzo delle maiuscole.
  expect(sopra).toBeLessThan(-0.3 * (tema.testo.titoloXl.stile.fontSize ?? 0));
});

it('i margini chiesti da chi usa il testo restano', () => {
  const stile = { ...tema.testo.titoloM.stile, marginVertical: 10, padding: 4 };
  const senza = spazioRigaStretta(tema.testo.titoloM.stile, 'ios') as Record<string, number>;
  const con = spazioRigaStretta(stile, 'ios') as Record<string, number>;
  expect(con.marginTop).toBeCloseTo((senza.marginTop ?? 0) + 10);
  expect(con.marginBottom).toBeCloseTo((senza.marginBottom ?? 0) + 10);
  expect(con.paddingTop).toBe((senza.paddingTop ?? 0) + 4);
});

it('sul sito non si aggiunge niente', () => {
  expect(spazioRigaStretta(tema.testo.titoloXl.stile, 'web')).toBeUndefined();
});

it('gli stili dei titoli si usano solo con Testo e Titolo, che mettono lo spazio', () => {
  const file = (cartella: string): string[] =>
    readdirSync(cartella).flatMap((nome) => {
      const percorso = join(cartella, nome);
      if (statSync(percorso).isDirectory()) return nome === '__tests__' ? [] : file(percorso);
      return /\.tsx?$/.test(nome) ? [percorso] : [];
    });
  const aMano = file(join(__dirname, '..', '..')).filter((f) =>
    /propsTesto\(\s*'(titolo|numero)|<Text\b[^>]*testo\.(titolo|numero)/.test(
      readFileSync(f, 'utf8'),
    ),
  );
  expect(aMano).toEqual([]);
});
