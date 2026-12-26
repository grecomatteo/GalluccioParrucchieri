// Da una foto a Prenota e ritorno, con il router vero.
import { Tabs } from 'expo-router/js-tabs';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { BackHandler, Pressable, Text } from 'react-native';

import { useScordaCambiandoScheda, useTornaDaPrenota } from '@/lib/navigazione/prenota';
import { rottaPrenotaCon } from '@/lib/prenotazione/parametri';

const pagina = (nome: string) =>
  function Pagina() {
    return <Text>{nome}</Text>;
  };
const Pila = () => <Stack screenOptions={{ headerShown: false }} />;

function Prenota() {
  const { barbiere } = useLocalSearchParams<{ barbiere?: string }>();
  const indietro = useTornaDaPrenota();
  useScordaCambiandoScheda('barbiere');
  return (
    <>
      <Text>{`con ${barbiere ?? 'chiunque'}`}</Text>
      <Pressable accessibilityRole="button" onPress={indietro}>
        <Text>Indietro</Text>
      </Pressable>
    </>
  );
}

const app = {
  _layout: Pila,
  '(cliente)/_layout': () => (
    <Tabs>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="prenota" />
    </Tabs>
  ),
  '(cliente)/index': pagina('Home'),
  '(cliente)/prenota/_layout': Pila,
  '(cliente)/prenota/index': Prenota,
  '(cliente)/prenota/orario': pagina('Orario'),
  'lavori/_layout': Pila,
  'lavori/index': pagina('Lavori'),
  'lavori/[id]': pagina('Foto'),
  appuntamenti: pagina('Appuntamenti'),
};
const vai = (f: () => void) => act(async () => f());

async function daUnaFoto() {
  await renderRouter(app, { initialUrl: '/' });
  await vai(() => router.push('/lavori'));
  await vai(() => router.push('/lavori/1'));
  await vai(() => router.navigate(rottaPrenotaCon('luigi')));
  expect(screen.getByText('con luigi')).toBeOnTheScreen();
}

it('da una foto: la freccia riporta alla foto, e da lì all’elenco', async () => {
  await daUnaFoto();
  await fireEvent.press(screen.getByRole('button', { name: 'Indietro' }));
  expect(screen).toHavePathname('/lavori/1');
  await vai(() => router.back());
  expect(screen).toHavePathname('/lavori');
});

it('il tasto indietro di Android fa lo stesso', async () => {
  const ascolta = jest.spyOn(BackHandler, 'addEventListener');
  await daUnaFoto();
  const premi = ascolta.mock.calls.at(-1)?.[1];
  await vai(() => expect((premi as unknown as () => boolean)()).toBe(true));
  expect(screen).toHavePathname('/lavori/1');
});

it('dal menu: la freccia torna alla Home', async () => {
  await renderRouter(app, { initialUrl: '/' });
  await vai(() => router.navigate('/prenota'));
  await fireEvent.press(screen.getByRole('button', { name: 'Indietro' }));
  expect(screen).toHavePathname('/');
});

it('aperta da un indirizzo: la freccia va alla Home', async () => {
  await renderRouter(app, { initialUrl: '/prenota' });
  await fireEvent.press(screen.getByRole('button', { name: 'Indietro' }));
  expect(screen).toHavePathname('/');
});

it('cambiando scheda il barbiere si scorda; con una pagina aperta sopra no', async () => {
  await renderRouter(app, { initialUrl: '/prenota?barbiere=luigi' });
  await vai(() => router.push('/prenota/orario'));
  await vai(() => router.back());
  await vai(() => router.push('/appuntamenti'));
  await vai(() => router.back());
  expect(screen.getByText('con luigi')).toBeOnTheScreen();
  await vai(() => router.navigate('/'));
  await vai(() => router.navigate('/prenota'));
  expect(screen.getByText('con chiunque')).toBeOnTheScreen();
});
