const { mkdtempSync, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { copione, fotoDi, nomeFile } = require('../foto-barbieri');

describe('foto dei barbieri nel Supabase locale', () => {
  it.each([
    ['Luigi G.', 'luigi-g'],
    ['Vincenzo V.', 'vincenzo-v'],
    ['  Niccolò D’Alò ', 'niccolo-d-alo'],
    ['../../segreti', 'segreti'],
  ])('il file di %j è %s', (nome, file) => expect(nomeFile(nome)).toBe(file));

  it('due barbieri con lo stesso nome hanno ognuno la sua foto; chi non ce l’ha resta senza', () => {
    const cartella = mkdtempSync(path.join(os.tmpdir(), 'foto-'));
    writeFileSync(path.join(cartella, 'vincenzo-v.webp'), '');
    writeFileSync(path.join(cartella, 'vincenzo-i.jpg'), '');
    expect(fotoDi(cartella, 'Vincenzo V.')).toBe(path.join(cartella, 'vincenzo-v.webp'));
    expect(fotoDi(cartella, 'Vincenzo I.')).toBe(path.join(cartella, 'vincenzo-i.jpg'));
    expect(fotoDi(cartella, 'Luigi G.')).toBeNull();
  });

  it('le schede si aggiornano tutte insieme, con i valori tra apici', () => {
    expect(
      copione([
        { id: 'b1', percorso: 'barbieri/a.webp' },
        { id: "b'2", percorso: 'barbieri/b.webp' },
      ]).split('\n'),
    ).toEqual([
      'begin;',
      "update public.barbieri set foto_percorso = 'barbieri/a.webp' where id = 'b1';",
      "update public.barbieri set foto_percorso = 'barbieri/b.webp' where id = 'b''2';",
      'commit;',
    ]);
  });
});
