import { fetchConTempoMassimo, TempoScaduto } from '@/lib/tempo-massimo';

/** Una fetch finta che non risponde mai, ma si interrompe col segnale come quella vera. */
function fetchAppesa() {
  return jest.fn(
    (_indirizzo: RequestInfo | URL, opzioni?: RequestInit) =>
      new Promise<Response>((_risolvi, rifiuta) => {
        opzioni?.signal?.addEventListener('abort', () =>
          rifiuta(Object.assign(new Error('Aborted'), { name: 'AbortError' })),
        );
      }),
  );
}

describe('fetch con tempo massimo', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('interrompe una richiesta ad Auth che non risponde', async () => {
    const richiesta = fetchAppesa();
    const promessa = fetchConTempoMassimo(20, richiesta)('https://api.esempio.it/auth/v1/token');
    jest.advanceTimersByTime(20_000);
    await expect(promessa).rejects.toBeInstanceOf(TempoScaduto);
  });

  it('vale anche per il database', async () => {
    const promessa = fetchConTempoMassimo(
      5,
      fetchAppesa(),
    )(new URL('https://api.esempio.it/rest/v1/profili'));
    jest.advanceTimersByTime(5_000);
    await expect(promessa).rejects.toBeInstanceOf(TempoScaduto);
  });

  it('non tocca gli invii di foto né altri indirizzi', async () => {
    const risposta = new Response('ok');
    const richiesta = jest.fn(async () => risposta);
    const opzioni = { method: 'POST' };
    await fetchConTempoMassimo(5, richiesta)('https://api.esempio.it/storage/v1/object/x', opzioni);
    expect(richiesta).toHaveBeenCalledWith('https://api.esempio.it/storage/v1/object/x', opzioni);
  });

  it('rispetta chi interrompe da sé la richiesta, senza dire "tempo scaduto"', async () => {
    const esterno = new AbortController();
    const promessa = fetchConTempoMassimo(20, fetchAppesa())('https://x.it/auth/v1/user', {
      signal: esterno.signal,
    });
    esterno.abort();
    await expect(promessa).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('passa la risposta e ferma il timer quando il server risponde', async () => {
    const risposta = new Response('{}');
    const richiesta = jest.fn(async () => risposta);
    await expect(
      fetchConTempoMassimo(20, richiesta)('https://x.it/auth/v1/settings'),
    ).resolves.toBe(risposta);
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('fetch con tempo massimo e Request', () => {
  it('segue il segnale di una Request passata come indirizzo', async () => {
    const esterno = new AbortController();
    const richiesta = fetchAppesa();
    const promessa = fetchConTempoMassimo(
      20,
      richiesta,
    )(new Request('https://x.it/rest/v1/profili', { signal: esterno.signal }));
    esterno.abort();
    await expect(promessa).rejects.toMatchObject({ name: 'AbortError' });
  });
});
