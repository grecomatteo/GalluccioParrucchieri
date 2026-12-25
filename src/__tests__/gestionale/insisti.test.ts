// Una scrittura ripetibile: quante volte si riprova e quanto si aspetta in tutto.
import { insisti } from '@/lib/gestionale/insisti';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('un server che non risponde mai: due tentativi, e si smette entro 20 secondi', async () => {
  const segnali: AbortSignal[] = [];
  const inizio = Date.now();
  const esito = insisti((segnale) => {
    segnali.push(segnale);
    return new Promise<never>(() => undefined);
  }).catch((e: Error) => ({ nome: e.name, dopo: Date.now() - inizio }));
  await jest.advanceTimersByTimeAsync(60_000);
  const { nome, dopo } = (await esito) as { nome: string; dopo: number };
  expect(nome).toBe('TempoScaduto');
  expect(dopo).toBeLessThanOrEqual(20_000);
  expect(segnali).toHaveLength(2);
  expect(segnali.every((s) => s.aborted)).toBe(true);
});

it('un rifiuto del server non si ripete', async () => {
  const rifiuto = { code: 'P0001', hint: 'codice_scaduto' };
  const tenta = jest.fn().mockRejectedValue(rifiuto);
  await expect(insisti(tenta)).rejects.toBe(rifiuto);
  expect(tenta).toHaveBeenCalledTimes(1);
});
