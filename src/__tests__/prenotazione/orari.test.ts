import {
  aggiungiGiorni,
  dataLocale,
  leggiOrariLiberi,
  leggiPrimiPostiLiberi,
  orariDellePagine,
  raggruppaPerGiorno,
  righePerRichiesta,
} from '@/lib/prenotazione';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';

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
      await leggiOrariLiberi(client, { servizio: 's', barbiere: null, dal: null }),
    ).toHaveLength(1);
  });

  it('legge a pagine finché il server ne dà di piene, così nessun giorno sparisce (P15)', async () => {
    // Il server dà al massimo `righePerRichiesta` righe: con "Chiunque" un blocco ne ha di più.
    const tutte = Array.from({ length: righePerRichiesta * 2 + 3 }, (_, i) => ({
      barbiere_id: `b${i % 4}`,
      inizio: new Date(Date.UTC(2026, 11, 15) + i * 60_000).toISOString(),
    }));
    const { client, chiamate } = clientFinto({
      'rpc:orari_liberi': ({ intervallo }) => {
        const [da, a] = intervallo ?? [0, tutte.length - 1];
        return { data: tutte.slice(da, Math.min(a, da + righePerRichiesta - 1) + 1), error: null };
      },
    });
    const orari = await leggiOrariLiberi(client, { servizio: 's', barbiere: null, dal: null });
    expect(orari).toHaveLength(tutte.length);
    expect(chiamate.map((c) => c.catena)).toEqual(
      [0, 1, 2].map((n) => [
        // Ordine fisso: inizio, poi barbiere, perché le pagine non si sovrappongano.
        ['order', ['inizio']],
        ['order', ['barbiere_id']],
        ['range', [n * righePerRichiesta, (n + 1) * righePerRichiesta - 1]],
      ]),
    );
  });

  it('una pagina non piena chiude la lettura con una sola richiesta', async () => {
    const { client, chiamate } = clientFinto({ 'rpc:orari_liberi': { data: [], error: null } });
    await leggiOrariLiberi(client, { servizio: 's', barbiere: 'b1', dal: null });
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
      leggiOrariLiberi(client, { servizio: 's', barbiere: null, dal: null }),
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
