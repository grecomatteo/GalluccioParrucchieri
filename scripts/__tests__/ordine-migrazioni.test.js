const { controllaMigrazioni } = require('../ordine-migrazioni');

const MAIN = [
  '20261210001523_0001_ruoli_staff.sql',
  '20261212225058_0029_account_inattivi.sql',
  '20261213044426_0030_staff_agenda.sql',
];

describe('controllaMigrazioni', () => {
  it('nessuna migrazione nuova: va bene', () => {
    expect(controllaMigrazioni({ base: MAIN, head: MAIN, modificate: [] })).toEqual([]);
  });

  it('una migrazione nuova dopo l’ultima di main: va bene', () => {
    const head = [...MAIN, '20261214090000_0031_clienti_senza_app.sql'];
    expect(controllaMigrazioni({ base: MAIN, head, modificate: [] })).toEqual([]);
  });

  it('una migrazione nuova con un timestamp prima dell’ultima di main: errore', () => {
    // Il caso del thread parallelo: il file è nato prima che main ricevesse la 0030.
    const head = [...MAIN, '20261213010000_0037_orari_accessi.sql'];
    const errori = controllaMigrazioni({ base: MAIN, head, modificate: [] });
    expect(errori).toHaveLength(1);
    expect(errori[0]).toMatch(/0037_orari_accessi.*20261213044426_0030_staff_agenda/);
  });

  it('stesso timestamp dell’ultima di main: errore (l’ordine non sarebbe certo)', () => {
    const head = [...MAIN, '20261213044426_0031_doppione.sql'];
    expect(controllaMigrazioni({ base: MAIN, head, modificate: [] })).toHaveLength(1);
  });

  it('una migrazione già su main modificata o tolta: errore', () => {
    const head = MAIN.filter((f) => !f.includes('0029'));
    const errori = controllaMigrazioni({
      base: MAIN,
      head,
      modificate: ['20261210001523_0001_ruoli_staff.sql'],
    });
    expect(errori).toHaveLength(2);
    expect(errori.join('\n')).toMatch(/0001_ruoli_staff.*modificata/);
    expect(errori.join('\n')).toMatch(/0029_account_inattivi.*tolta/);
  });

  it('nome non valido (a mano, senza numero o senza timestamp): errore', () => {
    const head = [
      ...MAIN,
      '0031_a_mano.sql',
      '20261214090000_nuova.sql',
      '20261214090000_31_x.sql',
    ];
    expect(controllaMigrazioni({ base: MAIN, head, modificate: [] })).toHaveLength(3);
  });

  it('numero già usato da un’altra migrazione: errore', () => {
    const head = [...MAIN, '20261214090000_0030_altra.sql'];
    const errori = controllaMigrazioni({ base: MAIN, head, modificate: [] });
    expect(errori).toHaveLength(1);
    expect(errori[0]).toMatch(/0030.*già usato/);
  });

  it('i file che non sono migrazioni SQL non contano', () => {
    const head = [...MAIN, '.gitkeep', 'LEGGIMI.md'];
    expect(controllaMigrazioni({ base: MAIN, head, modificate: [] })).toEqual([]);
  });
});
