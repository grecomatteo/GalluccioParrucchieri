import { messaggioErrore } from '@/lib/accesso/errori';
import { conTempoMassimo } from '@/lib/rete';

function fetchCheAspetta() {
  return jest.fn(
    (_indirizzo: RequestInfo | URL, opzioni?: RequestInit) =>
      new Promise<Response>((_risolvi, rifiuta) => {
        opzioni?.signal?.addEventListener('abort', () => rifiuta(opzioni.signal?.reason));
      }),
  );
}

describe('tempo massimo delle richieste', () => {
  afterEach(() => jest.useRealTimers());

  it('una richiesta appesa diventa un errore allo scadere', async () => {
    jest.useFakeTimers();
    const richiesta = conTempoMassimo(fetchCheAspetta(), 15_000)('https://api.esempio.it/x');
    const esito = expect(richiesta).rejects.toThrow('Network request failed');
    jest.advanceTimersByTime(15_000);
    await esito;
  });

  it('allo scadere il cliente legge "Connessione assente o lenta"', () => {
    const errore = new TypeError('Network request failed: tempo massimo superato');
    expect(messaggioErrore(errore)).toMatch(/Connessione assente o lenta/);
  });

  it('una risposta in tempo passa così com’è e non lascia timer', async () => {
    jest.useFakeTimers();
    const risposta = { ok: true } as Response;
    const base = jest.fn(async () => risposta);
    await expect(conTempoMassimo(base, 15_000)('https://api.esempio.it/x')).resolves.toBe(risposta);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('rispetta l’interruzione di chi chiama', async () => {
    const esterno = new AbortController();
    const richiesta = conTempoMassimo(fetchCheAspetta(), 15_000)('https://api.esempio.it/x', {
      signal: esterno.signal,
    });
    esterno.abort(new Error('annullata'));
    await expect(richiesta).rejects.toThrow('annullata');
  });

  it('passa intestazioni e corpo alla richiesta vera', async () => {
    const base = jest.fn(async () => ({ ok: true }) as Response);
    await conTempoMassimo(base)('https://api.esempio.it/x', {
      method: 'POST',
      headers: { apikey: 'k' },
      body: '{}',
    });
    expect(base).toHaveBeenCalledWith(
      'https://api.esempio.it/x',
      expect.objectContaining({ method: 'POST', headers: { apikey: 'k' }, body: '{}' }),
    );
  });
});
