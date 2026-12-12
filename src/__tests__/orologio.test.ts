import { adessoServer, azzeraOrologio, registraOraServer } from '@/lib/orologio';
import { fetchConTempoMassimo } from '@/lib/tempo-massimo';

afterEach(azzeraOrologio);

describe('ora del server', () => {
  it('senza risposte vale l’ora del telefono', () => {
    expect(Math.abs(adessoServer().getTime() - Date.now())).toBeLessThan(50);
  });

  it('tiene lo scarto letto dall’intestazione Date', () => {
    const dueGiorni = 2 * 24 * 3600 * 1000;
    registraOraServer(new Date(Date.now() + dueGiorni).toUTCString());
    expect(adessoServer().getTime() - Date.now()).toBeGreaterThan(dueGiorni - 2000);
  });

  it('scarti di pochi secondi sono rumore; valori illeggibili si ignorano', () => {
    registraOraServer(new Date(Date.now() + 3000).toUTCString());
    expect(Math.abs(adessoServer().getTime() - Date.now())).toBeLessThan(50);
    registraOraServer('ieri');
    registraOraServer(null);
    expect(Math.abs(adessoServer().getTime() - Date.now())).toBeLessThan(50);
  });

  it('il fetch del database registra l’ora di ogni risposta', async () => {
    const unOra = 3600 * 1000;
    const finto = jest.fn(() =>
      Promise.resolve(
        new Response('[]', { headers: { date: new Date(Date.now() - unOra).toUTCString() } }),
      ),
    );
    await fetchConTempoMassimo(
      20,
      finto as unknown as typeof fetch,
    )('https://x.test/rest/v1/rpc/orari_liberi');
    expect(Date.now() - adessoServer().getTime()).toBeGreaterThan(unOra - 2000);
  });
});
