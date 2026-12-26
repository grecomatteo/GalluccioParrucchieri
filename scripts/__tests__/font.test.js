// I file del font del testo sono quelli che scrive `npm run font`: cambiati a mano, o con il
// pacchetto aggiornato e non rigenerati, le lettere tornerebbero fuori centro.
const fs = require('node:fs');
const path = require('node:path');

const { cartella, fileDaScrivere, somma } = require('../font');

/** Le tabelle di un file TrueType: nome, somma scritta e contenuto. */
function tabelle(b) {
  return Array.from({ length: b.readUInt16BE(4) }, (_, i) => {
    const voce = 12 + i * 16;
    const inizio = b.readUInt32BE(voce + 8);
    return {
      nome: b.toString('latin1', voce, voce + 4),
      scritta: b.readUInt32BE(voce + 4),
      dati: b.subarray(inizio, inizio + b.readUInt32BE(voce + 12)),
    };
  });
}

const file = fileDaScrivere();
const font = file.filter(({ nome }) => nome.endsWith('.ttf'));

it('assets/font è quello che scrive `npm run font`, con la licenza', () => {
  expect(fs.readdirSync(cartella).sort()).toEqual(file.map((f) => f.nome).sort());
  for (const { nome, dati } of file)
    expect({ nome, uguale: fs.readFileSync(path.join(cartella, nome)).equals(dati) }).toEqual({
      nome,
      uguale: true,
    });
});

it.each(font)(
  '$nome: cambiano solo la riga e il puntino, e il file resta valido',
  ({ nome, dati }) => {
    const peso = nome.replace(/^Barlow_|\.ttf$/g, '');
    const vecchie = tabelle(
      fs.readFileSync(require.resolve(`@expo-google-fonts/barlow/${peso}/${nome}`)),
    );
    const nuove = tabelle(dati);
    expect(nuove.map((t) => t.nome)).toEqual(vecchie.map((t) => t.nome));
    const cambiate = nuove.filter((t, i) => !t.dati.equals(vecchie[i].dati)).map((t) => t.nome);
    expect(cambiate.sort()).toEqual(['OS/2', 'glyf', 'head', 'hhea']);
    for (const t of nuove) if (t.nome !== 'head') expect(t.scritta).toBe(somma(t.dati));
    expect(somma(dati)).toBe(0xb1b0afba);
  },
);

it('il centro delle maiuscole sta sul centro della riga, come nei titoli', () => {
  for (const { dati } of font) {
    const t = Object.fromEntries(tabelle(dati).map((voce) => [voce.nome, voce.dati]));
    const em = t.head.readUInt16BE(18);
    const [sopra, sotto] = [t.hhea.readInt16BE(4), -t.hhea.readInt16BE(6)];
    expect([t['OS/2'].readInt16BE(68), -t['OS/2'].readInt16BE(70)]).toEqual([sopra, sotto]);
    expect((sopra + sotto) / em).toBe(1.2);
    const maiuscole = t['OS/2'].readInt16BE(88);
    expect(Math.abs((sopra - sotto) / 2 - maiuscole / 2) / em).toBeLessThanOrEqual(0.01);
  }
});
