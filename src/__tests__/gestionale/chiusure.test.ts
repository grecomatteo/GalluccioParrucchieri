// Chiusure (0035): date nel fuso del salone anche nei giorni del cambio dell'ora, testi
// dell'elenco, del pulsante e del messaggio ai clienti (uguale a quello del postino, mai il
// motivo), letture difensive, stallo ripetuto una volta sola, festività, errori.
import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import {
  anteprimaMessaggio,
  chiManca,
  chiudiEAnnulla,
  chiudiFestivita,
  erroreChiusura,
  giornateIntere,
  giorniToccati,
  giornoNelFuso,
  istanteNelFuso,
  leggiAnteprima,
  leggiChiusure,
  leggiFestivita,
  leggiRiepilogo,
  leggiRiepilogoChiusura,
  periodoDaChiudere,
  riapriChiusura,
  testoCoinvolti,
  testoConteggi,
  testoEmailDomani,
  testoFestivita,
  testoPeriodo,
  testoPulsanteChiudi,
  testoSenzaApp,
} from '@/lib/gestionale';

const fuso = 'Europe/Rome';

describe('date nel fuso del salone', () => {
  it('mezzanotte e un’ora qualsiasi, in inverno e in estate', () => {
    expect(istanteNelFuso('2026-12-10', 0, fuso).toISOString()).toBe('2026-12-09T23:00:00.000Z');
    expect(istanteNelFuso('2026-12-10', 9 * 60 + 30, fuso).toISOString()).toBe(
      '2026-12-10T08:30:00.000Z',
    );
    expect(istanteNelFuso('2026-07-01', 0, fuso).toISOString()).toBe('2026-06-30T22:00:00.000Z');
  });

  it('i due giorni del cambio dell’ora: giornate di 23 e 25 ore', () => {
    const marzo = periodoDaChiudere('2027-03-28', '2027-03-28', null, fuso);
    expect(marzo.fine.getTime() - marzo.inizio.getTime()).toBe(23 * 3_600_000);
    const ottobre = periodoDaChiudere('2026-10-25', '2026-10-25', null, fuso);
    expect(ottobre.fine.getTime() - ottobre.inizio.getTime()).toBe(25 * 3_600_000);
    expect(istanteNelFuso('2027-03-28', 12 * 60, fuso).toISOString()).toBe(
      '2027-03-28T10:00:00.000Z',
    );
  });

  it('giornate intere fino alla mezzanotte dopo l’ultimo giorno, anche a fine anno', () => {
    const p = periodoDaChiudere('2026-12-31', '2027-01-01', null, fuso);
    expect(p.inizio.toISOString()).toBe('2026-12-30T23:00:00.000Z');
    expect(p.fine.toISOString()).toBe('2027-01-01T23:00:00.000Z');
    expect(giorniToccati(p.inizio, p.fine, fuso)).toBe(2);
    expect(giornateIntere(p.inizio, p.fine, fuso)).toBe(true);
  });

  it('alcune ore: dall’ora del primo giorno all’ora dell’ultimo', () => {
    const p = periodoDaChiudere('2026-12-10', '2026-12-10', { inizio: 540, fine: 780 }, fuso);
    expect(p.inizio.toISOString()).toBe('2026-12-10T08:00:00.000Z');
    expect(p.fine.toISOString()).toBe('2026-12-10T12:00:00.000Z');
    expect(giornateIntere(p.inizio, p.fine, fuso)).toBe(false);
    expect(giorniToccati(p.inizio, p.fine, fuso)).toBe(1);
    expect(giornoNelFuso(p.inizio, fuso)).toBe('2026-12-10');
  });
});

describe('testi', () => {
  const p = (dal: string, al: string, ore: { inizio: number; fine: number } | null = null) =>
    periodoDaChiudere(dal, al, ore, fuso);

  it('periodo: un giorno, più giorni nello stesso mese o a cavallo, alcune ore', () => {
    const uno = p('2026-12-10', '2026-12-10');
    expect(testoPeriodo(uno.inizio, uno.fine, fuso)).toBe('Giovedì 10 dicembre');
    const due = p('2026-12-10', '2026-12-11');
    expect(testoPeriodo(due.inizio, due.fine, fuso)).toBe('Gio 10 – ven 11 dicembre');
    const cavallo = p('2026-12-31', '2027-01-02');
    expect(testoPeriodo(cavallo.inizio, cavallo.fine, fuso)).toBe(
      'Gio 31 dicembre – sab 2 gennaio',
    );
    const ore = p('2026-12-10', '2026-12-10', { inizio: 540, fine: 780 });
    expect(testoPeriodo(ore.inizio, ore.fine, fuso)).toBe('Giovedì 10 dicembre, 9:00 – 13:00');
    const oreDue = p('2026-12-10', '2026-12-11', { inizio: 900, fine: 720 });
    expect(testoPeriodo(oreDue.inizio, oreDue.fine, fuso)).toBe(
      'Gio 10 15:00 – ven 11 dicembre 12:00',
    );
  });

  it('chi manca, conteggi, pulsante, coinvolti, email e senza app', () => {
    expect(chiManca('Luigi G.')).toBe('Luigi G. assente');
    expect(chiManca(null)).toBe('Salone chiuso');
    expect(testoConteggi({ avvisati: 7, riprenotato: 0, daChiamare: 2, anonimi: 0 })).toBe(
      '9 clienti avvisati, 2 da chiamare',
    );
    expect(testoConteggi({ avvisati: 1, riprenotato: 0, daChiamare: 0, anonimi: 0 })).toBe(
      '1 cliente avvisato',
    );
    expect(testoConteggi({ avvisati: 0, riprenotato: 0, daChiamare: 0, anonimi: 0 })).toBe(
      'Nessun appuntamento annullato',
    );
    expect(testoPulsanteChiudi(2, true, 9)).toBe('Chiudi 2 giorni e avvisa 9 clienti');
    expect(testoPulsanteChiudi(1, true, 1)).toBe('Chiudi 1 giorno e avvisa 1 cliente');
    expect(testoPulsanteChiudi(1, true, 0)).toBe('Chiudi 1 giorno');
    expect(testoPulsanteChiudi(1, false, 3)).toBe('Chiudi quelle ore e avvisa 3 clienti');
    expect(testoCoinvolti(0, true)).toBe('Nessun appuntamento in quei giorni');
    expect(testoCoinvolti(1, false)).toBe('1 appuntamento in quelle ore');
    expect(testoEmailDomani(0)).toBeNull();
    expect(testoEmailDomani(12)).toBe(
      '12 riceveranno la notifica subito e l’email domani mattina.',
    );
    expect(testoSenzaApp(0)).toBeNull();
    expect(testoSenzaApp(2)).toMatch(/^2 clienti non hanno l’app/);
  });

  it('il messaggio ai clienti è quello del postino, senza il motivo', () => {
    const a = {
      id: 'a1',
      barbiereId: 'b1',
      barbiere: 'Luigi',
      inizio: new Date('2026-12-10T16:30:00Z'),
      servizio: 'Taglio',
      cliente: 'Anna R.',
      conApp: true,
    };
    const adesso = new Date('2026-12-07T10:00:00Z');
    expect(anteprimaMessaggio(a, fuso, adesso)).toBe(
      'Giovedì 10 dicembre Luigi non c’è: salta il tuo appuntamento delle 17:30 (Taglio). Riprenota dall’app o chiamaci.',
    );
    expect(anteprimaMessaggio(a, fuso, new Date('2026-12-09T10:00:00Z'))).toMatch(/^Domani Luigi/);
    expect(anteprimaMessaggio(a, fuso, new Date('2026-12-10T07:00:00Z'))).toMatch(/^Oggi Luigi/);
    const unaDiNotte = { ...a, inizio: new Date('2027-01-05T00:00:00Z') };
    expect(anteprimaMessaggio(unaDiNotte, fuso, adesso)).toBe(
      'Martedì 5 gennaio 2027 Luigi non c’è: salta il tuo appuntamento dell’1:00 (Taglio). Riprenota dall’app o chiamaci.',
    );
  });

  it('festività', () => {
    expect(testoFestivita({ giorno: '2027-01-01', nome: 'Capodanno' })).toBe(
      'Venerdì 1 gennaio · Capodanno',
    );
  });
});

describe('letture', () => {
  it('anteprima con righe rovinate e numeri strani', () => {
    const a = leggiAnteprima({
      appuntamenti: [
        {
          id: 'a1',
          barbiere_id: 'b1',
          barbiere: ' Luigi ',
          inizio: '2026-12-10T08:30:00+00:00',
          servizio: 'Taglio',
          cliente: 'Anna R.',
          con_app: true,
        },
        { id: 'a2', inizio: 'non è una data' },
        null,
        'x',
      ],
      totale: 1,
      senza_app: -3,
      email_oggi: 1.7,
      email_domani: 'tante',
    });
    expect(a.appuntamenti).toHaveLength(1);
    expect(a.appuntamenti[0]).toMatchObject({ barbiere: 'Luigi', conApp: true });
    expect(a).toMatchObject({ totale: 1, senzaApp: 0, emailOggi: 1, emailDomani: 0 });
    expect(leggiAnteprima(null)).toEqual({
      appuntamenti: [],
      totale: 0,
      senzaApp: 0,
      emailOggi: 0,
      emailDomani: 0,
    });
  });

  it('riepilogo: stati sconosciuti diventano da chiamare, righe senza id saltate', () => {
    const r = leggiRiepilogo({
      id: 'c1',
      barbiere_id: null,
      inizio: '2026-12-09T23:00:00Z',
      fine: '2026-12-11T23:00:00Z',
      motivo: null,
      conteggi: { avvisati: 2, riprenotato: 1, da_chiamare: 1, anonimi: 0 },
      appuntamenti: [
        {
          appuntamento_id: 'a1',
          inizio: '2026-12-10T08:30:00Z',
          barbiere: 'Luigi',
          servizio: 'Taglio',
          nome: ' Anna Rossi ',
          telefono: '+393331112222',
          con_app: true,
          stato: 'riprenotato',
        },
        { appuntamento_id: 'a2', inizio: '2026-12-10T09:30:00Z', stato: 'letto', nome: '' },
        { inizio: '2026-12-10T09:30:00Z' },
      ],
    });
    expect(r?.barbiereId).toBeNull();
    expect(r?.motivo).toBe('');
    expect(r?.appuntamenti.map((a) => [a.nome, a.stato])).toEqual([
      ['Anna Rossi', 'riprenotato'],
      [null, 'da_chiamare'],
    ]);
    expect(leggiRiepilogo({ id: 'c1' })).toBeNull();
  });

  it('chiamate: argomenti e risposte', async () => {
    const finto = clientFinto({
      'rpc:chiusure_salone': {
        data: [
          {
            id: 'c1',
            barbiere_id: 'b1',
            inizio: '2026-12-09T23:00:00Z',
            fine: '2026-12-10T23:00:00Z',
            motivo: 'Assenza',
          },
          { id: 'c2' },
        ],
        error: null,
      },
      'rpc:riepilogo_chiusura': {
        data: null,
        error: { code: 'P0001', hint: 'non_trovato', message: 'x' },
      },
      'rpc:riapri_chiusura': { data: 'accorciata', error: null },
      'rpc:festivita_proposte': {
        data: [{ giorno: '2027-01-01', nome: 'Capodanno' }, { giorno: '1/1/2027' }],
        error: null,
      },
    });
    const elenco = await leggiChiusure(finto.client, '2026-11-10', '2027-12-10');
    expect(elenco.map((c) => c.id)).toEqual(['c1']);
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({ dal: '2026-11-10', al: '2027-12-10' });
    await expect(leggiRiepilogoChiusura(finto.client, 'c9')).resolves.toBeNull();
    await expect(riapriChiusura(finto.client, 'c1')).resolves.toBe('accorciata');
    await expect(leggiFestivita(finto.client, 2027)).resolves.toEqual([
      { giorno: '2027-01-01', nome: 'Capodanno' },
    ]);
  });
});

describe('chiudere', () => {
  const r = {
    barbiere: 'b1',
    inizio: new Date('2026-12-09T23:00:00Z'),
    fine: new Date('2026-12-11T23:00:00Z'),
    motivo: '  Assenza ',
  };

  it('argomenti e id; lo stallo si ripete una volta sola, in silenzio', async () => {
    const stallo = { data: null, error: { code: '40P01', message: 'deadlock detected' } };
    let volte = 0;
    const finto = clientFinto({
      'rpc:chiudi_e_annulla': () => (volte++ === 0 ? stallo : { data: 'c1', error: null }),
    });
    await expect(chiudiEAnnulla(finto.client, r)).resolves.toBe('c1');
    expect(finto.chiamate).toHaveLength(2);
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({
      barbiere_id: 'b1',
      inizio: '2026-12-09T23:00:00.000Z',
      fine: '2026-12-11T23:00:00.000Z',
      motivo: 'Assenza',
    });

    const sempre = clientFinto({ 'rpc:chiudi_e_annulla': stallo });
    await expect(chiudiEAnnulla(sempre.client, r)).rejects.toMatchObject({ code: '40P01' });
    expect(sempre.chiamate).toHaveLength(2);

    const strano = clientFinto({ 'rpc:chiudi_e_annulla': { data: 42, error: null } });
    await expect(chiudiEAnnulla(strano.client, r)).rejects.toBeTruthy();
  });

  it('festività: una chiusura del salone per giorno; al primo errore si ferma e dice quante', async () => {
    let volte = 0;
    const finto = clientFinto({
      'rpc:chiudi_e_annulla': () =>
        volte++ < 2
          ? { data: `c${volte}`, error: null }
          : { data: null, error: { code: 'P0001', hint: 'parametri_non_validi', message: 'x' } },
    });
    const errore = await chiudiFestivita(
      finto.client,
      ['2027-01-01', '2027-01-06', '2027-04-25'],
      fuso,
    ).catch((e: unknown) => e);
    expect(errore).toMatchObject({ chiuse: 2 });
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({
      barbiere_id: null,
      inizio: '2026-12-31T23:00:00.000Z',
      fine: '2027-01-01T23:00:00.000Z',
      motivo: '',
    });
  });

  it('errori: periodo, chiusura cambiata o finita, prenotazioni in arrivo, ruolo', () => {
    const p0001 = (hint: string) => ({ code: 'P0001', hint, message: hint });
    expect(erroreChiusura(p0001('parametri_non_validi')).azione).toBe('periodo');
    expect(erroreChiusura(p0001('non_trovato')).azione).toBe('ricarica');
    expect(erroreChiusura(p0001('gia_finita'))).toMatchObject({
      azione: 'ricarica',
      titolo: 'Questa chiusura è già finita',
    });
    expect(erroreChiusura(p0001('riprova'))).toMatchObject({ azione: 'generico' });
    expect(erroreChiusura({ code: '42501', message: 'x' }).azione).toBe('ruolo');
    expect(erroreChiusura(null).azione).toBe('generico');
  });
});
