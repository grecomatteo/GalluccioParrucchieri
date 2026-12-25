// La testata delle pagine aperte da una pila: la freccia torna indietro, o va dove si è detto se
// la pagina è aperta da un indirizzo.
import { router, Stack } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import { IntestazionePagina } from '@/components/testata/intestazione';

const pagina = (nome: string) =>
  function Pagina() {
    return <Text>{nome}</Text>;
  };

const app = {
  _layout: () => (
    <Stack>
      <Stack.Screen
        name="termini"
        options={{
          header: () => (
            <IntestazionePagina
              etichetta="Note legali"
              altrimenti="/"
              nomeAltrimenti="Vai alla Home"
            />
          ),
        }}
      />
    </Stack>
  ),
  index: pagina('Home'),
  altra: pagina('Altra'),
  termini: pagina('Testo dei termini'),
};

it('dice da dove si arriva e torna alla schermata di prima', async () => {
  await renderRouter(app, { initialUrl: '/altra' });
  await act(async () => router.push('/termini'));
  expect(screen.getByText('Note legali')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Indietro' }));
  expect(screen).toHavePathname('/altra');
});

it('aperta da un indirizzo, la freccia dice dove porta e ci va', async () => {
  await renderRouter(app, { initialUrl: '/termini' });
  await fireEvent.press(screen.getByRole('button', { name: 'Vai alla Home' }));
  expect(screen).toHavePathname('/');
});
