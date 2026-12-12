import { renderHook } from '@testing-library/react-native';

import { usePassiAvvio } from '@/lib/avvio';
import { useBarbieri, useSalone } from '@/lib/salone';

jest.mock('@/lib/salone', () => ({ useSalone: jest.fn(), useBarbieri: jest.fn() }));
jest.mock('@/lib/sessione', () => ({ useSessione: () => ({ caricamento: false }) }));
jest.mock('@/theme/caricamento-font', () => ({ useFontPronti: () => true }));

type Stato = { isPending: boolean; failureCount: number };
const salone = jest.mocked(useSalone);
const barbieri = jest.mocked(useBarbieri);

async function datiCon(s: Stato, b: Stato) {
  salone.mockReturnValue(s as unknown as ReturnType<typeof useSalone>);
  barbieri.mockReturnValue(b as unknown as ReturnType<typeof useBarbieri>);
  const { result } = await renderHook(() => usePassiAvvio());
  return result.current.dati;
}

const inViaggio = { isPending: true, failureCount: 0 };
const arrivati = { isPending: false, failureCount: 0 };
const fallitoUnaVolta = { isPending: true, failureCount: 1 };

describe("passo dei dati dell'avvio", () => {
  it('fatto quando salone e barbieri sono arrivati', async () => {
    expect(await datiCon(arrivati, arrivati)).toBe(true);
  });

  it('non fatto finché uno dei due è in viaggio', async () => {
    expect(await datiCon(arrivati, inViaggio)).toBe(false);
    expect(await datiCon(inViaggio, arrivati)).toBe(false);
  });

  it('fatto al primo tentativo fallito: senza rete il logo non aspetta i nuovi tentativi', async () => {
    expect(await datiCon(fallitoUnaVolta, arrivati)).toBe(true);
    expect(await datiCon(fallitoUnaVolta, fallitoUnaVolta)).toBe(true);
    expect(await datiCon(fallitoUnaVolta, inViaggio)).toBe(false);
  });
});
