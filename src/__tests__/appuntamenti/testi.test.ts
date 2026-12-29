import {
  durataTesto,
  fraseLimite,
  frasePostoLiberato,
  giornoEOra,
  giornoEsteso,
  giornoEstesoEOra,
  giornoNumeroEOra,
  limiteDaRegole,
  siPuoSpostare,
  statoTesto,
  type Appuntamento,
} from '@/lib/appuntamenti';

const fuso = 'Europe/Rome';
// Mercoledì 9 dicembre 2026, 11:00 a Roma.
const adesso = new Date('2026-12-09T10:00:00Z');

function app(p: Partial<Appuntamento> = {}): Appuntamento {
  return {
    id: 'a',
    inizio: new Date('2026-12-10T16:30:00Z'),
    fine: new Date('2026-12-10T17:10:00Z'),
    stato: 'prenotato',
    motivo: null,
    sostituisce: null,
    prezzoCentesimi: 2200,
    servizio: { id: 's', nome: 'Sfumatura', attivo: true },
    barbiere: { id: 'b', nome: 'Luigi', attivo: true },
    modificabileFino: new Date('2026-12-10T13:30:00Z'),
    spostato: false,
    sostituisceId: null,
    ...p,
  } as Appuntamento;
}

describe('giorni e ore', () => {
  it('scrive giorno e ora nel fuso del salone', () => {
    expect(giornoEOra(new Date('2026-12-10T16:30:00Z'), fuso, adesso)).toBe(
      'Giovedì 10 alle 17:30.',
    );
    expect(giornoEsteso(new Date('2026-12-10T16:30:00Z'), fuso)).toBe('Giovedì 10 dicembre');
  });

  it('il titolo del dettaglio dice il mese se non è quello in corso, e l’anno se è un altro', () => {
    const quando = (inizio: string, ora = adesso) => giornoEOra(new Date(inizio), fuso, ora);
    expect(quando('2027-01-01T12:00:00Z')).toBe('Venerdì 1 gennaio 2027 alle 13:00.');
    // Lo stesso mese dell'anno dopo non è quello in corso.
    expect(quando('2027-12-10T16:30:00Z')).toBe('Venerdì 10 dicembre 2027 alle 17:30.');
    // A Roma è già novembre anche se in UTC è ancora ottobre.
    const fineMese = new Date('2026-10-30T09:00:00Z');
    expect(quando('2026-10-31T23:30:00Z', fineMese)).toBe('Domenica 1 novembre alle 0:30.');
  });

  it('la card del prossimo ha anche il numero del giorno', () => {
    expect(giornoNumeroEOra(new Date('2026-12-31T16:30:00Z'), fuso, adesso)).toBe(
      'Gio 31\u00a0· 17:30',
    );
  });

  it('un appuntamento di un altro mese dice il mese, o "Mar 23" sembrerebbe marzo', () => {
    const quando = (inizio: string, ora: string) =>
      giornoNumeroEOra(new Date(inizio), fuso, new Date(ora));
    expect(quando('2027-02-23T14:00:00Z', '2026-12-26T09:00:00Z')).toBe('Mar 23 feb, 15:00');
    // Lo stesso mese di un altro anno non è quello in corso.
    expect(quando('2027-12-10T16:30:00Z', '2026-12-10T09:00:00Z')).toBe('Ven 10 dic, 17:30');
    // Il mese cambia a mezzanotte nel fuso del salone, non in UTC.
    expect(quando('2027-01-02T08:30:00Z', '2026-12-31T22:59:00Z')).toBe('Sab 2 gen, 9:30');
    expect(quando('2027-01-02T08:30:00Z', '2026-12-31T23:00:00Z')).toBe('Sab 2\u00a0· 9:30');
  });

  it('a capo va l’ora, mai il puntino: lo spazio prima non si spezza', () => {
    const inizio = new Date('2027-02-23T14:00:00Z');
    expect(giornoNumeroEOra(inizio, fuso, adesso)).toContain('feb, 15:00');
    expect(giornoNumeroEOra(inizio, fuso, inizio)).toContain('23\u00a0· 15:00');
  });

  it('il giorno del cambio dell’ora: le 3:00 locali restano 3:00', () => {
    // 28 marzo 2027, a Roma si passa da +1 a +2 alle 2:00.
    const marzo = new Date('2027-03-20T09:00:00Z');
    expect(giornoNumeroEOra(new Date('2027-03-28T01:00:00Z'), fuso, marzo)).toBe(
      'Dom 28\u00a0· 3:00',
    );
  });

  it('un telefono in un altro fuso vede le ore del salone', () => {
    // Le 9:30 di Roma sono le 3:30 a New York: si scrive 9:30.
    expect(giornoNumeroEOra(new Date('2026-12-10T08:30:00Z'), fuso, adesso)).toBe(
      'Gio 10\u00a0· 9:30',
    );
  });

  it('per lo screen reader la data per esteso, con l’anno se è un altro', () => {
    expect(giornoEstesoEOra(new Date('2026-12-10T16:30:00Z'), fuso, adesso)).toBe(
      'Giovedì 10 dicembre alle 17:30',
    );
    expect(giornoEstesoEOra(new Date('2027-01-01T07:00:00Z'), fuso, adesso)).toBe(
      'Venerdì 1 gennaio 2027 alle 8:00',
    );
  });

  it('un appuntamento a mezzanotte e mezza è del giorno dopo, non di quello prima', () => {
    expect(giornoEOra(new Date('2026-12-10T23:30:00Z'), fuso, adesso)).toBe(
      'Venerdì 11 alle 0:30.',
    );
  });
});

describe('fraseLimite', () => {
  it.each([
    ['2026-12-09T13:30:00Z', 'Puoi spostarlo o disdirlo da qui fino alle 14:30 di oggi.'],
    ['2026-12-10T13:30:00Z', 'Puoi spostarlo o disdirlo da qui fino alle 14:30 di domani.'],
    ['2026-12-12T07:30:00Z', 'Puoi spostarlo o disdirlo da qui fino alle 8:30 di sabato.'],
    ['2026-12-15T10:00:00Z', 'Puoi spostarlo o disdirlo da qui fino alle 11:00 di martedì.'],
    ['2026-12-16T10:00:00Z', 'Puoi spostarlo o disdirlo da qui fino alle 11:00 del 16 dicembre.'],
    ['2027-01-01T00:00:00Z', 'Puoi spostarlo o disdirlo da qui fino all’1:00 dell’1 gennaio.'],
    ['2026-12-08T13:30:00Z', null],
    ['2026-12-09T10:00:00Z', null],
  ])('limite %s → %p', (fino, attesa) => {
    expect(fraseLimite(app({ modificabileFino: new Date(fino) }), fuso, adesso)).toBe(attesa);
  });

  it('niente frase per un annullato o senza limite dal server', () => {
    expect(fraseLimite(app({ stato: 'annullato' }), fuso, adesso)).toBeNull();
    expect(fraseLimite(app({ modificabileFino: null }), fuso, adesso)).toBeNull();
  });

  it('il giorno del cambio dell’ora (25 ottobre 2026) resta giusto', () => {
    const presto = new Date('2026-10-24T20:00:00Z');
    expect(
      fraseLimite(app({ modificabileFino: new Date('2026-10-25T09:00:00Z') }), fuso, presto),
    ).toBe('Puoi spostarlo o disdirlo da qui fino alle 10:00 di domani.');
  });
});

describe('stato e durata', () => {
  it.each([
    ['svolto', null, 'Fatto'],
    ['mancato', null, 'Non presentato'],
    ['annullato', 'disdetta_cliente', 'Disdetto'],
    ['annullato', 'salone', 'Annullato dal salone'],
    ['annullato', 'chiusura', 'Annullato dal salone'],
    ['annullato', 'serie', 'Annullato dal salone'],
    ['annullato', 'account_eliminato', 'Annullato'],
    ['annullato', null, 'Annullato'],
    ['prenotato', null, null],
  ] as const)('%s / %s → %p', (stato, motivo, attesa) => {
    expect(statoTesto({ stato, motivo })).toBe(attesa);
  });

  it('durata al singolare e al plurale', () => {
    expect(durataTesto(app())).toBe('40 minuti');
    expect(durataTesto({ inizio: new Date(0), fine: new Date(60_000) })).toBe('1 minuto');
  });
});

describe('frasePostoLiberato', () => {
  it('dice quando e con chi, con l’articolo giusto', () => {
    expect(frasePostoLiberato(app(), fuso, adesso)).toBe(
      'Liberi il posto di domani alle 17:30 con Luigi. Qualcun altro potrà prenderlo.',
    );
    expect(
      frasePostoLiberato(app({ inizio: new Date('2026-12-11T07:00:00Z') }), fuso, adesso),
    ).toBe('Liberi il posto di venerdì alle 8:00 con Luigi. Qualcun altro potrà prenderlo.');
    expect(
      frasePostoLiberato(
        app({ barbiere: { id: 'b', nome: 'Luigi G.', attivo: true } }),
        fuso,
        adesso,
      ),
    ).toBe('Liberi il posto di domani alle 17:30 con Luigi G. Qualcun altro potrà prenderlo.');
  });
});

describe('siPuoSpostare', () => {
  it('prenotato, prima del limite e con il servizio attivo', () => {
    expect(siPuoSpostare(app(), adesso)).toBe(true);
  });

  it('al limite esatto non più, come sul server', () => {
    expect(siPuoSpostare(app(), new Date('2026-12-10T13:29:59Z'))).toBe(true);
    expect(siPuoSpostare(app(), new Date('2026-12-10T13:30:00Z'))).toBe(false);
  });

  it('servizio disattivato, senza limite o non prenotato: no', () => {
    expect(siPuoSpostare(app({ servizio: { id: 's', nome: 'S', attivo: false } }), adesso)).toBe(
      false,
    );
    expect(siPuoSpostare(app({ modificabileFino: null }), adesso)).toBe(false);
    expect(siPuoSpostare(app({ stato: 'annullato', motivo: 'disdetta_cliente' }), adesso)).toBe(
      false,
    );
  });
});

describe('limiteDaRegole', () => {
  const inizio = new Date('2026-12-15T16:30:00Z');

  it('l’inizio meno le ore del salone; senza limite, o regole non lette, l’inizio', () => {
    expect(limiteDaRegole(inizio, 3)).toEqual(new Date('2026-12-15T13:30:00Z'));
    expect(limiteDaRegole(inizio, 0)).toEqual(inizio);
    expect(limiteDaRegole(inizio, null)).toEqual(inizio);
    expect(limiteDaRegole(inizio, undefined)).toEqual(inizio);
  });

  it('conta ore vere anche nella notte del cambio dell’ora', () => {
    // 28 marzo 2027: alle 2:00 di Roma si passa alle 3:00. Le 10:00 locali meno 12 ore sono le
    // 21:00 del giorno prima, come in Postgres (timestamptz meno un intervallo in ore).
    expect(limiteDaRegole(new Date('2027-03-28T08:00:00Z'), 12)).toEqual(
      new Date('2027-03-27T20:00:00Z'),
    );
  });
});
