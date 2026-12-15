import { onlineManager, QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { clientFinto, type Richiesta } from '@/aiuti-test/client-supabase-finto';
import { creaClientDati } from '@/lib/dati/client';
import {
  azzeraStatoRete,
  chiaviGestionale,
  intervalloAgenda,
  useAgenda,
  useAnnullaAppuntamentoSalone,
  useDettaglioAppuntamento,
  useModificaAppuntamentoSalone,
  useNuovoAppuntamentoSalone,
  useSegnaMancatoSalone,
  useSoloLettura,
  type Agenda,
} from '@/lib/gestionale';
import { chiaviRuolo } from '@/lib/ruolo';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));

const id = '7d1f0a52-3c1e-4c55-9d0b-2f7a1e6b9c10';
const versione = '2026-12-02T18:04:05.123456+00:00';

function agenda(dal: string, appuntamenti: unknown[] = []) {
  return {
    dal,
    giorni: 1,
    fuso_orario: 'Europe/Rome',
    barbieri: [{ id: 'b1', nome: 'Luigi', foto_percorso: null, ordine: 1, attivo: true }],
    appuntamenti,
    fasce: [],
    chiusure: [],
    liberi: [],
  };
}

const blocco = {
  id,
  barbiere_id: 'b1',
  servizio_id: 's1',
  servizio: 'Taglio',
  inizio: '2026-12-10T16:30:00+00:00',
  fine: '2026-12-10T17:00:00+00:00',
  stato: 'prenotato',
  cliente: 'Luca B.',
  tipo_cliente: 'app',
  fuori_orario: false,
  serie_id: null,
};

const clienti: QueryClient[] = [];

function contenitore() {
  const client = creaClientDati();
  // Solo `retry`: `setDefaultOptions` sostituisce tutto, e perdere `networkMode: 'always'` delle
  // modifiche le metterebbe in pausa a rete spenta, proprio il caso da provare.
  const predefinite = client.getDefaultOptions();
  client.setDefaultOptions({ ...predefinite, queries: { ...predefinite.queries, retry: false } });
  clienti.push(client);
  function Contenitore({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return { client, Contenitore };
}

/** L'errore di una modifica, aspettata tutta dentro `act` (callback comprese). */
async function rifiuto(fai: () => Promise<unknown>): Promise<unknown> {
  let errore: unknown = 'nessun errore';
  await act(async () => {
    await fai().catch((e: unknown) => {
      errore = e;
    });
  });
  return errore;
}

const dalDi = (r: Richiesta) => (r.valori as { dal: string }).dal;

beforeEach(() => {
  azzeraStatoRete();
  jest.mocked(useSessione).mockReturnValue({
    sessione: { user: { id: 'u1' } } as never,
    caricamento: false,
    configurato: true,
  });
});

afterEach(() => {
  onlineManager.setOnline(true);
  for (const c of clienti.splice(0)) c.clear();
  jest.useRealTimers();
});

describe('useAgenda', () => {
  it('legge il giorno, poi prelegge il giorno prima e quello dopo', async () => {
    const finto = clientFinto({
      'rpc:agenda_salone': (r) => ({ data: agenda(dalDi(r)), error: null }),
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { client, Contenitore } = contenitore();
    const { result } = await renderHook(() => useAgenda({ dal: '2026-12-10' }, { attiva: true }), {
      wrapper: Contenitore,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await waitFor(() => expect(finto.chiamate).toHaveLength(3));
    expect(finto.chiamate.map((c) => (c.argomenti[0] as { dal: string }).dal)).toEqual([
      '2026-12-10',
      '2026-12-09',
      '2026-12-11',
    ]);
    // Il giorno vicino è già nella cache: le frecce lo mostrano senza aspettare.
    expect(client.getQueryData(chiaviGestionale.agenda('u1', { dal: '2026-12-11' }))).toBeDefined();
  });

  it('una settimana prelegge la settimana prima e quella dopo, con lo stesso filtro', async () => {
    const finto = clientFinto({
      'rpc:agenda_salone': (r) => ({ data: { ...agenda(dalDi(r)), giorni: 7 }, error: null }),
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { Contenitore } = contenitore();
    await renderHook(
      () => useAgenda({ dal: '2026-12-07', giorni: 7, barbieri: ['b1'] }, { attiva: true }),
      { wrapper: Contenitore },
    );
    await waitFor(() => expect(finto.chiamate).toHaveLength(3));
    expect(finto.chiamate.map((c) => c.argomenti[0])).toEqual([
      { dal: '2026-12-07', giorni: 7, barbieri: ['b1'] },
      { dal: '2026-11-30', giorni: 7, barbieri: ['b1'] },
      { dal: '2026-12-14', giorni: 7, barbieri: ['b1'] },
    ]);
  });

  it('non attiva (sotto un’altra schermata): niente preletture né riletture ogni minuto', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    const finto = clientFinto({
      'rpc:agenda_salone': (r) => ({ data: agenda(dalDi(r)), error: null }),
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { Contenitore } = contenitore();
    const { result } = await renderHook(() => useAgenda({ dal: '2026-12-10' }, { attiva: false }), {
      wrapper: Contenitore,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(intervalloAgenda * 3);
    });
    expect(finto.chiamate).toHaveLength(1);
  });

  it('attiva: si rilegge ogni minuto', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    const finto = clientFinto({
      'rpc:agenda_salone': (r) => ({ data: agenda(dalDi(r)), error: null }),
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { Contenitore } = contenitore();
    const { result } = await renderHook(() => useAgenda({ dal: '2026-12-10' }, { attiva: true }), {
      wrapper: Contenitore,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const giorno = () =>
      finto.chiamate.filter((c) => (c.argomenti[0] as { dal: string }).dal === '2026-12-10').length;
    expect(giorno()).toBe(1);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(intervalloAgenda + 10);
    });
    expect(giorno()).toBe(2);
  });

  it('cambiando giorno resta il giorno di prima finché arriva il nuovo (niente lampi)', async () => {
    let rispondi: (() => void) | null = null;
    const finto = clientFinto({
      'rpc:agenda_salone': (r) => ({ data: agenda(dalDi(r)), error: null }),
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { Contenitore } = contenitore();
    const { result, rerender } = await renderHook(
      ({ dal }: { dal: string }) => useAgenda({ dal }, { attiva: false }),
      { wrapper: Contenitore, initialProps: { dal: '2026-12-10' } },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const lento = new Promise<void>((ok) => (rispondi = ok));
    jest.mocked(supabase).mockReturnValue(
      clientFinto({
        'rpc:agenda_salone': (r) => ({ data: agenda(dalDi(r)), error: null }),
      }).client,
    );
    const originale = jest.mocked(supabase).getMockImplementation();
    jest.mocked(supabase).mockImplementation(() => {
      const c = originale!();
      const rpc = c.rpc.bind(c);
      return {
        ...c,
        rpc: (...a: Parameters<typeof rpc>) =>
          lento.then(() => rpc(...a)) as unknown as ReturnType<typeof rpc>,
      } as typeof c;
    });
    await rerender({ dal: '2026-12-11' });
    expect(result.current.isPlaceholderData).toBe(true);
    expect((result.current.data as Agenda).dal).toBe('2026-12-10');
    await act(async () => rispondi?.());
    await waitFor(() => expect((result.current.data as Agenda).dal).toBe('2026-12-11'));
    expect(result.current.isPlaceholderData).toBe(false);
  });

  it('al cambio di account i dati di prima non restano nemmeno come segnaposto', async () => {
    const finto = clientFinto({
      'rpc:agenda_salone': (r) => ({ data: agenda(dalDi(r), [blocco]), error: null }),
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { Contenitore } = contenitore();
    const { result, rerender } = await renderHook(
      () => useAgenda({ dal: '2026-12-10' }, { attiva: false }),
      { wrapper: Contenitore },
    );
    await waitFor(() => expect(result.current.data?.appuntamenti).toHaveLength(1));
    jest.mocked(useSessione).mockReturnValue({
      sessione: { user: { id: 'u2' } } as never,
      caricamento: false,
      configurato: true,
    });
    jest
      .mocked(supabase)
      .mockReturnValue(
        clientFinto({ 'rpc:agenda_salone': () => new Promise(() => undefined) as never }).client,
      );
    await rerender({});
    expect(result.current.data).toBeUndefined();
    expect(result.current.isPlaceholderData).toBe(false);
  });

  it('una data impossibile nell’indirizzo non legge niente', async () => {
    const finto = clientFinto({});
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { Contenitore } = contenitore();
    const { result } = await renderHook(() => useAgenda({ dal: '2026-02-30' }, { attiva: true }), {
      wrapper: Contenitore,
    });
    expect(result.current.fetchStatus).toBe('idle');
    expect(finto.chiamate).toHaveLength(0);
  });

  it('"Solo il salone" (ruolo tolto mentre l’app è aperta): il ruolo si rilegge', async () => {
    const finto = clientFinto({
      'rpc:agenda_salone': { data: null, error: { code: '42501', message: 'Solo il salone' } },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { client, Contenitore } = contenitore();
    client.setQueryData(chiaviRuolo.ruolo('u1'), { proprietario: false, barbiereId: 'b1' });
    const { result } = await renderHook(() => useAgenda({ dal: '2026-12-10' }, { attiva: true }), {
      wrapper: Contenitore,
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(client.getQueryState(chiaviRuolo.ruolo('u1'))?.isInvalidated).toBe(true);
  });
});

describe('senza rete si legge e basta', () => {
  it('lettura fallita per la rete: i dati di prima restano e le scritture non partono', async () => {
    let rete = true;
    const finto = clientFinto({
      'rpc:agenda_salone': (r) =>
        rete
          ? { data: agenda(dalDi(r), [blocco]), error: null }
          : { data: null, error: new TypeError('Network request failed') },
      'rpc:salone_annulla_appuntamento': { data: null, error: null },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { Contenitore } = contenitore();
    const { result } = await renderHook(
      () => ({
        agenda: useAgenda({ dal: '2026-12-10' }, { attiva: false }),
        soloLettura: useSoloLettura(),
        annulla: useAnnullaAppuntamentoSalone(),
      }),
      { wrapper: Contenitore },
    );
    await waitFor(() => expect(result.current.agenda.isSuccess).toBe(true));
    expect(result.current.soloLettura).toBe(false);

    rete = false;
    // Senza aspettare: la lettura senza rete riprova per qualche secondo prima di arrendersi.
    await act(async () => {
      void result.current.agenda.refetch();
    });
    await waitFor(() => expect(result.current.soloLettura).toBe(true));
    // "Dati non aggiornati": la lettura è fallita (e riprova) con i dati di prima ancora lì.
    expect(result.current.agenda.data?.appuntamenti).toHaveLength(1);

    expect(await rifiuto(() => result.current.annulla.mutateAsync({ id, versione }))).toMatchObject(
      { code: 'senza_rete' },
    );
    expect(finto.chiamate.some((c) => c.tabella === 'rpc:salone_annulla_appuntamento')).toBe(false);

    // Tornata la rete, la rilettura (anche quella dopo il rifiuto) riaccende le scritture.
    rete = true;
    await act(() => result.current.agenda.refetch());
    await waitFor(() => expect(result.current.soloLettura).toBe(false));
    expect(result.current.agenda.isSuccess).toBe(true);
  });

  it('sul sito, con il browser che dice "offline", le scritture non partono', async () => {
    const finto = clientFinto({});
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { Contenitore } = contenitore();
    const { result } = await renderHook(
      () => ({ soloLettura: useSoloLettura(), mancato: useSegnaMancatoSalone() }),
      { wrapper: Contenitore },
    );
    await act(async () => onlineManager.setOnline(false));
    expect(result.current.soloLettura).toBe(true);
    expect(
      await rifiuto(() => result.current.mancato.mutateAsync({ id, mancato: true })),
    ).toMatchObject({ code: 'senza_rete' });
    expect(finto.chiamate).toHaveLength(0);
  });

  it('un errore che non è di rete non spegne le scritture', async () => {
    const finto = clientFinto({
      'rpc:agenda_salone': { data: null, error: { code: 'P0001', hint: 'parametri_non_validi' } },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { Contenitore } = contenitore();
    const { result } = await renderHook(
      () => ({
        agenda: useAgenda({ dal: '2026-12-10' }, { attiva: false }),
        soloLettura: useSoloLettura(),
      }),
      { wrapper: Contenitore },
    );
    await waitFor(() => expect(result.current.agenda.isError).toBe(true));
    expect(result.current.soloLettura).toBe(false);
  });
});

describe('modifiche del salone', () => {
  it('nuovo appuntamento: uno solo dei tre modi di dire chi viene', async () => {
    const finto = clientFinto({ 'rpc:salone_nuovo_appuntamento': { data: 'n1', error: null } });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { Contenitore } = contenitore();
    const { result } = await renderHook(() => useNuovoAppuntamentoSalone(), {
      wrapper: Contenitore,
    });
    const base = {
      servizioId: 's1',
      barbiereId: 'b1',
      inizio: new Date('2026-12-10T16:30:00Z'),
    };
    await act(() => result.current.mutateAsync({ ...base, chi: { tipo: 'app', clienteId: 'c1' } }));
    await act(() =>
      result.current.mutateAsync({
        ...base,
        chi: { tipo: 'senza_app', schedaId: 'k1' },
        fuoriOrarioOk: true,
      }),
    );
    let creato: string | undefined;
    await act(async () => {
      creato = await result.current.mutateAsync({
        ...base,
        chi: { tipo: 'nuovo', nome: '  Antonio ', cognome: ' ', telefono: '333 1234567' },
      });
    });
    const argomenti = finto.chiamate.map((c) => c.argomenti[0]);
    const comune = {
      servizio_id: 's1',
      barbiere_id: 'b1',
      inizio: '2026-12-10T16:30:00.000Z',
    };
    expect(argomenti).toEqual([
      {
        ...comune,
        cliente_id: 'c1',
        cliente_senza_app_id: null,
        nuovo_cliente: null,
        fuori_orario_ok: false,
      },
      {
        ...comune,
        cliente_id: null,
        cliente_senza_app_id: 'k1',
        nuovo_cliente: null,
        fuori_orario_ok: true,
      },
      {
        ...comune,
        cliente_id: null,
        cliente_senza_app_id: null,
        nuovo_cliente: {
          nome: 'Antonio',
          cognome: null,
          telefono: '333 1234567',
          crea_comunque: false,
        },
        fuori_orario_ok: false,
      },
    ]);
    expect(creato).toBe('n1');
  });

  it('modifica: passa la versione intatta; dopo, agenda e dettaglio si rileggono', async () => {
    const finto = clientFinto({ 'rpc:salone_modifica_appuntamento': { data: null, error: null } });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { client, Contenitore } = contenitore();
    client.setQueryData(chiaviGestionale.appuntamento('u1', id), { id });
    client.setQueryData(chiaviGestionale.agenda('u1', { dal: '2026-12-10' }), {
      dal: '2026-12-10',
    });
    const { result } = await renderHook(() => useModificaAppuntamentoSalone(), {
      wrapper: Contenitore,
    });
    await act(() =>
      result.current.mutateAsync({
        id,
        versione,
        inizio: new Date('2026-12-11T09:00:00Z'),
        barbiereId: 'b2',
        servizioId: 's2',
      }),
    );
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({
      appuntamento_id: id,
      versione,
      inizio: '2026-12-11T09:00:00.000Z',
      barbiere_id: 'b2',
      servizio_id: 's2',
      fuori_orario_ok: false,
    });
    expect(client.getQueryState(chiaviGestionale.appuntamento('u1', id))?.isInvalidated).toBe(true);
    expect(
      client.getQueryState(chiaviGestionale.agenda('u1', { dal: '2026-12-10' }))?.isInvalidated,
    ).toBe(true);
  });

  it('versione vecchia (appuntamento_cambiato): errore alla schermata e dati riletti', async () => {
    const finto = clientFinto({
      'rpc:salone_annulla_appuntamento': {
        data: null,
        error: { code: 'P0001', hint: 'appuntamento_cambiato' },
      },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { client, Contenitore } = contenitore();
    client.setQueryData(chiaviGestionale.appuntamento('u1', id), { id });
    const { result } = await renderHook(() => useAnnullaAppuntamentoSalone(), {
      wrapper: Contenitore,
    });
    expect(
      await rifiuto(() =>
        result.current.mutateAsync({ id, versione: '2026-01-01T00:00:00+00:00' }),
      ),
    ).toMatchObject({ hint: 'appuntamento_cambiato' });
    await waitFor(() =>
      expect(client.getQueryState(chiaviGestionale.appuntamento('u1', id))?.isInvalidated).toBe(
        true,
      ),
    );
  });

  it('annulla: il blocco sparisce subito da ogni agenda già letta', async () => {
    const finto = clientFinto({
      'rpc:agenda_salone': (r) => ({ data: agenda(dalDi(r), [blocco]), error: null }),
      'rpc:salone_annulla_appuntamento': { data: null, error: null },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { client, Contenitore } = contenitore();
    const { result } = await renderHook(
      () => ({
        agenda: useAgenda({ dal: '2026-12-10' }, { attiva: false }),
        annulla: useAnnullaAppuntamentoSalone(),
      }),
      { wrapper: Contenitore },
    );
    await waitFor(() => expect(result.current.agenda.data?.appuntamenti).toHaveLength(1));
    // La rilettura dopo l'annullamento risponde già senza il blocco.
    jest.mocked(supabase).mockReturnValue(
      clientFinto({
        'rpc:agenda_salone': (r) => ({ data: agenda(dalDi(r)), error: null }),
        'rpc:salone_annulla_appuntamento': { data: null, error: null },
      }).client,
    );
    await act(() => result.current.annulla.mutateAsync({ id, versione }));
    const inCache = client.getQueryData<Agenda>(
      chiaviGestionale.agenda('u1', { dal: '2026-12-10' }),
    );
    expect(inCache?.appuntamenti).toHaveLength(0);
  });

  it('con gli annullati del giorno in cache annulla e non venuto riescono (niente errore finto)', async () => {
    const finto = clientFinto({
      'rpc:salone_annulla_appuntamento': { data: null, error: null },
      'rpc:salone_segna_mancato': { data: null, error: null },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { client, Contenitore } = contenitore();
    // Il filtro "Annullati" dell'elenco tiene la sua lettura sotto le agende, con un'altra forma.
    client.setQueryData(chiaviGestionale.annullati('u1', '2026-12-10'), {
      dal: '2026-12-10',
      annullati: [],
    });
    const chiave = chiaviGestionale.agenda('u1', { dal: '2026-12-10' });
    client.setQueryData(chiave, { dal: '2026-12-10', appuntamenti: [{ id, stato: 'prenotato' }] });
    const { result } = await renderHook(
      () => ({ annulla: useAnnullaAppuntamentoSalone(), mancato: useSegnaMancatoSalone() }),
      { wrapper: Contenitore },
    );
    await act(() => result.current.mancato.mutateAsync({ id, mancato: true }));
    await act(() => result.current.annulla.mutateAsync({ id, versione }));
    expect(client.getQueryData<Agenda>(chiave)?.appuntamenti).toEqual([]);
    expect(client.getQueryData(chiaviGestionale.annullati('u1', '2026-12-10'))).toEqual({
      dal: '2026-12-10',
      annullati: [],
    });
  });

  it('non venuto ed era venuto cambiano lo stato nella cache subito', async () => {
    const finto = clientFinto({ 'rpc:salone_segna_mancato': { data: null, error: null } });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { client, Contenitore } = contenitore();
    const chiave = chiaviGestionale.agenda('u1', { dal: '2026-12-10' });
    client.setQueryData(chiave, {
      dal: '2026-12-10',
      appuntamenti: [
        { id, stato: 'prenotato' },
        { id: 'altro', stato: 'prenotato' },
      ],
    });
    const { result } = await renderHook(() => useSegnaMancatoSalone(), { wrapper: Contenitore });
    await act(() => result.current.mutateAsync({ id, mancato: true }));
    expect(
      client.getQueryData<{ appuntamenti: { id: string; stato: string }[] }>(chiave)?.appuntamenti,
    ).toEqual([
      { id, stato: 'mancato' },
      { id: 'altro', stato: 'prenotato' },
    ]);
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({ appuntamento_id: id, mancato: true });
    await act(() => result.current.mutateAsync({ id, mancato: false }));
    expect(
      client.getQueryData<{ appuntamenti: { id: string; stato: string }[] }>(chiave)
        ?.appuntamenti[0]?.stato,
    ).toBe('prenotato');
  });

  it('42501 su una modifica: il ruolo si rilegge', async () => {
    const finto = clientFinto({
      'rpc:salone_segna_mancato': {
        data: null,
        error: { code: '42501', message: 'Solo il salone' },
      },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { client, Contenitore } = contenitore();
    client.setQueryData(chiaviRuolo.ruolo('u1'), { proprietario: false, barbiereId: 'b1' });
    const { result } = await renderHook(() => useSegnaMancatoSalone(), { wrapper: Contenitore });
    expect(await rifiuto(() => result.current.mutateAsync({ id, mancato: true }))).toMatchObject({
      code: '42501',
    });
    await waitFor(() =>
      expect(client.getQueryState(chiaviRuolo.ruolo('u1'))?.isInvalidated).toBe(true),
    );
  });
});

describe('useDettaglioAppuntamento', () => {
  it('ogni apertura rilegge (la versione deve essere quella di adesso)', async () => {
    const finto = clientFinto({
      'rpc:appuntamento_salone': {
        data: {
          id,
          barbiere_id: 'b1',
          servizio_id: 's1',
          inizio: '2026-12-10T16:30:00+00:00',
          fine: '2026-12-10T17:00:00+00:00',
          stato: 'prenotato',
          aggiornato_il: versione,
          cliente: { tipo: 'anonimo' },
          storico: [],
        },
        error: null,
      },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const { Contenitore } = contenitore();
    const primo = await renderHook(() => useDettaglioAppuntamento(id, { attiva: true }), {
      wrapper: Contenitore,
    });
    await waitFor(() => expect(primo.result.current.data?.versione).toBe(versione));
    await primo.unmount();
    const secondo = await renderHook(() => useDettaglioAppuntamento(id, { attiva: true }), {
      wrapper: Contenitore,
    });
    // Subito quello già letto, intanto si rilegge.
    expect(secondo.result.current.data?.versione).toBe(versione);
    await waitFor(() => expect(finto.chiamate).toHaveLength(2));
  });
});
