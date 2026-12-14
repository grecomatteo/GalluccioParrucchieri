// L'agenda in tempo reale: segnale letto con sospetto, rilettura solo dei giorni in cache che lo
// contengono, pausa di un secondo per giorno, iscrizione solo per lo staff in primo piano, ripiego
// quando Realtime cade.
import { focusManager, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { creaClientDati } from '@/lib/dati/client';
import {
  chiaveContieneGiorno,
  chiaviGestionale,
  creaRiletture,
  giorniDelSegnale,
  rileggiGiorni,
  useAgendaInTempoReale,
} from '@/lib/gestionale';
import { useRuolo } from '@/lib/ruolo';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn(), backendConfigurato: () => true }));
jest.mock('@/lib/ruolo', () => ({ ...jest.requireActual('@/lib/ruolo'), useRuolo: jest.fn() }));

const io = 'u1';
const clienti: ReturnType<typeof creaClientDati>[] = [];
afterEach(() => {
  for (const c of clienti.splice(0)) c.clear();
});

describe('giorniDelSegnale', () => {
  it('tiene solo date vere, senza doppioni', () => {
    expect(
      giorniDelSegnale({ giorni: ['2026-12-10', '2026-12-10', '2026-02-30', 'x', 3, null] }),
    ).toEqual(['2026-12-10']);
  });
  it('un segnale strano non rilegge niente', () => {
    for (const p of [null, undefined, 'giorni', 42, [], {}, { giorni: 'x' }, { giorni: null }]) {
      expect(giorniDelSegnale(p)).toEqual([]);
    }
  });
  it('al più 14 giorni', () => {
    const giorni = Array.from(
      { length: 40 },
      (_, i) => `2026-12-${String((i % 31) + 1).padStart(2, '0')}`,
    );
    expect(giorniDelSegnale({ giorni })).toHaveLength(14);
  });
});

describe('chiaveContieneGiorno', () => {
  const giorno = (dal: string, n = 1) => chiaviGestionale.agenda(io, { dal, giorni: n });
  it('giorno e settimana, anche a cavallo del mese', () => {
    expect(chiaveContieneGiorno(giorno('2026-12-10'), '2026-12-10')).toBe(true);
    expect(chiaveContieneGiorno(giorno('2026-12-10'), '2026-12-11')).toBe(false);
    expect(chiaveContieneGiorno(giorno('2026-12-28', 7), '2027-01-03')).toBe(true);
    expect(chiaveContieneGiorno(giorno('2026-12-28', 7), '2027-01-04')).toBe(false);
    expect(chiaveContieneGiorno(giorno('2026-12-28', 7), '2026-12-27')).toBe(false);
  });
  it('annullati del giorno', () => {
    expect(chiaveContieneGiorno(chiaviGestionale.annullati(io, '2026-12-10'), '2026-12-10')).toBe(
      true,
    );
    expect(chiaveContieneGiorno(chiaviGestionale.annullati(io, '2026-12-10'), '2026-12-11')).toBe(
      false,
    );
  });
  it('altre chiavi no', () => {
    expect(chiaveContieneGiorno(chiaviGestionale.agende(io), '2026-12-10')).toBe(false);
    expect(chiaveContieneGiorno(['gestionale', io, 'agenda', 'boh'], '2026-12-10')).toBe(false);
  });
});

describe('rileggiGiorni', () => {
  it('rilegge subito solo le letture sullo schermo con quel giorno; il resto lo segna vecchio', async () => {
    const client = creaClientDati();
    clienti.push(client);
    const letto = jest.fn().mockResolvedValue('x');
    const chiavi = {
      mostrato: chiaviGestionale.agenda(io, { dal: '2026-12-10' }),
      settimana: chiaviGestionale.agenda(io, { dal: '2026-12-07', giorni: 7 }),
      altroGiorno: chiaviGestionale.agenda(io, { dal: '2026-12-11' }),
      altroAccount: chiaviGestionale.agenda('u2', { dal: '2026-12-10' }),
    };
    for (const k of Object.values(chiavi)) client.setQueryData(k, 'x');
    const osservatore = new QueryObserver(client, {
      queryKey: chiavi.mostrato,
      queryFn: letto,
      staleTime: Infinity,
    });
    const togli = osservatore.subscribe(() => undefined);
    rileggiGiorni(client, io, ['2026-12-10']);
    await act(async () => {});
    expect(letto).toHaveBeenCalledTimes(1);
    expect(client.getQueryState(chiavi.settimana)?.isInvalidated).toBe(true);
    expect(client.getQueryState(chiavi.altroGiorno)?.isInvalidated).toBe(false);
    expect(client.getQueryState(chiavi.altroAccount)?.isInvalidated).toBe(false);
    togli();
  });

  it('rilegge anche il dettaglio aperto (la sua chiave non ha il giorno), non quelli in cache', async () => {
    const client = creaClientDati();
    clienti.push(client);
    const letto = jest.fn().mockResolvedValue('x');
    const aperto = chiaviGestionale.appuntamento(io, 'a1');
    const inCache = chiaviGestionale.appuntamento(io, 'a2');
    const altroAccount = chiaviGestionale.appuntamento('u2', 'a1');
    for (const k of [aperto, inCache, altroAccount]) client.setQueryData(k, 'x');
    const osservatore = new QueryObserver(client, {
      queryKey: aperto,
      queryFn: letto,
      staleTime: Infinity,
    });
    const togli = osservatore.subscribe(() => undefined);
    rileggiGiorni(client, io, ['2026-12-10']);
    await act(async () => {});
    expect(letto).toHaveBeenCalledTimes(1);
    expect(client.getQueryState(inCache)?.isInvalidated).toBe(true);
    expect(client.getQueryState(altroAccount)?.isInvalidated).toBe(false);
    togli();
  });
});

describe('creaRiletture', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('lo stesso giorno al più una volta al secondo, i segnali nell attesa uniti', () => {
    let ora = 0;
    const rileggi = jest.fn();
    const r = creaRiletture(rileggi, { adesso: () => ora });
    r.segnala(['2026-12-10']);
    expect(rileggi).toHaveBeenLastCalledWith(['2026-12-10']);
    ora = 200;
    r.segnala(['2026-12-10', '2026-12-11']);
    expect(rileggi).toHaveBeenLastCalledWith(['2026-12-11']);
    ora = 500;
    r.segnala(['2026-12-10']);
    expect(rileggi).toHaveBeenCalledTimes(2);
    ora = 1000;
    jest.advanceTimersByTime(800);
    expect(rileggi).toHaveBeenCalledTimes(3);
    expect(rileggi).toHaveBeenLastCalledWith(['2026-12-10']);
  });

  it('ferma toglie le riletture in attesa', () => {
    let ora = 0;
    const rileggi = jest.fn();
    const r = creaRiletture(rileggi, { adesso: () => ora });
    r.segnala(['2026-12-10']);
    ora = 100;
    r.segnala(['2026-12-10']);
    r.ferma();
    ora = 5000;
    jest.advanceTimersByTime(5000);
    expect(rileggi).toHaveBeenCalledTimes(1);
  });

  it('nessun giorno, nessuna lettura', () => {
    const rileggi = jest.fn();
    creaRiletture(rileggi).segnala([]);
    expect(rileggi).not.toHaveBeenCalled();
  });
});

describe('useAgendaInTempoReale', () => {
  type Stato = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED';
  let alSegnale: ((m: { payload: unknown }) => void) | null;
  let alloStato: ((s: Stato) => void) | null;
  type Canale = { on: jest.Mock; subscribe: jest.Mock };
  const canale: Canale = {
    on: jest.fn((_tipo: string, _filtro: unknown, cb: (m: { payload: unknown }) => void) => {
      alSegnale = cb;
      return canale;
    }),
    subscribe: jest.fn((cb: (s: Stato) => void) => {
      alloStato = cb;
      return canale;
    }),
  };
  const db = { channel: jest.fn(() => canale), removeChannel: jest.fn().mockResolvedValue('ok') };

  beforeEach(() => {
    alSegnale = null;
    alloStato = null;
    jest.clearAllMocks();
    (supabase as jest.Mock).mockReturnValue(db);
    (useSessione as jest.Mock).mockReturnValue({ sessione: { user: { id: io } } });
    (useRuolo as jest.Mock).mockReturnValue({ stato: 'staff' });
    focusManager.setFocused(true);
  });
  afterEach(() => focusManager.setFocused(undefined));

  function monta(attiva = true) {
    const client = creaClientDati();
    clienti.push(client);
    const invalida = jest.spyOn(client, 'invalidateQueries');
    function Contenitore({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    }
    return { client, invalida, Contenitore, attiva };
  }

  it('lo staff si iscrive al canale privato e rilegge i giorni del segnale', async () => {
    const { invalida, Contenitore } = monta();
    const { unmount } = await renderHook(() => useAgendaInTempoReale(true), {
      wrapper: Contenitore,
    });
    expect(db.channel).toHaveBeenCalledWith('agenda', { config: { private: true } });
    expect(canale.on).toHaveBeenCalledWith('broadcast', { event: 'cambio' }, expect.any(Function));
    invalida.mockClear();
    await act(async () => alSegnale?.({ payload: { giorni: ['2026-12-10'], barbieri: ['b1'] } }));
    // Le agende con quel giorno e il dettaglio aperto, se c'è.
    expect(invalida.mock.calls.map((c) => (c[0] as { queryKey: unknown[] }).queryKey)).toEqual([
      chiaviGestionale.agende(io),
      chiaviGestionale.dettagli(io),
    ]);
    await unmount();
    expect(db.removeChannel).toHaveBeenCalledWith(canale);
  });

  it('un segnale senza giorni validi non rilegge niente', async () => {
    const { invalida, Contenitore } = monta();
    await renderHook(() => useAgendaInTempoReale(true), { wrapper: Contenitore });
    invalida.mockClear();
    await act(async () => alSegnale?.({ payload: { giorni: ['ciao'], nome: 'Anna Rossi' } }));
    expect(invalida).not.toHaveBeenCalled();
  });

  it('collegato: la prima volta rilegge solo ciò che era vecchio, dopo una caduta tutto', async () => {
    const { client, Contenitore } = monta();
    const chiave = chiaviGestionale.agenda(io, { dal: '2026-12-10' });
    client.setQueryData(chiave, 'x', { updatedAt: Date.now() + 60_000 });
    await renderHook(() => useAgendaInTempoReale(true), { wrapper: Contenitore });
    await act(async () => alloStato?.('SUBSCRIBED'));
    expect(client.getQueryState(chiave)?.isInvalidated).toBe(false);
    await act(async () => alloStato?.('CHANNEL_ERROR'));
    await act(async () => alloStato?.('SUBSCRIBED'));
    expect(client.getQueryState(chiave)?.isInvalidated).toBe(true);
  });

  it('nessuna iscrizione per un cliente, con la schermata non attiva o l app nello sfondo', async () => {
    (useRuolo as jest.Mock).mockReturnValue({ stato: 'cliente' });
    const a = monta();
    await renderHook(() => useAgendaInTempoReale(true), { wrapper: a.Contenitore });
    (useRuolo as jest.Mock).mockReturnValue({ stato: 'staff' });
    const b = monta();
    await renderHook(() => useAgendaInTempoReale(false), { wrapper: b.Contenitore });
    expect(db.channel).not.toHaveBeenCalled();
  });

  it('l app va nello sfondo: il canale si chiude; torna: si riapre', async () => {
    const { Contenitore } = monta();
    await renderHook(() => useAgendaInTempoReale(true), { wrapper: Contenitore });
    expect(db.channel).toHaveBeenCalledTimes(1);
    await act(async () => focusManager.setFocused(false));
    expect(db.removeChannel).toHaveBeenCalledTimes(1);
    await act(async () => focusManager.setFocused(true));
    expect(db.channel).toHaveBeenCalledTimes(2);
  });

  it('spenta e riaccesa in un attimo: si iscrive di nuovo solo a uscita finita', async () => {
    // Finché il server non conferma l'uscita il client ridarebbe lo stesso canale, che poi si
    // chiude: il tempo reale resterebbe spento senza dirlo.
    let esci: (v: string) => void = () => undefined;
    db.removeChannel.mockImplementationOnce(() => new Promise<string>((r) => (esci = r)));
    const { Contenitore } = monta();
    await renderHook(() => useAgendaInTempoReale(true), { wrapper: Contenitore });
    expect(db.channel).toHaveBeenCalledTimes(1);
    await act(async () => focusManager.setFocused(false));
    await act(async () => focusManager.setFocused(true));
    expect(db.channel).toHaveBeenCalledTimes(1);
    await act(async () => esci('ok'));
    expect(db.channel).toHaveBeenCalledTimes(2);
  });

  it('un uscita fallita non blocca le iscrizioni dopo', async () => {
    db.removeChannel.mockRejectedValueOnce(new Error('rete'));
    const { Contenitore } = monta();
    await renderHook(() => useAgendaInTempoReale(true), { wrapper: Contenitore });
    await act(async () => focusManager.setFocused(false));
    await act(async () => focusManager.setFocused(true));
    expect(db.channel).toHaveBeenCalledTimes(2);
  });

  it('smontata prima di iscriversi: nessun canale aperto dopo', async () => {
    let esci: (v: string) => void = () => undefined;
    db.removeChannel.mockImplementationOnce(() => new Promise<string>((r) => (esci = r)));
    const { Contenitore } = monta();
    const primo = await renderHook(() => useAgendaInTempoReale(true), { wrapper: Contenitore });
    await primo.unmount();
    const secondo = await renderHook(() => useAgendaInTempoReale(true), { wrapper: Contenitore });
    await secondo.unmount();
    await act(async () => esci('ok'));
    expect(db.channel).toHaveBeenCalledTimes(1);
  });
});
