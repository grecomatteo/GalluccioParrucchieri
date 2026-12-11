// I dati personali aperti da un indirizzo (sito, pagina ricaricata): sotto c'è il profilo, quindi
// "indietro" e "Salva" tornano al profilo e non alla Home (revisione finale della tappa 1).
import { Tabs } from 'expo-router/js-tabs';
import { router, Stack } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import * as LayoutProfilo from '@/app/(cliente)/profilo/_layout';

const schermata = (nome: string) =>
  function Schermata() {
    return <Text>{nome}</Text>;
  };

const app = {
  _layout: () => <Stack screenOptions={{ headerShown: false }} />,
  '(cliente)/_layout': () => (
    <Tabs>
      {['index', 'profilo'].map((nome) => (
        <Tabs.Screen key={nome} name={nome} />
      ))}
    </Tabs>
  ),
  '(cliente)/index': schermata('schermata Home'),
  '(cliente)/profilo/_layout': LayoutProfilo,
  '(cliente)/profilo/index': schermata('schermata Profilo'),
  '(cliente)/profilo/dati': schermata('schermata Dati'),
};

it('da /profilo/dati aperto da un indirizzo, indietro porta al profilo', async () => {
  await renderRouter(app, { initialUrl: '/profilo/dati' });
  expect(await screen.findByText('schermata Dati')).toBeOnTheScreen();

  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());

  expect(screen).toHavePathname('/profilo');
  expect(await screen.findByText('schermata Profilo')).toBeOnTheScreen();
});
