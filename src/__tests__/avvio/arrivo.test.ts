import { act, renderHook } from '@testing-library/react-native';

import {
  attesaMisuraMs,
  impostaAperturaInCorso,
  misuraArrivo,
  registraArrivo,
  useAperturaInCorso,
} from '@/lib/avvio/arrivo';

afterEach(() => impostaAperturaInCorso(false));

describe("logo d'arrivo dell'apertura", () => {
  it("senza un logo registrato non c'è arrivo", async () => {
    await expect(misuraArrivo()).resolves.toBeNull();
  });

  it("misura il logo registrato; togliendolo, l'arrivo sparisce", async () => {
    const rettangolo = { x: 10, y: 20, larghezza: 97, altezza: 64 };
    const togli = registraArrivo(async () => rettangolo);
    await expect(misuraArrivo()).resolves.toEqual(rettangolo);
    togli();
    await expect(misuraArrivo()).resolves.toBeNull();
  });

  it('un logo che si toglie tardi non cancella quello registrato dopo di lui', async () => {
    const togliPrimo = registraArrivo(async () => ({ x: 0, y: 0, larghezza: 1, altezza: 1 }));
    const secondo = { x: 5, y: 5, larghezza: 2, altezza: 2 };
    const togliSecondo = registraArrivo(async () => secondo);
    togliPrimo();
    await expect(misuraArrivo()).resolves.toEqual(secondo);
    togliSecondo();
  });

  it('una misura che fallisce vale come nessun arrivo (il logo svanisce)', async () => {
    const togli = registraArrivo(async () => {
      throw new Error('vista smontata');
    });
    await expect(misuraArrivo()).resolves.toBeNull();
    togli();
  });

  it('una misura che non risponde mai si abbandona dopo il tempo massimo', async () => {
    jest.useFakeTimers();
    const togli = registraArrivo(() => new Promise(() => undefined));
    const misura = misuraArrivo();
    jest.advanceTimersByTime(attesaMisuraMs);
    await expect(misura).resolves.toBeNull();
    togli();
    jest.useRealTimers();
  });

  it('chi legge "in corso" si aggiorna quando l\'apertura comincia e finisce', async () => {
    const { result } = await renderHook(() => useAperturaInCorso());
    expect(result.current).toBe(false);
    await act(() => impostaAperturaInCorso(true));
    expect(result.current).toBe(true);
    await act(() => impostaAperturaInCorso(false));
    expect(result.current).toBe(false);
  });
});
