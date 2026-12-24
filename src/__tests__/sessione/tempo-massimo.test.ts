import { entro, fetchConTempoMassimo, TempoScaduto } from '@/lib/tempo-massimo';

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

// 0.3.0-P21
describe('entro', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('rifiuta allo scadere e interrompe la richiesta, che così non parte più tardi', async () => {
    let segnale: AbortSignal | undefined;
    const attesa = entro(10, (s) => {
      segnale = s;
      return new Promise<string>(() => undefined);
    });
    jest.advanceTimersByTime(9_999);
    expect(segnale?.aborted).toBe(false);
    jest.advanceTimersByTime(1);
    await expect(attesa).rejects.toBeInstanceOf(TempoScaduto);
    expect(segnale?.aborted).toBe(true);
  });

  it('passa risposta ed errore dell’azione e ferma il timer', async () => {
    await expect(entro(10, async () => 'fatto')).resolves.toBe('fatto');
    const errore = new Error('no');
    await expect(entro(10, () => Promise.reject(errore))).rejects.toBe(errore);
    expect(jest.getTimerCount()).toBe(0);
  });
});
