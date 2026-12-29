import {
  annullaAppuntamento,
  appuntamentoCheBlocca,
  appuntamentoNuovo,
  dividiAppuntamenti,
  leggiMieiAppuntamenti,
  modificabile,
  prenotatiPerServizio,
  spostaAppuntamento,
  spostaConChiunque,
  spostamentoDaVerificare,
  spostamentoRegistrato,
  type Appuntamento,
} from '@/lib/appuntamenti';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';

function riga(extra: Record<string, unknown> = {}) {
  return {
    id: 'a1',
    inizio: '2026-12-15T16:30:00+00:00',
    fine: '2026-12-15T17:10:00+00:00',
    stato: 'prenotato',
    motivo_annullamento: null,
    sostituisce_id: null,
    prezzo_centesimi: 2200,
    servizio_id: 's1',
    servizio_nome: 'Sfumatura',
    servizio_attivo: true,
    barbiere_id: 'b1',
    barbiere_nome: 'Luigi',
    barbiere_attivo: true,
    modificabile_fino: '2026-12-15T13:30:00+00:00',
    ...extra,
  };
}

describe('miei appuntamenti', () => {
  it('legge le righe con limite, motivo e spostamento', async () => {
    const { client } = clientFinto({
      'rpc:miei_appuntamenti': { data: [riga({ sostituisce_id: 'a0' })], error: null },
    });
    const [a] = await leggiMieiAppuntamenti(client);
    expect(a).toMatchObject({
      id: 'a1',
      spostato: true,
      sostituisceId: 'a0',
      motivo: null,
      prezzoCentesimi: 2200,
      servizio: { id: 's1', nome: 'Sfumatura', attivo: true },
      barbiere: { nome: 'Luigi', attivo: true },
    });
    expect(a?.modificabileFino?.toISOString()).toBe('2026-12-15T13:30:00.000Z');
  });

  it('barbiere disattivato: il nome resta, segnato come non attivo', async () => {
    const { client } = clientFinto({
      'rpc:miei_appuntamenti': { data: [riga({ barbiere_attivo: false })], error: null },
    });
    const [a] = await leggiMieiAppuntamenti(client);
    expect(a?.barbiere).toEqual({ id: 'b1', nome: 'Luigi', attivo: false });
  });

  it('righe tutte illeggibili sono un guasto, non un elenco vuoto', async () => {
    const { client } = clientFinto({
      'rpc:miei_appuntamenti': { data: [riga({ inizio: 'boh' })], error: null },
    });
    await expect(leggiMieiAppuntamenti(client)).rejects.toThrow('illeggibili');
  });

  it('quello nuovo: segue tutti gli spostamenti e non si perde con dati rovinati', () => {
    const a = (id: string, sostituisceId: string | null = null) =>
      ({ id, sostituisceId }) as Appuntamento;
    const miei = [a('c', 'b'), a('solo'), a('b', 'a'), a('a')];
    expect(appuntamentoNuovo({ id: 'a' }, miei)?.id).toBe('c');
    expect(appuntamentoNuovo({ id: 'b' }, miei)?.id).toBe('c');
    expect(appuntamentoNuovo({ id: 'solo' }, miei)).toBeNull();
    expect(appuntamentoNuovo({ id: 'a' }, [])).toBeNull();
    // In tondo: si ferma, e non torna mai a quello di partenza.
    expect(appuntamentoNuovo({ id: 'x' }, [a('x', 'y'), a('y', 'x')])?.id).toBe('y');
    expect(appuntamentoNuovo({ id: 'x' }, [a('x', 'x')])).toBeNull();
  });

  it('nessun appuntamento è un elenco vuoto', async () => {
    const { client } = clientFinto({ 'rpc:miei_appuntamenti': { data: [], error: null } });
    expect(await leggiMieiAppuntamenti(client)).toEqual([]);
  });
});

function app(extra: Partial<Appuntamento>): Appuntamento {
  return {
    id: 'x',
    inizio: new Date('2026-12-15T16:30:00Z'),
    fine: new Date('2026-12-15T17:00:00Z'),
    stato: 'prenotato',
    motivo: null,
    spostato: false,
    sostituisceId: null,
    prezzoCentesimi: 1800,
    servizio: { id: 's1', nome: 'Taglio', attivo: true },
    barbiere: { id: 'b1', nome: 'Luigi', attivo: true },
    modificabileFino: new Date('2026-12-15T13:30:00Z'),
    ...extra,
  };
}

describe('prossimi e passati', () => {
  const adesso = new Date('2026-12-15T16:45:00Z');

  it('in corso è ancora prossimo; finiti, annullati e svolti sono passati', () => {
    const { prossimi, passati } = dividiAppuntamenti(
      [
        app({ id: 'in-corso' }),
        app({
          id: 'dopo',
          inizio: new Date('2026-12-20T10:00:00Z'),
          fine: new Date('2026-12-20T10:30:00Z'),
        }),
        app({ id: 'svolto', stato: 'svolto', inizio: new Date('2026-12-01T10:00:00Z') }),
        app({
          id: 'disdetto',
          stato: 'annullato',
          motivo: 'disdetta_cliente',
          inizio: new Date('2026-12-18T10:00:00Z'),
          fine: new Date('2026-12-18T10:30:00Z'),
        }),
        app({ id: 'vecchio-spostato', stato: 'annullato', motivo: 'spostato' }),
      ],
      adesso,
    );
    expect(prossimi.map((a) => a.id)).toEqual(['in-corso', 'dopo']);
    expect(passati.map((a) => a.id)).toEqual(['disdetto', 'svolto']);
  });

  it('il limite è quello del server', () => {
    expect(modificabile(app({}), new Date('2026-12-15T13:29:59Z'))).toBe(true);
    expect(modificabile(app({}), new Date('2026-12-15T13:30:00Z'))).toBe(false);
    expect(modificabile(app({ modificabileFino: null }), new Date('2026-12-01T00:00:00Z'))).toBe(
      false,
    );
    expect(modificabile(app({ stato: 'annullato' }), new Date('2026-12-01T00:00:00Z'))).toBe(false);
  });

  it('servizio già prenotato: il primo non ancora finito, anche in corso (come il trigger)', () => {
    const mappa = prenotatiPerServizio(
      [
        app({
          id: 'tardi',
          inizio: new Date('2026-12-30T10:00:00Z'),
          fine: new Date('2026-12-30T10:30:00Z'),
        }),
        app({
          id: 'presto',
          inizio: new Date('2026-12-20T10:00:00Z'),
          fine: new Date('2026-12-20T10:30:00Z'),
        }),
        app({ id: 'in-corso' }),
      ],
      adesso,
    );
    expect(mappa.get('s1')?.id).toBe('in-corso');
    expect(prenotatiPerServizio([app({ stato: 'svolto' })], adesso).size).toBe(0);
  });
});

describe('appuntamento che blocca', () => {
  const adesso = new Date('2026-12-10T08:00:00Z');
  const ore = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 15, h, m));
  const elenco = [
    app({ id: 'sfumatura', inizio: ore(16, 30), fine: ore(17, 10) }),
    app({
      id: 'barba',
      servizio: { id: 's2', nome: 'Barba', attivo: true },
      inizio: ore(10),
      fine: ore(10, 20),
    }),
    app({ id: 'finito', inizio: ore(7), fine: ore(7, 30), stato: 'svolto' }),
  ];
  const richiesta = { servizio: 's1', inizio: ore(10, 10), fine: ore(10, 50) };

  it('gia_prenotato: quello dello stesso servizio', () => {
    expect(appuntamentoCheBlocca(elenco, 'gia_prenotato', richiesta, adesso)?.id).toBe('sfumatura');
  });

  it('sovrapposizione: quello che tocca l’orario scelto, confini esclusi', () => {
    expect(
      appuntamentoCheBlocca(elenco, 'niente_sovrapposizioni_cliente', richiesta, adesso)?.id,
    ).toBe('barba');
    // Finisce quando l'altro comincia: non si sovrappone (come il vincolo con [) ).
    expect(
      appuntamentoCheBlocca(
        elenco,
        'niente_sovrapposizioni_cliente',
        { servizio: 's1', inizio: ore(10, 20), fine: ore(11) },
        adesso,
      ),
    ).toBeNull();
  });

  it('sovrapposizione: conta anche uno già segnato fatto, non un annullato; confine dopo escluso', () => {
    const segnati = [
      app({ id: 'annullato', stato: 'annullato', inizio: ore(10), fine: ore(10, 40) }),
      app({ id: 'fatto', stato: 'svolto', inizio: ore(10, 30), fine: ore(11) }),
    ];
    expect(
      appuntamentoCheBlocca(segnati, 'niente_sovrapposizioni_cliente', richiesta, adesso)?.id,
    ).toBe('fatto');
    // Comincia quando l'orario scelto finisce: non si sovrappone.
    expect(
      appuntamentoCheBlocca(
        segnati,
        'niente_sovrapposizioni_cliente',
        { servizio: 's1', inizio: ore(9, 50), fine: ore(10, 30) },
        adesso,
      ),
    ).toBeNull();
  });

  it('esclude quello che si sta spostando e i codici di altri errori', () => {
    expect(
      appuntamentoCheBlocca(
        elenco,
        'gia_prenotato',
        { ...richiesta, escludi: 'sfumatura' },
        adesso,
      ),
    ).toBeNull();
    // Un passato già segnato fatto conta (come nel vincolo), uno escluso no.
    expect(
      appuntamentoCheBlocca(
        elenco,
        'niente_sovrapposizioni_cliente',
        { servizio: 's1', inizio: ore(7), fine: ore(7, 30), escludi: 'finito' },
        adesso,
      ),
    ).toBeNull();
    expect(appuntamentoCheBlocca(elenco, 'oltre_limite', richiesta, adesso)).toBeNull();
    expect(appuntamentoCheBlocca([], 'gia_prenotato', richiesta, adesso)).toBeNull();
  });
});

describe('disdire e spostare', () => {
  it('disdetta: passa l’id', async () => {
    const { client, chiamate } = clientFinto({
      'rpc:annulla_appuntamento': { data: null, error: null },
    });
    await annullaAppuntamento(client, 'a1');
    expect(chiamate[0]?.argomenti[0]).toEqual({ appuntamento_id: 'a1' });
  });

  it('disdetta rifiutata: l’errore arriva alla schermata', async () => {
    const errore = { code: 'P0001', hint: 'oltre_limite' };
    const { client } = clientFinto({ 'rpc:annulla_appuntamento': { data: null, error: errore } });
    await expect(annullaAppuntamento(client, 'a1')).rejects.toBe(errore);
  });

  it('spostamento: stesso barbiere se non scelto, restituisce il nuovo id', async () => {
    const { client, chiamate } = clientFinto({
      'rpc:sposta_appuntamento': { data: 'a2', error: null },
    });
    const id = await spostaAppuntamento(client, {
      id: 'a1',
      inizio: new Date('2026-12-16T09:00:00Z'),
    });
    expect(id).toBe('a2');
    expect(chiamate[0]?.argomenti[0]).toEqual({
      appuntamento_id: 'a1',
      nuovo_inizio: '2026-12-16T09:00:00.000Z',
    });
  });

  it('spostamento senza id nella risposta è un errore', async () => {
    const { client } = clientFinto({ 'rpc:sposta_appuntamento': { data: null, error: null } });
    await expect(
      spostaAppuntamento(client, { id: 'a1', inizio: new Date(), barbiere: 'b2' }),
    ).rejects.toThrow();
  });

  it('spostamento con "Chiunque": se il primo barbiere è preso prova il successivo', async () => {
    let volte = 0;
    const preso = {
      code: '23P01',
      message: 'conflicting key value violates exclusion constraint "niente_sovrapposizioni"',
    };
    const { client, chiamate } = clientFinto({
      'rpc:sposta_appuntamento': () => {
        volte += 1;
        return volte === 1 ? { data: null, error: preso } : { data: 'a2', error: null };
      },
    });
    const esito = await spostaConChiunque(client, {
      id: 'a1',
      inizio: new Date('2026-12-16T09:00:00Z'),
      barbieri: ['b1', 'b2'],
    });
    expect(esito).toEqual({ id: 'a2', barbiere: 'b2' });
    expect(
      chiamate.map((c) => (c.argomenti[0] as { nuovo_barbiere: string }).nuovo_barbiere),
    ).toEqual(['b1', 'b2']);
  });

  it('spostamento: un altro errore non prova il barbiere dopo', async () => {
    const errore = { code: 'P0001', hint: 'oltre_limite' };
    const { client, chiamate } = clientFinto({
      'rpc:sposta_appuntamento': { data: null, error: errore },
    });
    await expect(
      spostaConChiunque(client, { id: 'a1', inizio: new Date(), barbieri: ['b1', 'b2'] }),
    ).rejects.toBe(errore);
    expect(chiamate).toHaveLength(1);
  });

  it('risposta persa: lo spostamento è riuscito se c’è il nuovo che sostituisce il vecchio', async () => {
    const { client } = clientFinto({
      'rpc:miei_appuntamenti': {
        data: [riga({ id: 'a1', stato: 'annullato' }), riga({ id: 'a2', sostituisce_id: 'a1' })],
        error: null,
      },
    });
    expect(await spostamentoRegistrato(client, 'a1')).toEqual({ id: 'a2', barbiere: 'b1' });
    expect(await spostamentoRegistrato(client, 'altro')).toBeNull();
  });

  it('risposta persa e lettura fallita: resta l’errore', async () => {
    const { client } = clientFinto({
      'rpc:miei_appuntamenti': { data: null, error: { message: 'Network request failed' } },
    });
    expect(await spostamentoRegistrato(client, 'a1')).toBeNull();
  });

  it('cosa può nascondere uno spostamento riuscito', () => {
    expect(spostamentoDaVerificare({ message: 'TypeError: Network request failed' })).toBe(true);
    expect(spostamentoDaVerificare({ code: 'P0001', hint: 'non_annullabile' })).toBe(true);
    expect(spostamentoDaVerificare({ code: 'P0001', hint: 'oltre_limite' })).toBe(false);
  });
});
