// L'agenda aperta dal tocco su un avviso dello staff (`?apri=<id>`): giorno nel fuso del salone e
// barbiere dell'appuntamento, poi `apri` esce dall'indirizzo e si apre il dettaglio; id strani o illeggibili non fanno
// niente oltre a togliere il parametro.
import { renderHook } from '@testing-library/react-native';
import { router } from 'expo-router';

import { useApriAppuntamento, type LetturaDaAprire } from '@/lib/gestionale/apri';
import { parametroUuid } from '@/lib/prenotazione/parametri';

jest.mock('expo-router', () => ({ router: { setParams: jest.fn(), push: jest.fn() } }));

const ID = 'c0000000-0000-4000-8000-000000000001';
let corrente: LetturaDaAprire = { isError: false };
const lettura = (v: LetturaDaAprire) => (corrente = v);
/** Come la schermata: id controllato e lettura del dettaglio. */
function useComeLaSchermata(parametro: string | undefined, fuso: string | undefined) {
  useApriAppuntamento(parametro, parametroUuid(parametro), fuso, corrente);
}

beforeEach(() => {
  jest.clearAllMocks();
  lettura({ data: undefined, isError: false });
});

it('senza parametro non legge niente e non tocca l indirizzo', async () => {
  await renderHook(() => useComeLaSchermata(undefined, 'Europe/Rome'));
  expect(router.setParams).not.toHaveBeenCalled();
});

it('va al giorno del salone e al barbiere dell appuntamento, poi toglie apri', async () => {
  // Le 23:30 UTC del 13 dicembre sono già il 14 a Roma.
  lettura({
    data: { inizio: new Date('2026-12-13T23:30:00Z'), barbiereId: 'b2' },
    isError: false,
  });
  await renderHook(() => useComeLaSchermata(ID.toUpperCase(), 'Europe/Rome'));
  expect(parametroUuid(ID.toUpperCase())).toBe(ID);
  expect(router.setParams).toHaveBeenCalledWith({
    giorno: '2026-12-14',
    barbiere: 'b2',
    vista: 'giorno',
    apri: undefined,
  });
  // Sopra il giorno giusto si apre il dettaglio.
  expect(router.push).toHaveBeenCalledWith({ pathname: '/agenda/[id]', params: { id: ID } });
});

it('aspetta il dettaglio e il fuso del salone', async () => {
  const { rerender } = await renderHook(
    ({ fuso }: { fuso: string | undefined }) => useComeLaSchermata(ID, fuso),
    {
      initialProps: { fuso: undefined as string | undefined },
    },
  );
  expect(router.setParams).not.toHaveBeenCalled();
  lettura({ data: { inizio: new Date('2026-12-10T10:00:00Z'), barbiereId: 'b1' }, isError: false });
  await rerender({ fuso: undefined });
  expect(router.setParams).not.toHaveBeenCalled();
  await rerender({ fuso: 'Europe/Rome' });
  expect(router.setParams).toHaveBeenCalledTimes(1);
});

it('id malformato o appuntamento che non si legge: toglie solo il parametro', async () => {
  await renderHook(() => useComeLaSchermata('../profilo', 'Europe/Rome'));
  expect(router.setParams).toHaveBeenLastCalledWith({ apri: undefined });
  jest.clearAllMocks();
  lettura({ data: undefined, isError: true });
  await renderHook(() => useComeLaSchermata(ID, 'Europe/Rome'));
  expect(router.setParams).toHaveBeenCalledWith({ apri: undefined });
  expect(router.push).not.toHaveBeenCalled();
});

it('con il dettaglio vecchio in cache aspetta la rilettura: va al giorno nuovo', async () => {
  // Visto ieri, spostato da un altro: in cache c'è ancora il 10, la rilettura dice 12.
  lettura({
    data: { inizio: new Date('2026-12-10T10:00:00Z'), barbiereId: 'b1' },
    isError: false,
    isFetching: true,
  });
  const { rerender } = await renderHook(() => useComeLaSchermata(ID, 'Europe/Rome'));
  expect(router.setParams).not.toHaveBeenCalled();
  expect(router.push).not.toHaveBeenCalled();

  lettura({
    data: { inizio: new Date('2026-12-12T15:00:00Z'), barbiereId: 'b2' },
    isError: false,
    isFetching: false,
  });
  await rerender({});
  expect(router.setParams).toHaveBeenCalledWith({
    giorno: '2026-12-12',
    barbiere: 'b2',
    vista: 'giorno',
    apri: undefined,
  });
  expect(router.push).toHaveBeenCalledTimes(1);
});

it('rilettura fallita per la rete con una copia in cache: apre la copia', async () => {
  lettura({
    data: { inizio: new Date('2026-12-10T10:00:00Z'), barbiereId: 'b1' },
    isError: true,
    isFetching: false,
  });
  await renderHook(() => useComeLaSchermata(ID, 'Europe/Rome'));
  expect(router.setParams).toHaveBeenCalledWith(
    expect.objectContaining({ giorno: '2026-12-10', barbiere: 'b1', apri: undefined }),
  );
  expect(router.push).toHaveBeenCalledTimes(1);
});

it('errore in cache ma una nuova lettura in corso: aspetta, non toglie apri', async () => {
  lettura({ data: undefined, isError: true, isFetching: true });
  await renderHook(() => useComeLaSchermata(ID, 'Europe/Rome'));
  expect(router.setParams).not.toHaveBeenCalled();
});
