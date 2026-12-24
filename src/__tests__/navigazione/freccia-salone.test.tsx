// La freccia delle pagine di Salone porta dove c'è scritto: alla pagina di prima o, se la pagina
// è aperta da un indirizzo, all'elenco a cui appartiene.
import { router, Slot } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import * as LayoutSalone from '@/app/(gestionale)/salone/_layout';

const pagina = (nome: string) =>
  function Pagina() {
    return <Text>{nome}</Text>;
  };

const app = {
  _layout: () => <Slot />,
  'salone/_layout': LayoutSalone,
  'salone/index': pagina('pagina Salone'),
  'salone/servizi/index': pagina('pagina Servizi'),
  'salone/servizi/[id]': pagina('pagina Servizio'),
  'salone/barbieri/[id]': pagina('pagina Barbiere'),
  'salone/chiusure/nuova': pagina('pagina Nuova chiusura'),
};

const indietro = () => fireEvent.press(screen.getByRole('button', { name: 'Indietro' }));

it('aperto da un indirizzo, un servizio torna ai servizi e poi a Salone', async () => {
  await renderRouter(app, { initialUrl: '/salone/servizi/1' });
  expect(screen.getByText('Servizi e prezzi')).toBeOnTheScreen();
  await indietro();
  expect(screen).toHavePathname('/salone/servizi');
  await indietro();
  expect(screen).toHavePathname('/salone');
});

it('dall’elenco si torna all’elenco', async () => {
  await renderRouter(app, { initialUrl: '/salone/servizi' });
  await act(async () => router.push('/salone/servizi/1'));
  await indietro();
  expect(screen).toHavePathname('/salone/servizi');
});

it('un’assenza aperta dalla pagina di un barbiere torna al barbiere, e lo dice', async () => {
  await renderRouter(app, { initialUrl: '/salone/barbieri/1' });
  await act(async () => router.push('/salone/chiusure/nuova'));
  expect(screen.getByText('Barbiere')).toBeOnTheScreen();
  await indietro();
  expect(screen).toHavePathname('/salone/barbieri/1');
});
