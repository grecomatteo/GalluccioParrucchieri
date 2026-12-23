// Gli appuntamenti fissi (schermata 28): i conti sulle date come li fa il server (mesi che finiscono
// prima, 29 febbraio, fine scelta che non vale più), i testi di cadenze ed esiti, la lettura
// dell'anteprima (anche malformata) e i parametri mandati a `anteprima_serie` e `crea_serie`.
import {
  aggiungiMesi,
  creaSerie,
  daJsonAnteprima,
  erroreDelSalone,
  finoEffettivo,
  finoMassimo,
  finoProposto,
  giornoSettimanaDi,
  leggiAnteprimaSerie,
  nomeCadenza,
  quantiDaCreare,
  riepilogoAnteprima,
  testoCadenza,
  testoEsito,
  testoGiornoBreve,
  testoGiornoLungo,
  titoloSalvaSerie,
} from '@/lib/gestionale';
import type { ClientSupabase } from '@/lib/supabase';

describe('aggiungiMesi, come date + interval di Postgres', () => {
  it.each([
    ['2026-12-17', 6, '2027-06-17'],
    ['2026-08-31', 6, '2027-02-28'],
    ['2027-08-31', 6, '2028-02-29'],
    ['2028-02-29', 12, '2029-02-28'],
    ['2026-01-31', 1, '2026-02-28'],
    ['2026-03-31', 1, '2026-04-30'],
    ['2026-12-31', 12, '2027-12-31'],
    ['2026-06-15', 0, '2026-06-15'],
  ])('%s più %i mesi è %s', (giorno, mesi, atteso) => {
    expect(aggiungiMesi(giorno, mesi)).toBe(atteso);
  });

  it('un giorno che non esiste o mesi non interi danno null', () => {
    expect(aggiungiMesi('2026-02-30', 6)).toBeNull();
    expect(aggiungiMesi('ieri', 6)).toBeNull();
    expect(aggiungiMesi('2026-12-17', 1.5)).toBeNull();
  });
});

describe('fino a quando', () => {
  it('proposta a sei mesi, massimo a dodici', () => {
    expect(finoProposto('2026-12-17')).toBe('2027-06-17');
    expect(finoMassimo('2026-12-17')).toBe('2027-12-17');
  });

  it('la fine scelta vale se sta tra la prima data e dodici mesi dopo', () => {
    expect(finoEffettivo('2027-03-01', '2026-12-17')).toBe('2027-03-01');
    expect(finoEffettivo('2026-12-17', '2026-12-17')).toBe('2026-12-17');
    expect(finoEffettivo('2027-12-17', '2026-12-17')).toBe('2027-12-17');
  });

  it('oltre i dodici mesi, prima della prima data o malformata torna la proposta', () => {
    expect(finoEffettivo('2027-12-18', '2026-12-17')).toBe('2027-06-17');
    expect(finoEffettivo('2026-12-16', '2026-12-17')).toBe('2027-06-17');
    expect(finoEffettivo('2027-02-30', '2026-12-17')).toBe('2027-06-17');
    expect(finoEffettivo(null, '2026-12-17')).toBe('2027-06-17');
  });
});

describe('testi', () => {
  it('cadenze', () => {
    expect(testoCadenza(1, 4)).toBe('Ogni giovedì');
    expect(testoCadenza(2, 4)).toBe('Ogni 2 settimane, il giovedì');
    expect(testoCadenza(4, 7)).toBe('Ogni 4 settimane, il domenica');
    expect(nomeCadenza(1)).toBe('Ogni settimana');
    expect(nomeCadenza(3)).toBe('Ogni 3 settimane');
  });

  it('giorni', () => {
    expect(giornoSettimanaDi('2026-12-17')).toBe(4);
    expect(giornoSettimanaDi('2026-12-20')).toBe(7);
    expect(giornoSettimanaDi('2026-12-21')).toBe(1);
    expect(testoGiornoLungo('2027-06-17', 2026)).toBe('Giovedì 17 giugno 2027');
    expect(testoGiornoLungo('2026-12-24', 2026)).toBe('Giovedì 24 dicembre');
    expect(testoGiornoBreve('2026-12-24', 2026)).toBe('Gio 24 dic');
    expect(testoGiornoBreve('2027-01-07', 2026)).toBe('Gio 7 gen 2027');
  });

  it('esiti', () => {
    expect(testoEsito({ esito: 'libero', con: null }, 'Luigi')).toEqual({
      testo: 'Libero',
      tono: 'libero',
    });
    expect(testoEsito({ esito: 'chiuso', con: null }, 'Luigi').testo).toBe('Salone chiuso: salta');
    expect(testoEsito({ esito: 'assente', con: null }, 'Luigi').testo).toBe('Luigi assente: salta');
    expect(testoEsito({ esito: 'occupato', con: 'Bruno V.' }, 'Luigi').testo).toBe(
      'Occupato da Bruno V.: non lo creo',
    );
    expect(testoEsito({ esito: 'occupato', con: null }, 'Luigi').testo).toBe(
      'Occupato: non lo creo',
    );
    expect(testoEsito({ esito: 'fuori_orario', con: null }, 'Luigi')).toEqual({
      testo: 'Fuori orario',
      tono: 'avviso',
    });
    expect(testoEsito({ esito: 'ora_non_valida', con: null }, 'Luigi').tono).toBe('salta');
    expect(testoEsito({ esito: 'passato', con: null }, 'Luigi').tono).toBe('salta');
    expect(testoEsito({ esito: 'servizio_non_disponibile', con: null }, 'Luigi').tono).toBe(
      'salta',
    );
    // Un esito nuovo del server non diventa mai "Libero".
    expect(testoEsito({ esito: 'sconosciuto', con: null }, 'Luigi')).toEqual({
      testo: 'Salta',
      tono: 'salta',
    });
  });

  it('pulsante e riepilogo', () => {
    expect(titoloSalvaSerie(1)).toBe('Salva 1 appuntamento');
    expect(titoloSalvaSerie(28)).toBe('Salva 28 appuntamenti');
    expect(quantiDaCreare({ libere: 25, fuoriOrario: 3 }, false)).toBe(25);
    expect(quantiDaCreare({ libere: 25, fuoriOrario: 3 }, true)).toBe(28);
    expect(riepilogoAnteprima({ libere: 25, fuoriOrario: 0, saltate: 3 })).toBe(
      '28 date: 25 libere, 3 saltano.',
    );
    expect(riepilogoAnteprima({ libere: 1, fuoriOrario: 2, saltate: 1 })).toBe(
      '4 date: 1 libera, 2 fuori orario, 1 salta.',
    );
    expect(riepilogoAnteprima({ libere: 1, fuoriOrario: 0, saltate: 0 })).toBe('1 data: 1 libera.');
  });

  it('errori delle serie', () => {
    expect(erroreDelSalone({ code: 'P0001', hint: 'nessuna_data' }).titolo).toBe(
      'Nessuna data è più libera',
    );
    expect(erroreDelSalone({ code: 'P0001', hint: 'serie_finita' }).azione).toBe('ricarica');
    expect(erroreDelSalone({ code: 'P0001', hint: 'serie_sostituita' }).azione).toBe('ricarica');
  });
});

const json = {
  giorno_settimana: 4,
  ora: '12:30',
  ogni_settimane: 1,
  dal: '2026-12-17',
  fino_al: '2026-12-31',
  conteggi: { libero: 1, fuori_orario: 1, saltate: 1 },
  date: [
    { giorno: '2026-12-17', inizio: '2026-12-17T11:30:00+00:00', esito: 'libero', con: null },
    {
      giorno: '2026-12-24',
      inizio: '2026-12-24T11:30:00+00:00',
      esito: 'occupato',
      con: ' Bruno V. ',
    },
    { giorno: '2026-12-31', inizio: '2026-12-31T11:30:00+00:00', esito: 'fuori_orario', con: null },
  ],
};

describe('daJsonAnteprima', () => {
  it('legge conteggi e date', () => {
    const a = daJsonAnteprima(json);
    expect(a).toMatchObject({
      giornoSettimana: 4,
      ora: '12:30',
      libere: 1,
      fuoriOrario: 1,
      saltate: 1,
    });
    expect(a.date[1]).toEqual({
      giorno: '2026-12-24',
      inizio: new Date('2026-12-24T11:30:00Z'),
      esito: 'occupato',
      con: 'Bruno V.',
    });
  });

  it.each([
    ['nulla', null],
    ['senza conteggi', { ...json, conteggi: null }],
    ['conteggio negativo', { ...json, conteggi: { libero: -1, fuori_orario: 0, saltate: 0 } }],
    ['giorno della settimana 8', { ...json, giorno_settimana: 8 }],
    ['fine malformata', { ...json, fino_al: '2026-13-01' }],
    ['date non elenco', { ...json, date: {} }],
    ['data senza inizio', { ...json, date: [{ giorno: '2026-12-17', esito: 'libero' }] }],
    ['data con esito numero', { ...json, date: [{ ...json.date[0], esito: 3 }] }],
  ])('rifiuta una risposta %s', (_n, v) => {
    expect(() => daJsonAnteprima(v)).toThrow();
  });
});

describe('le chiamate', () => {
  function finto(data: unknown, error: unknown = null) {
    const rpc = jest.fn().mockResolvedValue({ data, error });
    return { rpc, client: { rpc } as unknown as ClientSupabase };
  }
  const r = {
    servizioId: 'taglio',
    barbiereId: 'luigi',
    inizio: new Date('2026-12-17T11:30:00Z'),
    ogniSettimane: 2 as const,
    finoAl: '2027-06-17',
  };

  it('anteprima per un cliente dell’app, una scheda o un nome nuovo', async () => {
    const { rpc, client } = finto(json);
    await leggiAnteprimaSerie(client, { tipo: 'app', clienteId: 'franco' }, r);
    expect(rpc).toHaveBeenLastCalledWith('anteprima_serie', {
      cliente_id: 'franco',
      cliente_senza_app_id: null,
      servizio_id: 'taglio',
      barbiere_id: 'luigi',
      inizio: '2026-12-17T11:30:00.000Z',
      ogni_settimane: 2,
      fino_al: '2027-06-17',
    });
    await leggiAnteprimaSerie(client, { tipo: 'senza_app', schedaId: 'gino' }, r);
    expect(rpc.mock.lastCall?.[1]).toMatchObject({
      cliente_id: null,
      cliente_senza_app_id: 'gino',
    });
    await leggiAnteprimaSerie(client, null, r, 'serie-vecchia');
    expect(rpc.mock.lastCall?.[1]).toMatchObject({
      cliente_id: null,
      cliente_senza_app_id: null,
      sostituisce: 'serie-vecchia',
    });
  });

  it('crea una serie per un nome nuovo con il JSON del nuovo appuntamento', async () => {
    const { rpc, client } = finto({ serie_id: 's1', creati: 12, saltate: [] });
    const esito = await creaSerie(client, {
      ...r,
      chi: {
        tipo: 'nuovo',
        nome: ' Ugo ',
        cognome: '',
        telefono: '+393475550101',
        creaComunque: true,
      },
      fuoriOrarioOk: true,
    });
    expect(esito).toEqual({ serieId: 's1', creati: 12, primoInizio: null });
    expect(rpc).toHaveBeenCalledWith('crea_serie', {
      cliente_id: null,
      cliente_senza_app_id: null,
      nuovo_cliente: { nome: 'Ugo', cognome: null, telefono: '+393475550101', crea_comunque: true },
      servizio_id: 'taglio',
      barbiere_id: 'luigi',
      inizio: '2026-12-17T11:30:00.000Z',
      ogni_settimane: 2,
      fino_al: '2027-06-17',
      fuori_orario_ok: true,
    });
  });

  it('per un cliente dell’app niente nuovo_cliente; errore e risposta vuota si fermano', async () => {
    const { rpc, client } = finto({ serie_id: 's1', creati: 1 });
    await creaSerie(client, { ...r, chi: { tipo: 'app', clienteId: 'franco' } });
    expect(rpc.mock.lastCall?.[1]).not.toHaveProperty('nuovo_cliente');
    expect(rpc.mock.lastCall?.[1]).toMatchObject({ cliente_id: 'franco', fuori_orario_ok: false });
    await expect(
      creaSerie(finto(null, { code: 'P0001', hint: 'nessuna_data' }).client, {
        ...r,
        chi: { tipo: 'app', clienteId: 'franco' },
      }),
    ).rejects.toMatchObject({ hint: 'nessuna_data' });
    await expect(
      creaSerie(finto({}).client, { ...r, chi: { tipo: 'app', clienteId: 'franco' } }),
    ).rejects.toThrow('Appuntamento fisso senza risposta');
  });
});
