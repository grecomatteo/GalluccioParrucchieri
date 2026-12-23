// Il fisso visto dal dettaglio (PR 17): lettura della serie anche rovinata, stato, riga "Fisso",
// quando proporre il rinnovo (dieci giorni, non undici) e da dove riparte (cambio dell'ora, ora
// che non esiste, serie finita da tempo), giorno del cambio, permessi delle azioni, chiamate a
// `cambia_serie` e `ferma_serie`. Dalla revisione finale (0051): rinnovo dalla griglia della serie
// e non dall'ultima data spostata, serie già rinnovata, giorno del cambio e primo giorno permesso,
// ora della serie nel cambio, prossima mezzanotte, testo delle date prese nel frattempo.
import {
  cambiaSerie,
  daJsonDettaglio,
  fermaSerie,
  giornoDelCambio,
  inizioDelCambio,
  inizioRinnovo,
  primoGiornoDelCambio,
  prossimaMezzanotte,
  testoDatePrese,
  puoCambiareSerie,
  puoFermareSerie,
  puoRinnovare,
  rigaFisso,
  rinnovoDa,
  statoSerie,
  testoRinnovo,
  type SerieDelDettaglio,
} from '@/lib/gestionale';
import type { ClientSupabase } from '@/lib/supabase';

const fuso = 'Europe/Rome';
const serieId = '2b6f5c3e-8a7d-4e1f-9c0b-1a2b3c4d5e6f';

const base: SerieDelDettaglio = {
  id: serieId,
  barbiereId: 'b9',
  servizioId: 's9',
  ogniSettimane: 2,
  giornoSettimana: 4,
  ora: '17:30',
  dal: '2026-12-10',
  finoAl: '2027-05-27',
  fermata: false,
  sostituitaDa: null,
  rinnovataDa: null,
  prossimi: 12,
  ultimo: new Date('2027-05-27T15:30:00Z'),
  precedente: new Date('2026-12-10T16:30:00Z'),
};

function dettaglio(campi: Record<string, unknown> = {}, serie: unknown = undefined) {
  return daJsonDettaglio({
    id: 'a1',
    barbiere_id: 'b1',
    servizio_id: 's1',
    inizio: '2026-12-17T16:30:00Z',
    fine: '2026-12-17T17:00:00Z',
    stato: 'prenotato',
    aggiornato_il: '2026-12-02T17:04:05.123456+00:00',
    serie_id: serieId,
    serie:
      serie === undefined
        ? {
            id: serieId,
            barbiere_id: 'b9',
            servizio_id: 's9',
            giorno_settimana: 4,
            ora: '17:30',
            ogni_settimane: 2,
            dal: '2026-12-10',
            fino_al: '2027-05-27',
            fermata_il: null,
            sostituita_da: null,
            rinnovata_da: null,
            prossimi: 12,
            ultimo: '2027-05-27T15:30:00Z',
            precedente: '2026-12-10T16:30:00Z',
          }
        : serie,
    cliente: { tipo: 'app', id: 'c1', nome: 'Marco' },
    ...campi,
  });
}

describe('lettura della serie', () => {
  it('legge ogni campo', () => {
    expect(dettaglio().serie).toEqual(base);
  });

  it('campi rovinati: restano cadenza e giorno, il resto vuoto', () => {
    const s = dettaglio(
      {},
      {
        id: 7,
        giorno_settimana: 4,
        ogni_settimane: 2,
        ora: '25:00',
        dal: 'ieri',
        fino_al: '2027-5-27',
        fermata_il: '',
        sostituita_da: 3,
        rinnovata_da: ['x'],
        barbiere_id: '',
        servizio_id: {},
        prossimi: -2,
        ultimo: 'domani',
        precedente: 12,
      },
    ).serie;
    expect(s).toEqual({
      id: null,
      barbiereId: null,
      servizioId: null,
      ogniSettimane: 2,
      giornoSettimana: 4,
      ora: null,
      dal: null,
      finoAl: null,
      fermata: false,
      sostituitaDa: null,
      rinnovataDa: null,
      prossimi: 0,
      ultimo: null,
      precedente: null,
    });
    expect(rigaFisso(s as SerieDelDettaglio, 2026)).toBe('Ogni 2 settimane, il giovedì');
  });

  it('cadenza o giorno impossibili: nessuna serie', () => {
    expect(dettaglio({}, { ogni_settimane: 0, giorno_settimana: 4 }).serie).toBeNull();
    expect(dettaglio({}, { ogni_settimane: 1, giorno_settimana: 8 }).serie).toBeNull();
    expect(dettaglio({}, 'serie').serie).toBeNull();
  });
});

describe('stato e riga', () => {
  it.each([
    [{}, 'attiva', 'Ogni 2 settimane, il giovedì · fino al Gio 27 mag 2027'],
    [{ prossimi: 0 }, 'finita', 'Ogni 2 settimane, il giovedì · finito'],
    [{ fermata: true, prossimi: 0 }, 'fermata', 'Ogni 2 settimane, il giovedì · fermato'],
    // Cambiata vince su fermata: le date nuove sono della serie dopo.
    [{ fermata: true, sostituitaDa: 'x' }, 'cambiata', 'Ogni 2 settimane, il giovedì · cambiato'],
    [{ finoAl: null }, 'attiva', 'Ogni 2 settimane, il giovedì'],
    // Rinnovata: le date dopo sono del rinnovo, la fine di questa serie non dice più niente.
    [{ rinnovataDa: 'r' }, 'attiva', 'Ogni 2 settimane, il giovedì · rinnovato'],
    [{ rinnovataDa: 'r', prossimi: 0 }, 'finita', 'Ogni 2 settimane, il giovedì · rinnovato'],
  ])('%j → %s', (campi, stato, riga) => {
    const s = { ...base, ...campi };
    expect(statoSerie(s)).toBe(stato);
    expect(rigaFisso(s, 2026)).toBe(riga);
  });

  it('fine nello stesso anno senza anno', () => {
    expect(rigaFisso({ ...base, finoAl: '2026-12-31' }, 2026)).toBe(
      'Ogni 2 settimane, il giovedì · fino al Gio 31 dic',
    );
  });
});

describe('rinnovo', () => {
  it('dieci giorni prima dell’ultima data sì, undici no (a mezzanotte di Roma)', () => {
    // 16 maggio 23:59 a Roma: undici giorni. 17 maggio 00:00: dieci.
    expect(rinnovoDa(base, new Date('2027-05-16T21:59:00Z'), fuso)).toBeNull();
    expect(rinnovoDa(base, new Date('2027-05-16T22:00:00Z'), fuso)).toBe('2027-05-27');
  });

  it('anche finita, mai fermata o cambiata o senza ultima data', () => {
    const dopo = new Date('2027-06-10T10:00:00Z');
    expect(rinnovoDa({ ...base, prossimi: 0 }, dopo, fuso)).toBe('2027-05-27');
    expect(rinnovoDa({ ...base, fermata: true }, dopo, fuso)).toBeNull();
    expect(rinnovoDa({ ...base, sostituitaDa: 'x' }, dopo, fuso)).toBeNull();
    // Già rinnovata (0051): niente secondo rinnovo, né finita né a dieci giorni.
    expect(rinnovoDa({ ...base, rinnovataDa: 'r' }, dopo, fuso)).toBeNull();
    expect(
      rinnovoDa({ ...base, rinnovataDa: 'r' }, new Date('2027-05-20T10:00:00Z'), fuso),
    ).toBeNull();
    expect(rinnovoDa({ ...base, ultimo: null }, dopo, fuso)).toBeNull();
    expect(rinnovoDa({ ...base, id: null }, dopo, fuso)).toBeNull();
  });

  it('riparte dalla data dopo la fine, alla stessa ora anche dopo il cambio dell’ora', () => {
    // Fine giovedì 18 marzo 2027 17:30 (ora solare, 16:30Z); dopo due settimane è ora legale.
    const s = {
      ...base,
      dal: '2027-01-07',
      finoAl: '2027-03-18',
      ultimo: new Date('2027-03-18T16:30:00Z'),
    };
    expect(inizioRinnovo(s, new Date('2027-03-10T10:00:00Z'), fuso)).toEqual(
      new Date('2027-04-01T15:30:00Z'),
    );
  });

  it('dalla griglia della serie, non dall’ultima data spostata con "Solo questo"', () => {
    // L'ultima (18 marzo) spostata a sabato 20 alle 10, o annullata: il rinnovo resta il 1° aprile.
    const s = { ...base, dal: '2027-01-07', finoAl: '2027-03-18' };
    const adesso = new Date('2027-03-10T10:00:00Z');
    expect(inizioRinnovo({ ...s, ultimo: new Date('2027-03-20T09:00:00Z') }, adesso, fuso)).toEqual(
      new Date('2027-04-01T15:30:00Z'),
    );
    expect(inizioRinnovo({ ...s, ultimo: new Date('2027-03-04T16:30:00Z') }, adesso, fuso)).toEqual(
      new Date('2027-04-01T15:30:00Z'),
    );
    // Una fine che non cade sulla griglia (accorciata a mano): la prima data dopo, sulla griglia.
    expect(inizioRinnovo({ ...s, finoAl: '2027-03-22' }, adesso, fuso)).toEqual(
      new Date('2027-04-01T15:30:00Z'),
    );
  });

  it('serie finita da tempo: la prima data della cadenza ancora davanti', () => {
    const s = {
      ...base,
      dal: '2026-12-10',
      finoAl: '2027-01-07',
      ultimo: new Date('2027-01-07T16:30:00Z'),
      prossimi: 0,
    };
    // Il 1° febbraio la cadenza dà 21 gennaio (passato) e poi 4 febbraio.
    expect(inizioRinnovo(s, new Date('2027-02-01T10:00:00Z'), fuso)).toEqual(
      new Date('2027-02-04T16:30:00Z'),
    );
  });

  it('ora che quel giorno non esiste, o dati mancanti: null', () => {
    // 02:30 di domenica 28 marzo 2027 a Roma non esiste.
    const s = {
      ...base,
      ogniSettimane: 1,
      giornoSettimana: 7,
      ora: '02:30',
      dal: '2027-03-14',
      finoAl: '2027-03-21',
      ultimo: new Date('2027-03-21T01:30:00Z'),
    };
    expect(inizioRinnovo(s, new Date('2027-03-20T10:00:00Z'), fuso)).toBeNull();
    expect(inizioRinnovo({ ...base, ora: null }, new Date(), fuso)).toBeNull();
    expect(inizioRinnovo({ ...base, dal: null }, new Date(), fuso)).toBeNull();
    expect(inizioRinnovo({ ...base, finoAl: null }, new Date(), fuso)).toBeNull();
    // Fine prima dell'inizio (risposta rovinata): null, non un giro di 80 passi.
    expect(inizioRinnovo({ ...base, finoAl: '2026-12-01' }, new Date(), fuso)).toBeNull();
  });

  it('testo', () => {
    expect(testoRinnovo('2027-05-27', '2027-05-20', 2027)).toBe('Finisce il 27 maggio');
    expect(testoRinnovo('2027-05-27', '2027-05-27', 2027)).toBe('Finisce il 27 maggio');
    expect(testoRinnovo('2027-05-27', '2027-05-28', 2026)).toBe('È finito il 27 maggio 2027');
    expect(testoRinnovo('rotto', '2027-05-28', 2027)).toBe('Finisce presto');
  });
});

describe('giorno del cambio', () => {
  it('quello dell’appuntamento aperto, nel fuso del salone', () => {
    expect(giornoDelCambio(new Date('2026-12-17T16:30:00Z'), fuso)).toBe('2026-12-17');
    // Mezzanotte di Roma, non UTC: 23:30Z del 16 è già il 17.
    expect(giornoDelCambio(new Date('2026-12-16T23:30:00Z'), fuso)).toBe('2026-12-17');
  });

  it('primo giorno permesso: il giorno dopo la data precedente, o nessun limite', () => {
    expect(primoGiornoDelCambio(base, fuso)).toBe('2026-12-11');
    // La precedente alle 23:30 di Roma del 31 dicembre: il limite è il 1° gennaio.
    expect(
      primoGiornoDelCambio({ ...base, precedente: new Date('2026-12-31T22:30:00Z') }, fuso),
    ).toBe('2027-01-01');
    expect(primoGiornoDelCambio({ ...base, precedente: null }, fuso)).toBeNull();
  });

  it('parte all’ora della serie nel giorno di questo appuntamento', () => {
    // Questo spostato con "Solo questo" alle 10 dello stesso giovedì: si riparte dalle 17:30.
    const d = dettaglio({ inizio: '2026-12-17T09:00:00Z', fine: '2026-12-17T09:30:00Z' });
    const prima = new Date('2026-12-14T10:00:00Z');
    expect(inizioDelCambio(d, prima, fuso)).toEqual(new Date('2026-12-17T16:30:00Z'));
    // Le 17:30 di quel giorno già passate: resta l'ora dell'appuntamento.
    expect(inizioDelCambio(d, new Date('2026-12-17T17:00:00Z'), fuso)).toEqual(d.inizio);
    // Senza l'ora della serie (risposta rovinata): l'ora dell'appuntamento.
    const rotto = dettaglio(
      { inizio: '2026-12-17T09:00:00Z' },
      { ogni_settimane: 2, giorno_settimana: 4 },
    );
    expect(inizioDelCambio(rotto, prima, fuso)).toEqual(rotto.inizio);
  });
});

describe('prossima mezzanotte e date prese', () => {
  it('la mezzanotte del salone dopo adesso, anche quando cambia l’ora', () => {
    expect(prossimaMezzanotte(new Date('2026-12-17T16:30:00Z'), fuso)).toEqual(
      new Date('2026-12-17T23:00:00Z'),
    );
    // 27 marzo 2027 sera (ora solare): la mezzanotte del 28 è ancora alle 23:00Z.
    expect(prossimaMezzanotte(new Date('2027-03-27T20:00:00Z'), fuso)).toEqual(
      new Date('2027-03-27T23:00:00Z'),
    );
    // 28 marzo (ora legale): la mezzanotte del 29 è alle 22:00Z.
    expect(prossimaMezzanotte(new Date('2027-03-28T12:00:00Z'), fuso)).toEqual(
      new Date('2027-03-28T22:00:00Z'),
    );
  });

  it('dice quante date sono state prese, solo se ne mancano', () => {
    expect(testoDatePrese(24, 26)).toBe('Salvati 24 su 26: 2 date sono state prese nel frattempo.');
    expect(testoDatePrese(25, 26)).toBe('Salvati 25 su 26: 1 data è stata presa nel frattempo.');
    expect(testoDatePrese(1, 2)).toBe('Salvato 1 su 2: 1 data è stata presa nel frattempo.');
    expect(testoDatePrese(26, 26)).toBeNull();
    // Più di quelle promesse (fuori orario confermato dopo): niente avviso.
    expect(testoDatePrese(27, 26)).toBeNull();
    expect(testoDatePrese(Number.NaN, 26)).toBeNull();
  });
});

describe('permessi delle azioni', () => {
  const prima = new Date('2026-12-14T10:00:00Z');
  it('cambiare: serie attiva, con cliente, appuntamento non iniziato', () => {
    expect(puoCambiareSerie(dettaglio(), prima)).toBe(true);
    expect(puoCambiareSerie(dettaglio(), new Date('2026-12-17T16:30:00Z'))).toBe(false);
    expect(puoCambiareSerie(dettaglio({ cliente: null }), prima)).toBe(false);
    expect(puoCambiareSerie(dettaglio({ stato: 'annullato' }), prima)).toBe(false);
  });

  it('fermare: serie attiva, anche da un appuntamento passato o senza cliente', () => {
    expect(puoFermareSerie(dettaglio({ stato: 'svolto', cliente: null }))).toBe(true);
    expect(puoFermareSerie(dettaglio({}, null))).toBe(false);
  });

  it('rinnovare: a dieci giorni dalla fine, con cliente', () => {
    const vicino = new Date('2027-05-20T10:00:00Z');
    expect(puoRinnovare(dettaglio(), prima, fuso)).toBe(false);
    expect(puoRinnovare(dettaglio(), vicino, fuso)).toBe(true);
    expect(puoRinnovare(dettaglio({ cliente: null }), vicino, fuso)).toBe(false);
  });
});

describe('chiamate', () => {
  function finto(data: unknown, error: unknown = null) {
    const rpc = jest.fn().mockResolvedValue({ data, error });
    return { rpc, client: { rpc } as unknown as ClientSupabase };
  }

  it('cambia_serie con il giorno del cambio, senza l’id del dettaglio', async () => {
    const { rpc, client } = finto({ serie_id: 's2', creati: 9, annullati: 10, saltate: [] });
    const esito = await cambiaSerie(client, {
      serieId,
      daData: '2026-12-17',
      appuntamentoId: 'a1',
      servizioId: 's1',
      barbiereId: 'b1',
      inizio: new Date('2026-12-17T16:30:00Z'),
      ogniSettimane: 1,
      finoAl: '2027-05-27',
    });
    expect(esito).toEqual({ serieId: 's2', creati: 9, primoInizio: null });
    expect(rpc).toHaveBeenCalledWith('cambia_serie', {
      serie_id: serieId,
      da_data: '2026-12-17',
      servizio_id: 's1',
      barbiere_id: 'b1',
      inizio: '2026-12-17T16:30:00.000Z',
      ogni_settimane: 1,
      fino_al: '2027-05-27',
      fuori_orario_ok: false,
    });
  });

  it('legge l’inizio del primo creato, e ne ignora uno rovinato', async () => {
    const p = {
      serieId,
      daData: '2026-12-17',
      appuntamentoId: 'a1',
      servizioId: 's1',
      barbiereId: 'b1',
      inizio: new Date('2026-12-17T16:30:00Z'),
      ogniSettimane: 1 as const,
      finoAl: '2027-05-27',
    };
    const buono = finto({ serie_id: 's2', creati: 2, primo_inizio: '2026-12-24T16:30:00+00:00' });
    expect((await cambiaSerie(buono.client, p)).primoInizio).toEqual(
      new Date('2026-12-24T16:30:00Z'),
    );
    const rotto = finto({ serie_id: 's2', creati: 2, primo_inizio: 'domani' });
    expect((await cambiaSerie(rotto.client, p)).primoInizio).toBeNull();
  });

  it('cambia_serie: errore e risposta vuota si fermano', async () => {
    const p = {
      serieId,
      daData: '2026-12-17',
      appuntamentoId: 'a1',
      servizioId: 's1',
      barbiereId: 'b1',
      inizio: new Date(),
      ogniSettimane: 1 as const,
      finoAl: '2027-05-27',
    };
    await expect(cambiaSerie(finto(null, { code: 'P0001' }).client, p)).rejects.toEqual({
      code: 'P0001',
    });
    await expect(cambiaSerie(finto(null).client, p)).rejects.toThrow();
  });

  it('ferma_serie da oggi: quanti ne annulla, un numero strano vale zero', async () => {
    const { rpc, client } = finto(4);
    expect(await fermaSerie(client, { serieId, appuntamentoId: 'a1' })).toBe(4);
    expect(rpc).toHaveBeenCalledWith('ferma_serie', { serie_id: serieId });
    expect(await fermaSerie(finto('tanti').client, { serieId, appuntamentoId: 'a1' })).toBe(0);
    await expect(
      fermaSerie(finto(null, { code: 'P0001' }).client, { serieId, appuntamentoId: 'a1' }),
    ).rejects.toEqual({ code: 'P0001' });
  });
});
