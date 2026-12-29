import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, Linking, Platform, Text } from 'react-native';

import { ControlloVersione } from '@/components/aggiorna-app';
import { useSalone } from '@/lib/salone';

jest.mock('expo-application', () => ({ nativeApplicationVersion: '1.1.0' }));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/salone', () => ({ ...jest.requireActual('@/lib/salone'), useSalone: jest.fn() }));

const store = 'https://apps.apple.com/it/app/id1';
const contatti = {
  indirizzo: null,
  citta: null,
  telefono: '+390812345678',
  whatsapp: null,
  instagram: null,
  posizione: null,
};
const refetch = jest.fn();
function risponde(minima: string | null, quando = Date.now() + 1000) {
  jest.mocked(useSalone).mockReturnValue({
    data: { contatti, orari: [], fuso: 'Europe/Rome', versione: minima && { minima, store } },
    dataUpdatedAt: quando,
    refetch,
  } as never);
}
const apri = () =>
  render(
    <ControlloVersione>
      <Text>Home</Text>
    </ControlloVersione>,
  );

beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
  refetch.mockClear();
});
afterEach(() => jest.restoreAllMocks());

it.each([
  ['uguale al minimo', '1.1.0'],
  ['sopra il minimo', '1.0.9'],
  ['senza minimo', null],
])('%s: l’app si apre', async (_nome, minima) => {
  risponde(minima);
  await apri();
  expect(screen.getByText('Home')).toBeOnTheScreen();
});

it('sotto il minimo: solo aggiornare o chiamare il salone', async () => {
  risponde('1.10.0');
  await apri();
  expect(screen.queryByText('Home')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Aggiorna, apre App Store' }));
  expect(Linking.openURL).toHaveBeenLastCalledWith(store);
  await fireEvent.press(screen.getByRole('button', { name: 'Chiama il salone' }));
  expect(Linking.openURL).toHaveBeenLastCalledWith('tel:+390812345678');
});

it('la copia sul telefono non blocca: senza rete si entra', async () => {
  risponde('1.10.0', Date.now() - 5 * 60 * 1000);
  await apri();
  expect(screen.getByText('Home')).toBeOnTheScreen();
});

it('ancora nessuna risposta: si entra', async () => {
  jest.mocked(useSalone).mockReturnValue({ data: undefined, dataUpdatedAt: 0, refetch } as never);
  await apri();
  expect(screen.getByText('Home')).toBeOnTheScreen();
});

it('tornando sull’app si richiede il minimo: se è stato abbassato si rientra', async () => {
  let torna: (stato: 'active') => void = () => undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, f: typeof torna) => {
    torna = f;
    return { remove: jest.fn() };
  }) as never);
  risponde('1.10.0');
  await apri();
  await act(async () => torna('active'));
  expect(refetch).toHaveBeenCalledTimes(1);
});

it('lo store non si apre: dice come trovarla', async () => {
  jest.mocked(Linking.openURL).mockRejectedValue(new Error('x'));
  risponde('1.10.0');
  await apri();
  await fireEvent.press(screen.getByRole('button', { name: 'Aggiorna, apre App Store' }));
  expect(
    await screen.findByText(/Cerca "Galluccio Parrucchieri" nell’App Store/),
  ).toBeOnTheScreen();
});
