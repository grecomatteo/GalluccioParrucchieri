// La pagina di una persona con il router vero e il layout vero di Salone: da una pagina all'altra
// (la scheda "Collegata a Dario") si apre una pagina nuova, con i valori di Dario e non con quelli
// scelti prima per un'altra persona.
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useState } from 'react';
import { Slot } from 'expo-router';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import * as LayoutSalone from '@/app/(gestionale)/salone/_layout';
import * as Persona from '@/app/(gestionale)/salone/persona';
import { creaClientDati } from '@/lib/dati/client';
import { azzeraStatoRete } from '@/lib/gestionale';
import { useRuolo, type StatoRuolo } from '@/lib/ruolo';
import { supabase } from '@/lib/supabase';

jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({
    sessione: { user: { id: 'u-luigi', email: 'luigi@example.com' } },
    caricamento: false,
    configurato: true,
  }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/ruolo', () => ({ ...jest.requireActual('@/lib/ruolo'), useRuolo: jest.fn() }));

const staff = [
  {
    utente_id: 'u-luigi',
    nome: 'Luigi',
    cognome: 'Galluccio',
    email: 'luigi@example.com',
    proprietario: true,
    barbiere_id: 'b-luigi',
    barbiere: 'Luigi',
  },
  {
    utente_id: 'u-dario',
    nome: 'Dario',
    cognome: 'Esposito',
    email: 'dario@example.com',
    proprietario: false,
    barbiere_id: 'b-dario',
    barbiere: 'Dario',
  },
];
const barbieri = [
  { id: 'b-luigi', nome: 'Luigi', attivo: true },
  { id: 'b-dario', nome: 'Dario', attivo: true },
  { id: 'b-vincenzo', nome: 'Vincenzo', attivo: true },
];

function Radice() {
  const [client] = useState(creaClientDati);
  return (
    <QueryClientProvider client={client}>
      <Slot />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  azzeraStatoRete();
  jest.mocked(useRuolo).mockReturnValue({
    stato: 'staff',
    ruolo: { proprietario: true, barbiereId: 'b-luigi' },
  } as StatoRuolo);
  const finto = clientFinto({
    'rpc:staff': { data: staff, error: null },
    barbieri: { data: barbieri, error: null },
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
});

it('da una persona nuova a Dario: la pagina di Dario ha il ruolo di Dario', async () => {
  await renderRouter(
    {
      _layout: Radice,
      'salone/_layout': LayoutSalone,
      'salone/index': () => null,
      'salone/persona': Persona,
    },
    { initialUrl: '/salone/persona' },
  );
  // Nella persona nuova si sceglie Proprietario con "È anche barbiere", così compaiono le schede.
  await fireEvent.press(await screen.findByTestId('ruolo-proprietario'));
  expect(screen.getByTestId('ruolo-proprietario')).toBeChecked();
  await fireEvent.press(screen.getByTestId('anche-barbiere'));
  await fireEvent.press(await screen.findByTestId('scheda-b-dario'));

  expect(screen).toHavePathname('/salone/persona');
  expect(screen).toHaveSearchParams({ utente: 'u-dario' });
  expect(await screen.findByText('dario@example.com')).toBeOnTheScreen();
  expect(screen.getByTestId('ruolo-barbiere')).toBeChecked();
  expect(screen.getByTestId('ruolo-proprietario')).not.toBeChecked();
  expect(screen.queryByLabelText('Email')).toBeNull();
});
