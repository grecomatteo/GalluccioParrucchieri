import {
  chiPerIlServer,
  cosaManca,
  istanteNelFuso,
  leggiOraAMano,
  inizioDelloSpazio,
  parametriNuovo,
  quartoToccato,
  testoQuando,
  testoServizio,
} from '@/lib/gestionale/nuovo';
import { partiNelFuso } from '@/lib/salone/fuso';

const roma = 'Europe/Rome';

describe('istanteNelFuso', () => {
  it('un orario d’inverno e uno d’estate a Roma', () => {
    expect(istanteNelFuso('2026-12-17', 17 * 60 + 30, roma)?.toISOString()).toBe(
      '2026-12-17T16:30:00.000Z',
    );
    expect(istanteNelFuso('2026-07-02', 9 * 60, roma)?.toISOString()).toBe(
      '2026-07-02T07:00:00.000Z',
    );
  });

  it('il giorno del cambio d’ora: l’ora che non esiste è null, quella doppia è la prima', () => {
    // 29 marzo 2026: alle 2:00 si va alle 3:00.
    expect(istanteNelFuso('2026-03-29', 2 * 60 + 30, roma)).toBeNull();
    expect(istanteNelFuso('2026-03-29', 3 * 60, roma)?.toISOString()).toBe(
      '2026-03-29T01:00:00.000Z',
    );
    // 25 ottobre 2026: le 2:30 ci sono due volte; si prende la prima (ora legale).
    expect(istanteNelFuso('2026-10-25', 2 * 60 + 30, roma)?.toISOString()).toBe(
      '2026-10-25T00:30:00.000Z',
    );
  });

  it('mezzanotte e l’ultimo orario del giorno', () => {
    expect(istanteNelFuso('2026-12-17', 0, roma)?.toISOString()).toBe('2026-12-16T23:00:00.000Z');
    expect(istanteNelFuso('2026-12-17', 23 * 60 + 55, roma)?.toISOString()).toBe(
      '2026-12-17T22:55:00.000Z',
    );
  });

  it('valori assurdi: null', () => {
    expect(istanteNelFuso('2026-02-30', 600, roma)).toBeNull();
    expect(istanteNelFuso('ieri', 600, roma)).toBeNull();
    expect(istanteNelFuso('2026-12-17', -5, roma)).toBeNull();
    expect(istanteNelFuso('2026-12-17', 24 * 60, roma)).toBeNull();
    expect(istanteNelFuso('2026-12-17', 600.5, roma)).toBeNull();
    expect(istanteNelFuso('2026-12-17', 600, 'Marte/Base')).toBeNull();
  });

  it('nei giorni del cambio dell’ora coincide minuto per minuto con il fuso, anche oltre ±12 ore', () => {
    // Riferimento: ogni 5 minuti in UTC per tre giorni attorno a ogni cambio del 2027, riletto nel
    // fuso; per un'ora locale doppia vale il primo istante. Pacific/Chatham (+13:45) e Kiritimati
    // (+14) sono i casi che una finestra di ±12 ore perdeva.
    const p2 = (n: number) => String(n).padStart(2, '0');
    for (const fuso of [roma, 'America/New_York', 'Pacific/Chatham', 'Australia/Lord_Howe']) {
      const scarto = (t: number) => {
        const p = partiNelFuso(new Date(t), fuso);
        return Date.UTC(p.anno, p.mese - 1, p.giorno, p.ore, p.minuti) - t;
      };
      for (let g = Date.UTC(2027, 0, 2, 12); g < Date.UTC(2028, 0, 1); g += 86_400_000) {
        if (scarto(g) === scarto(g - 86_400_000)) continue;
        const atteso = new Map<string, number>();
        for (let t = g - 3 * 86_400_000; t < g + 3 * 86_400_000; t += 5 * 60_000) {
          const p = partiNelFuso(new Date(t), fuso);
          const k = `${p.anno}-${p2(p.mese)}-${p2(p.giorno)} ${p.ore * 60 + p.minuti}`;
          if (!atteso.has(k)) atteso.set(k, t);
        }
        for (const giorno of [-1, 0, 1].map((d) => new Date(g + d * 86_400_000))) {
          const testo = giorno.toISOString().slice(0, 10);
          for (let m = 0; m < 24 * 60; m += 5) {
            expect([fuso, testo, m, istanteNelFuso(testo, m, fuso)?.getTime() ?? null]).toEqual([
              fuso,
              testo,
              m,
              atteso.get(`${testo} ${m}`) ?? null,
            ]);
          }
        }
      }
    }
  });

  it('un altro fuso (il salone non è per forza a Roma)', () => {
    expect(istanteNelFuso('2026-12-17', 9 * 60, 'America/New_York')?.toISOString()).toBe(
      '2026-12-17T14:00:00.000Z',
    );
  });
});

describe('leggiOraAMano', () => {
  it.each([
    ['9:30', 570],
    ['09:30', 570],
    ['9.30', 570],
    ['9,30', 570],
    ['930', 570],
    ['0930', 570],
    ['9', 540],
    [' 18:05 ', 1085],
    ['0:00', 0],
    ['23:55', 1435],
  ])('%s → %d', (testo, minuti) => {
    expect(leggiOraAMano(testo)).toEqual({ minuti });
  });

  it.each([
    ['', 'vuota'],
    ['   ', 'vuota'],
    ['9:32', 'cinque_minuti'],
    ['24:00', 'non_valida'],
    ['9:60', 'non_valida'],
    ['nove', 'non_valida'],
    ['12345', 'non_valida'],
    ['-9:00', 'non_valida'],
  ])('%s → %s', (testo, errore) => {
    expect(leggiOraAMano(testo)).toEqual({ errore });
  });
});

describe('chiPerIlServer', () => {
  it('cliente con l’app e scheda senza app', () => {
    expect(chiPerIlServer({ tipo: 'app', id: 'u1', nome: 'Franco D.', riga: '' })).toEqual({
      tipo: 'app',
      clienteId: 'u1',
    });
    expect(chiPerIlServer({ tipo: 'senza_app', id: 's1', nome: 'Gino', riga: '' })).toEqual({
      tipo: 'senza_app',
      schedaId: 's1',
    });
  });

  it('nome nuovo: valori puliti, telefono internazionale; con errori null', () => {
    expect(
      chiPerIlServer(
        {
          tipo: 'nuovo',
          campi: { nome: ' Antonio ', cognome: 'Ferrante', telefono: '333 123 4567' },
        },
        true,
      ),
    ).toEqual({
      tipo: 'nuovo',
      nome: 'Antonio',
      cognome: 'Ferrante',
      telefono: '+393331234567',
      creaComunque: true,
    });
    expect(
      chiPerIlServer({ tipo: 'nuovo', campi: { nome: '', cognome: '', telefono: '' } }),
    ).toBeNull();
    expect(chiPerIlServer(null)).toBeNull();
  });
});

describe('cosaManca', () => {
  const pieno = {
    chi: { tipo: 'app', id: 'u1', nome: 'Franco D.', riga: '' } as const,
    servizioId: 'srv',
    barbiereId: 'b1',
    inizio: new Date('2026-12-17T16:30:00Z'),
  };

  it('niente se è tutto scelto', () => {
    expect(cosaManca(pieno)).toBeNull();
  });

  it('dice il primo pezzo che manca, nell’ordine della schermata', () => {
    expect(cosaManca({ ...pieno, chi: null })).toBe('Scegli chi viene');
    expect(cosaManca({ ...pieno, servizioId: null })).toBe('Scegli il servizio');
    expect(cosaManca({ ...pieno, barbiereId: null })).toBe('Scegli il barbiere');
    expect(cosaManca({ ...pieno, inizio: null })).toBe('Scegli giorno e ora');
    expect(
      cosaManca({
        ...pieno,
        chi: { tipo: 'nuovo', campi: { nome: '', cognome: '', telefono: '' } },
      }),
    ).toBe('Scrivi il nome del cliente');
  });
});

describe('parametriNuovo', () => {
  it('legge barbiere e inizio dal tocco su uno spazio libero', () => {
    expect(
      parametriNuovo({
        barbiere: '1b6c3f8e-6a5e-4c3a-9a4e-2f1d0c9b8a71',
        inizio: '2026-12-17T16:30:00.000Z',
      }),
    ).toEqual({
      barbiereId: '1b6c3f8e-6a5e-4c3a-9a4e-2f1d0c9b8a71',
      inizio: new Date('2026-12-17T16:30:00.000Z'),
    });
  });

  it('scarta valori manipolati', () => {
    expect(parametriNuovo({ barbiere: "x' or 1=1", inizio: 'domani' })).toEqual({
      barbiereId: null,
      inizio: null,
    });
    expect(parametriNuovo({ barbiere: ['a', 'b'], inizio: ['2026-12-17T16:30:00Z'] })).toEqual({
      barbiereId: null,
      inizio: null,
    });
    // Non su un multiplo di 5 minuti: non è un inizio valido.
    expect(parametriNuovo({ inizio: '2026-12-17T16:32:00.000Z' }).inizio).toBeNull();
    expect(parametriNuovo({})).toEqual({ barbiereId: null, inizio: null });
  });
});

describe('testi delle righe', () => {
  const adesso = new Date('2026-12-14T10:00:00Z');

  it('servizio con durata e prezzo', () => {
    expect(testoServizio('Taglio', 30, 1800)).toBe('Taglio, 30 min, 18\u00a0€');
    expect(testoServizio('Colore', 90, 4550)).toBe('Colore, 1 h 30 min, 45,50\u00a0€');
  });

  it('quando, con l’anno solo se cambia', () => {
    expect(testoQuando(new Date('2026-12-17T16:30:00Z'), roma, adesso)).toBe(
      'Giovedì 17 dicembre alle 17:30',
    );
    expect(testoQuando(new Date('2027-01-05T08:05:00Z'), roma, adesso)).toBe(
      'Martedì 5 gennaio 2027 alle 9:05',
    );
  });
});

describe('spazio toccato nella griglia', () => {
  it('il quarto d’ora sotto il dito, dentro la colonna', () => {
    // Colonna dalle 9 alle 20, 2 punti per minuto.
    expect(quartoToccato(0, 2, 540, 1200)).toBe(540);
    expect(quartoToccato(29, 2, 540, 1200)).toBe(540);
    expect(quartoToccato(30, 2, 540, 1200)).toBe(555);
    expect(quartoToccato(-10, 2, 540, 1200)).toBe(540);
    expect(quartoToccato(99999, 2, 540, 1200)).toBe(1185);
    expect(quartoToccato(Number.NaN, 2, 540, 1200)).toBe(540);
    expect(quartoToccato(30, 0, 540, 1200)).toBe(540);
  });

  const adesso = new Date('2026-12-14T10:41:20Z'); // 11:41 a Roma
  const spazio = (minuti: number, giorno = '2026-12-14') => ({ barbiereId: 'b', giorno, minuti });

  it('un quarto futuro resta com’è', () => {
    expect(inizioDelloSpazio(spazio(12 * 60), roma, adesso)?.toISOString()).toBe(
      '2026-12-14T11:00:00.000Z',
    );
  });

  it('il quarto che sta passando diventa i prossimi 5 minuti', () => {
    expect(inizioDelloSpazio(spazio(11 * 60 + 30), roma, adesso)?.toISOString()).toBe(
      '2026-12-14T10:45:00.000Z',
    );
  });

  it('un quarto passato, un giorno passato o un’ora che non esiste: niente', () => {
    expect(inizioDelloSpazio(spazio(11 * 60 + 15), roma, adesso)).toBeNull();
    expect(inizioDelloSpazio(spazio(12 * 60, '2026-12-13'), roma, adesso)).toBeNull();
    expect(inizioDelloSpazio(spazio(2 * 60 + 15, '2027-03-28'), roma, adesso)).toBeNull();
  });
});
