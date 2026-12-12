import {
  durataTesto,
  fraseLimite,
  frasePostoLiberato,
  giornoEOra,
  giornoEsteso,
  giornoNumeroEOra,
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
    expect(giornoEOra(new Date('2026-12-10T16:30:00Z'), fuso)).toBe('Gio · 17:30');
    expect(giornoEsteso(new Date('2026-12-10T16:30:00Z'), fuso)).toBe('Giovedì 10 dicembre');
  });

  it('la card del prossimo ha anche il numero del giorno', () => {
    expect(giornoNumeroEOra(new Date('2026-12-31T16:30:00Z'), fuso)).toBe('Gio 31 · 17:30');
  });

  it('un appuntamento a mezzanotte e mezza è del giorno dopo, non di quello prima', () => {
    expect(giornoEOra(new Date('2026-12-10T23:30:00Z'), fuso)).toBe('Ven · 0:30');
  });
});

describe('fraseLimite', () => {
  it.each([
    ['2026-12-09T13:30:00Z', 'Puoi spostarlo o disdirlo da qui fino alle 14:30 di oggi.'],
    ['2026-12-10T13:30:00Z', 'Puoi spostarlo o disdirlo da qui fino alle 14:30 di domani.'],
    ['2026-12-12T07:30:00Z', 'Puoi spostarlo o disdirlo da qui fino all’8:30 di sabato.'],
    ['2026-12-15T10:00:00Z', 'Puoi spostarlo o disdirlo da qui fino all’11:00 di martedì.'],
    ['2026-12-16T10:00:00Z', 'Puoi spostarlo o disdirlo da qui fino all’11:00 del 16 dicembre.'],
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
    ).toBe('Liberi il posto di venerdì all’8:00 con Luigi. Qualcun altro potrà prenderlo.');
    expect(
      frasePostoLiberato(
        app({ barbiere: { id: 'b', nome: 'Luigi G.', attivo: true } }),
        fuso,
        adesso,
      ),
    ).toBe('Liberi il posto di domani alle 17:30 con Luigi G. Qualcun altro potrà prenderlo.');
  });
});
