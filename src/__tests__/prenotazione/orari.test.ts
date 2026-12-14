import {
  durateAllInizio,
  testoDurata,
  aggiungiGiorni,
  dataLocale,
  leggiOrariLiberi,
  leggiPrimiPostiLiberi,
  orariDellePagine,
  raggruppaPerGiorno,
  righePerRichiesta,
} from '@/lib/prenotazione';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import * as fusoSalone from '@/lib/salone/fuso';

const ROMA = 'Europe/Rome';

describe('lettura degli orari liberi', () => {
  it('manda solo i parametri scelti e ordina per tempo', async () => {
    const { client, chiamate } = clientFinto({
      'rpc:orari_liberi': {
        data: [
          { barbiere_id: 'b1', inizio: '2026-12-15T10:00:00+00:00' },
          { barbiere_id: 'b2', inizio: '2026-12-15T08:30:00+00:00' },
        ],
        error: null,
      },
    });
    const orari = await leggiOrariLiberi(client, {
      servizio: 's1',
      barbiere: null,
      dal: null,
      fuso: ROMA,
    });
    expect(orari.map((o) => o.barbiereId)).toEqual(['b2', 'b1']);
    expect(chiamate[0]?.argomenti[0]).toEqual({ servizio: 's1', giorni: 14 });
  });

  it('con barbiere, giorno e appuntamento da ignorare li passa tutti', async () => {
    const { client, chiamate } = clientFinto({ 'rpc:orari_liberi': { data: [], error: null } });
    await leggiOrariLiberi(client, {
      servizio: 's1',
      barbiere: 'b1',
      dal: '2026-12-25',
      ignora: 'a1',
      fuso: ROMA,
    });
    expect(chiamate[0]?.argomenti[0]).toEqual({
      servizio: 's1',
      barbiere: 'b1',
      dal: '2026-12-25',
      giorni: 14,
      ignora: 'a1',
    });
  });

  it('scarta le righe con un inizio illeggibile invece di inventare un orario', async () => {
    const { client } = clientFinto({
      'rpc:orari_liberi': {
        data: [
          { barbiere_id: 'b1', inizio: 'domani' },
          { barbiere_id: 'b1', inizio: '2026-12-15T10:00:00Z' },
        ],
        error: null,
      },
    });
    expect(
      await leggiOrariLiberi(client, { servizio: 's', barbiere: null, dal: null, fuso: ROMA }),
    ).toHaveLength(1);
  });

  // Server finto: quattro barbieri liberi ogni 15 minuti dalle 8:30 alle 20:15 (ora di Roma,
  // inverno: UTC+1), cioè 192 orari al giorno; come PostgREST taglia a `righePerRichiesta`.
  const oggiServer = '2026-12-15';
  const orariDelGiorno = (giorno: string) =>
    Array.from({ length: 48 }, (_, i) =>
      ['b0', 'b1', 'b2', 'b3'].map((b) => ({
        barbiere_id: b,
        inizio: new Date(Date.parse(`${giorno}T07:30:00Z`) + i * 15 * 60_000).toISOString(),
      })),
    ).flat();
  const serverFinto =
    (
      cambia: (giorno: string, righe: ReturnType<typeof orariDelGiorno>) => typeof righe = (_, r) =>
        r,
    ) =>
    ({ valori }: { valori?: Record<string, unknown> }) => {
      const dal = (valori?.dal as string | undefined) ?? oggiServer;
      const giorni = valori?.giorni as number;
      const righe = Array.from({ length: giorni }, (_, i) => {
        const g = aggiungiGiorni(dal, i);
        return cambia(g, orariDelGiorno(g));
      }).flat();
      return { data: righe.slice(0, righePerRichiesta), error: null };
    };
  const giorniDi = (orari: { inizio: Date }[]) => [
    ...new Set(orari.map((o) => dataLocale(o.inizio, ROMA))),
  ];

  it('se la risposta è tagliata richiede l’ultimo giorno e i successivi, senza perderne (P15)', async () => {
    const { client, chiamate } = clientFinto({ 'rpc:orari_liberi': serverFinto() });
    const orari = await leggiOrariLiberi(client, {
      servizio: 's',
      barbiere: null,
      dal: null,
      fuso: ROMA,
    });
    // 14 giorni completi, nessun orario doppio.
    expect(orari).toHaveLength(14 * 192);
    expect(giorniDi(orari)).toEqual(
      Array.from({ length: 14 }, (_, i) => aggiungiGiorni(oggiServer, i)),
    );
    // 1000 righe = 5 giorni pieni e parte del sesto: si riparte dal sesto (20/12) per i 9 rimasti,
    // poi dall'11° (25/12) per gli ultimi 4. Ogni giorno arriva da una sola risposta.
    expect(chiamate.map((c) => c.argomenti[0])).toEqual([
      { servizio: 's', giorni: 14 },
      { servizio: 's', dal: '2026-12-20', giorni: 9 },
      { servizio: 's', dal: '2026-12-25', giorni: 4 },
    ]);
    expect(chiamate[0]?.catena).toEqual([
      ['order', ['inizio']],
      ['order', ['barbiere_id']],
      ['limit', [righePerRichiesta]],
    ]);
  });

  it('un giorno che cambia fra due risposte arriva intero da quella dopo, senza buchi', async () => {
    // Fra la prima e la seconda risposta qualcuno prenota il 16/12 e il 20/12 (meno orari).
    let risposte = 0;
    const server = serverFinto((giorno, righe) =>
      risposte > 0 && (giorno === '2026-12-16' || giorno === '2026-12-20') ? righe.slice(4) : righe,
    );
    const { client } = clientFinto({
      'rpc:orari_liberi': (r) => {
        const esito = server(r);
        risposte += 1;
        return esito;
      },
    });
    const orari = await leggiOrariLiberi(client, {
      servizio: 's',
      barbiere: null,
      dal: null,
      fuso: ROMA,
    });
    const del20 = orari.filter((o) => dataLocale(o.inizio, ROMA) === '2026-12-20');
    expect(del20).toHaveLength(188);
    // Il 16/12 arriva solo dalla prima risposta e resta intero; il 20/12 solo dalla seconda.
    expect(orari).toHaveLength(14 * 192 - 4);
    expect(giorniDi(orari)).toHaveLength(14);
  });

  it('se oggi il server non ha più orari, i giorni rimasti si contano dal primo giorno letto', async () => {
    // Oggi (15/12) senza orari: il server parte dal 16/12.
    const server = serverFinto((giorno, righe) => (giorno === oggiServer ? [] : righe));
    const { client, chiamate } = clientFinto({ 'rpc:orari_liberi': server });
    const orari = await leggiOrariLiberi(client, {
      servizio: 's',
      barbiere: null,
      dal: null,
      fuso: ROMA,
    });
    // Prima risposta: 16-20/12 pieni, 21/12 a metà → dal 21/12 per 14 − 5 = 9 giorni.
    expect(chiamate[1]?.argomenti[0]).toEqual({ servizio: 's', dal: '2026-12-21', giorni: 9 });
    expect(giorniDi(orari)[0]).toBe('2026-12-16');
  });

  it('una risposta piena conta i giorni solo in fondo, una volta per orario (velocità)', async () => {
    // Ogni giorno contato è una chiamata a Intl, lenta sui telefoni Android economici: con 1000
    // righe se ne facevano 1000 per risposta piena, a ogni rilettura di ogni minuto.
    const conteggio = jest.spyOn(fusoSalone, 'partiNelFuso');
    const { client } = clientFinto({ 'rpc:orari_liberi': serverFinto() });
    const orari = await leggiOrariLiberi(client, {
      servizio: 's',
      barbiere: null,
      dal: null,
      fuso: ROMA,
    });
    expect(orari).toHaveLength(14 * 192);
    // Due risposte piene: in ognuna il primo orario, gli orari distinti dell'ultimo giorno (al
    // più 48) e quello del giorno prima, che ferma la ricerca.
    expect(conteggio.mock.calls.length).toBeLessThanOrEqual(2 * (48 + 2));
  });

  it('una risposta piena con un orario illeggibile in fondo è un errore chiaro', async () => {
    const righe = orariDelGiorno('2026-12-15')
      .concat(orariDelGiorno('2026-12-16'))
      .concat(orariDelGiorno('2026-12-17'))
      .concat(orariDelGiorno('2026-12-18'))
      .concat(orariDelGiorno('2026-12-19'))
      .concat(orariDelGiorno('2026-12-20'))
      .slice(0, righePerRichiesta);
    righe[righe.length - 1] = { barbiere_id: 'b0', inizio: 'domani' };
    const { client } = clientFinto({ 'rpc:orari_liberi': { data: righe, error: null } });
    await expect(
      leggiOrariLiberi(client, { servizio: 's', barbiere: null, dal: null, fuso: ROMA }),
    ).rejects.toThrow('orario illeggibile');
  });

  it('un errore su una risposta successiva è un errore, mai metà blocco', async () => {
    let risposte = 0;
    const server = serverFinto();
    const rete = { message: 'TypeError: Network request failed' };
    const { client } = clientFinto({
      'rpc:orari_liberi': (r) => (risposte++ === 0 ? server(r) : { data: null, error: rete }),
    });
    await expect(
      leggiOrariLiberi(client, { servizio: 's', barbiere: null, dal: null, fuso: ROMA }),
    ).rejects.toBe(rete);
  });

  it('un solo giorno con più orari del limite dà errore invece di un calendario a metà', async () => {
    const pieno = Array.from({ length: righePerRichiesta }, (_, i) => ({
      barbiere_id: `b${i}`,
      inizio: '2026-12-15T09:00:00Z',
    }));
    const { client, chiamate } = clientFinto({ 'rpc:orari_liberi': { data: pieno, error: null } });
    await expect(
      leggiOrariLiberi(client, { servizio: 's', barbiere: null, dal: null, fuso: ROMA }),
    ).rejects.toThrow('troppi orari in un giorno');
    expect(chiamate).toHaveLength(1);
  });

  it('una pagina non piena chiude la lettura con una sola richiesta', async () => {
    const { client, chiamate } = clientFinto({ 'rpc:orari_liberi': { data: [], error: null } });
    await leggiOrariLiberi(client, { servizio: 's', barbiere: 'b1', dal: null, fuso: ROMA });
    expect(chiamate).toHaveLength(1);
  });

  it('il limite di righe dell’app è quello del server, in locale e sulla VPS', () => {
    const fs = jest.requireActual<typeof import('node:fs')>('node:fs');
    const path = jest.requireActual<typeof import('node:path')>('node:path');
    const radice = path.resolve(__dirname, '../../..');
    const config = fs.readFileSync(path.join(radice, 'supabase/config.jsonc'), 'utf8');
    const compose = fs.readFileSync(path.join(radice, 'infra/compose.yml'), 'utf8');
    expect(config).toMatch(new RegExp(`"max_rows":\\s*${righePerRichiesta}\\b`));
    expect(compose).toMatch(new RegExp(`PGRST_DB_MAX_ROWS:\\s*${righePerRichiesta}\\b`));
  });

  it('senza rete restituisce l’errore', async () => {
    const rete = { message: 'TypeError: Network request failed' };
    const { client } = clientFinto({ 'rpc:orari_liberi': { data: null, error: rete } });
    await expect(
      leggiOrariLiberi(client, { servizio: 's', barbiere: null, dal: null, fuso: ROMA }),
    ).rejects.toBe(rete);
  });

  it('nessun orario è un elenco vuoto, non un errore', async () => {
    const { client } = clientFinto({ 'rpc:primi_posti_liberi': { data: [], error: null } });
    expect(await leggiPrimiPostiLiberi(client, { servizio: 's', barbiere: 'b1' })).toEqual([]);
  });
});

describe('date del calendario del salone', () => {
  it('la data locale è quella del salone, non del telefono', () => {
    // 23:30 UTC del 10 dicembre: a Roma è già l'11.
    expect(dataLocale(new Date('2026-12-10T23:30:00Z'), ROMA)).toBe('2026-12-11');
    expect(dataLocale(new Date('2026-12-10T23:30:00Z'), 'America/New_York')).toBe('2026-12-10');
  });

  it('somma i giorni anche attraverso il cambio dell’ora e la fine del mese', () => {
    expect(aggiungiGiorni('2027-03-20', 14)).toBe('2027-04-03');
    expect(aggiungiGiorni('2026-12-25', 14)).toBe('2027-01-08');
    expect(aggiungiGiorni('2028-02-28', 1)).toBe('2028-02-29');
  });
});

describe('raggruppamento per giorno', () => {
  const orari = [
    { barbiereId: 'b2', inizio: new Date('2026-12-15T08:00:00Z') }, // 9:00 a Roma
    { barbiereId: 'b1', inizio: new Date('2026-12-15T08:00:00Z') }, // stesso orario, altro barbiere
    { barbiereId: 'b1', inizio: new Date('2026-12-15T11:45:00Z') }, // 12:45: ancora mattina
    { barbiereId: 'b1', inizio: new Date('2026-12-15T12:00:00Z') }, // 13:00: pomeriggio
    { barbiereId: 'b1', inizio: new Date('2026-12-15T22:45:00Z') }, // 23:45 del 15
    { barbiereId: 'b1', inizio: new Date('2026-12-15T23:00:00Z') }, // mezzanotte: il 16
  ];

  it('divide mattina e pomeriggio alle 13:00 locali e per giorno del salone', () => {
    const giorni = raggruppaPerGiorno(orari, ROMA, ['b1', 'b2']);
    expect(giorni.map((g) => g.chiave)).toEqual(['2026-12-15', '2026-12-16']);
    const [primo, secondo] = giorni;
    expect(primo?.mattina.map((o) => `${o.ore}:${o.minuti}`)).toEqual(['9:0', '12:45']);
    expect(primo?.pomeriggio.map((o) => `${o.ore}:${o.minuti}`)).toEqual(['13:0', '23:45']);
    expect(primo?.totale).toBe(4);
    expect(secondo?.mattina[0]?.ore).toBe(0);
  });

  it('un orario libero con più barbieri conta una volta, barbieri nell’ordine del salone', () => {
    const [giorno] = raggruppaPerGiorno(orari, ROMA, ['b1', 'b2']);
    expect(giorno?.mattina[0]?.barbieri).toEqual(['b1', 'b2']);
  });

  it('non dipende dal fuso del telefono', () => {
    const prima = process.env.TZ;
    process.env.TZ = 'Pacific/Auckland';
    try {
      const giorni = raggruppaPerGiorno(orari, ROMA);
      expect(giorni[0]?.chiave).toBe('2026-12-15');
      expect(giorni[0]?.mattina[0]?.ore).toBe(9);
    } finally {
      process.env.TZ = prima;
    }
  });

  it('nella notte del cambio dell’ora ogni istante resta un orario distinto', () => {
    // 25 ottobre 2026 a Roma: 0:30 UTC = 2:30 ora legale, 1:30 UTC = 2:30 ora solare.
    const giorni = raggruppaPerGiorno(
      [
        { barbiereId: 'b1', inizio: new Date('2026-10-25T00:30:00Z') },
        { barbiereId: 'b1', inizio: new Date('2026-10-25T01:30:00Z') },
      ],
      ROMA,
    );
    expect(giorni).toHaveLength(1);
    expect(giorni[0]?.totale).toBe(2);
  });

  it('rileggendo gli stessi orari non ricalcola le date (rilettura di ogni minuto)', () => {
    const molti = Array.from({ length: 200 }, (_, i) => ({
      barbiereId: `b${i % 4}`,
      inizio: new Date(Date.parse('2026-12-22T07:30:00Z') + Math.floor(i / 4) * 15 * 60_000),
    }));
    const prima = raggruppaPerGiorno(molti, ROMA);
    const conteggio = jest.spyOn(fusoSalone, 'partiNelFuso');
    // Una rilettura crea Date nuove con gli stessi istanti.
    const dopo = raggruppaPerGiorno(
      molti.map((o) => ({ ...o, inizio: new Date(o.inizio.getTime()) })),
      ROMA,
    );
    expect(conteggio).not.toHaveBeenCalled();
    expect(dopo).toEqual(prima);
  });

  it('la memoria delle date tiene separati i fusi', () => {
    const o = [{ barbiereId: 'b1', inizio: new Date('2026-12-15T23:30:00Z') }];
    expect(raggruppaPerGiorno(o, ROMA)[0]?.chiave).toBe('2026-12-16');
    expect(raggruppaPerGiorno(o, 'America/New_York')[0]?.chiave).toBe('2026-12-15');
    expect(raggruppaPerGiorno(o, ROMA)[0]?.parti.ore).toBe(0);
  });

  it('pagine che si toccano non danno orari doppi', () => {
    const o = { barbiereId: 'b1', inizio: new Date('2026-12-15T08:00:00Z') };
    expect(
      orariDellePagine([
        { dal: '2026-12-01', orari: [o] },
        { dal: '2026-12-15', orari: [{ ...o, inizio: new Date(o.inizio) }] },
      ]),
    ).toHaveLength(1);
  });
});

describe('durata del barbiere (0040)', () => {
  it('legge la fine del server, e la scarta se è illeggibile o non viene dopo l’inizio', async () => {
    const { client } = clientFinto({
      'rpc:orari_liberi': {
        data: [
          { barbiere_id: 'b1', inizio: '2026-12-15T08:00:00Z', fine: '2026-12-15T08:45:00Z' },
          { barbiere_id: 'b2', inizio: '2026-12-15T08:00:00Z', fine: 'dopo' },
          { barbiere_id: 'b3', inizio: '2026-12-15T08:00:00Z', fine: '2026-12-15T08:00:00Z' },
          { barbiere_id: 'b4', inizio: '2026-12-15T08:00:00Z' },
        ],
        error: null,
      },
    });
    const orari = await leggiOrariLiberi(client, {
      servizio: 's',
      barbiere: null,
      dal: null,
      fuso: ROMA,
    });
    expect(orari.map((o) => o.fine?.toISOString() ?? null)).toEqual([
      '2026-12-15T08:45:00.000Z',
      null,
      null,
      null,
    ]);
  });

  it('le durate dei barbieri a un inizio, solo dove c’è la fine', () => {
    const t = new Date('2026-12-15T08:00:00Z');
    const durate = durateAllInizio(
      [
        { barbiereId: 'b1', inizio: t, fine: new Date('2026-12-15T08:30:00Z') },
        { barbiereId: 'b2', inizio: t, fine: new Date('2026-12-15T08:45:00Z') },
        { barbiereId: 'b3', inizio: t },
        {
          barbiereId: 'b1',
          inizio: new Date('2026-12-15T09:00:00Z'),
          fine: new Date('2026-12-15T10:00:00Z'),
        },
      ],
      t,
    );
    expect([...durate]).toEqual([
      ['b1', 30],
      ['b2', 45],
    ]);
  });

  it('il testo: una durata, o l’intervallo con "Chiunque" e durate diverse', () => {
    const durate = new Map([
      ['veloce', 30],
      ['lento', 45],
    ]);
    expect(testoDurata(['lento'], durate, 30)).toBe('45\u00a0min');
    expect(testoDurata(['veloce', 'lento'], durate, 30)).toBe('30\u2013\u206045\u00a0min');
    expect(testoDurata(['veloce', 'altro'], durate, 30)).toBe('30\u00a0min');
    expect(testoDurata([], durate, 30)).toBe('30\u00a0min');
  });
});
