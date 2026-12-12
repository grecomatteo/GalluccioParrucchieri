import {
  eBarbieri,
  eDatiSalone,
  etaMassimaCopiaMs,
  leggiCopia,
  scriviCopia,
  versioneCopia,
} from '@/lib/salone/copia';

const ADESSO = Date.UTC(2026, 11, 12, 3, 0);
const salone = {
  fuso: 'Europe/Rome',
  contatti: {
    indirizzo: 'Via Vanvitelli 2',
    citta: 'Mercato San Severino',
    telefono: null,
    whatsapp: null,
    instagram: 'galluccio',
    posizione: { latitudine: 40.78, longitudine: 14.76 },
  },
  orari: [{ giorno_settimana: 2, inizio: '08:30', fine: '20:30' }],
};
const barbieri = [{ id: 'b1', nome: 'Luigi', fotoPercorso: null }];

describe('copia sul dispositivo dei dati del salone', () => {
  it('si rilegge uguale a come si è scritta', () => {
    const testo = scriviCopia(salone, ADESSO - 1000);
    expect(leggiCopia(testo, eDatiSalone, ADESSO)).toEqual({
      dati: salone,
      salvataIl: ADESSO - 1000,
    });
    expect(leggiCopia(scriviCopia(barbieri, ADESSO), eBarbieri, ADESSO)?.dati).toEqual(barbieri);
    expect(leggiCopia(scriviCopia([], ADESSO), eBarbieri, ADESSO)?.dati).toEqual([]);
  });

  it('nessuna copia, o testo rovinato: si legge dal server', () => {
    for (const testo of [null, '', '{', 'null', '[]', '42', '"testo"', '{"dati":1}']) {
      expect(leggiCopia(testo, eDatiSalone, ADESSO)).toBeNull();
    }
  });

  it('vale fino a 30 giorni, non oltre, e mai con una data nel futuro', () => {
    expect(
      leggiCopia(scriviCopia(salone, ADESSO - etaMassimaCopiaMs), eDatiSalone, ADESSO),
    ).not.toBeNull();
    expect(
      leggiCopia(scriviCopia(salone, ADESSO - etaMassimaCopiaMs - 1), eDatiSalone, ADESSO),
    ).toBeNull();
    // Orologio del telefono spostato indietro dopo il salvataggio.
    expect(leggiCopia(scriviCopia(salone, ADESSO + 60_000), eDatiSalone, ADESSO)).toBeNull();
    for (const salvataIl of ['1', null, 'NaN']) {
      const testo = JSON.stringify({ versione: versioneCopia, salvataIl, dati: salone });
      expect(leggiCopia(testo, eDatiSalone, ADESSO)).toBeNull();
    }
  });

  it("una copia di un'altra versione si ignora", () => {
    const testo = JSON.stringify({ versione: versioneCopia + 1, salvataIl: ADESSO, dati: salone });
    expect(leggiCopia(testo, eDatiSalone, ADESSO)).toBeNull();
  });

  it('dati del salone della forma sbagliata si ignorano', () => {
    const strani = [
      { ...salone, fuso: '' },
      { ...salone, fuso: 3 },
      { ...salone, contatti: null },
      { ...salone, contatti: { ...salone.contatti, telefono: 123 } },
      {
        ...salone,
        contatti: { ...salone.contatti, posizione: { latitudine: 'a', longitudine: 1 } },
      },
      { ...salone, orari: null },
      { ...salone, orari: [{ giorno_settimana: 1.5, inizio: '08:30', fine: '20:30' }] },
      { ...salone, orari: [{ giorno_settimana: 2, inizio: null, fine: '20:30' }] },
    ];
    for (const dati of strani) {
      expect(leggiCopia(scriviCopia(dati, ADESSO), eDatiSalone, ADESSO)).toBeNull();
    }
    expect(eDatiSalone({ ...salone, contatti: { ...salone.contatti, posizione: null } })).toBe(
      true,
    );
  });

  it('barbieri della forma sbagliata si ignorano', () => {
    const strani = [
      null,
      {},
      [{ id: 'b1', nome: '', fotoPercorso: null }],
      [{ id: 1, nome: 'Luigi', fotoPercorso: null }],
      [{ id: 'b1', nome: 'Luigi', fotoPercorso: 7 }],
      [null],
    ];
    for (const dati of strani) {
      expect(leggiCopia(scriviCopia(dati, ADESSO), eBarbieri, ADESSO)).toBeNull();
    }
  });
});
