// Prova il ritorno con il router vero: dal menu al benvenuto, accesso, e ritorno alla scheda.
import { Tabs } from 'expo-router/js-tabs';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Pressable, Text } from 'react-native';

import { segnaUscitaVoluta } from '@/lib/accesso/uscita';
import { MenuCliente } from '@/lib/navigazione/menu-cliente';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import {
  consumaRitorno,
  dimenticaRitorno,
  ricordaRitorno,
  ritornoAppuntamento,
  vaiDopoAccesso,
} from '@/lib/ritorno';
import { useSessione } from '@/lib/sessione';

jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));
// La spiegazione delle notifiche è già vista: qui si prova solo il ritorno alla scheda.
jest.mock('@/lib/notifiche/memoria', () => ({
  memoriaNotifiche: { spiegazioneVista: () => true },
}));

beforeEach(() => dimenticaRitorno());

function collegato(si: boolean) {
  jest.mocked(useSessione).mockReturnValue({
    sessione: si ? ({ user: { id: 'anna' } } as never) : null,
    caricamento: false,
    configurato: true,
  });
}

const schermata = (nome: string) =>
  function Schermata() {
    return <Text>{nome}</Text>;
  };

function Accedi() {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        collegato(true);
        vaiDopoAccesso();
      }}
    >
      <Text>Accedi</Text>
    </Pressable>
  );
}

const app = {
  _layout: () => <Stack screenOptions={{ headerShown: false }} />,
  '(cliente)/_layout': () => (
    <Tabs tabBar={(props) => <MenuCliente {...props} />}>
      {['index', 'prenota', 'carta', 'profilo'].map((nome) => (
        <Tabs.Screen key={nome} name={nome} />
      ))}
    </Tabs>
  ),
  '(cliente)/index': schermata('schermata Home'),
  '(cliente)/prenota': schermata('schermata Prenota'),
  '(cliente)/carta': function Carta() {
    return (
      <RichiedeAccesso scheda="carta" attesa={<Text>attesa</Text>}>
        <Text>schermata Carta</Text>
      </RichiedeAccesso>
    );
  },
  '(cliente)/profilo': schermata('schermata Profilo'),
  'appuntamenti/[id]': function Appuntamento() {
    const id = parametroUuid(useLocalSearchParams<{ id: string }>().id);
    return (
      <RichiedeAccesso scheda={ritornoAppuntamento(id)} attesa={<Text>attesa</Text>}>
        <Text>{`appuntamento ${id}`}</Text>
      </RichiedeAccesso>
    );
  },
  'accesso/index': schermata('schermata Benvenuto'),
  'accesso/email': Accedi,
};

it('dal menu al benvenuto, poi accesso e ritorno alla scheda toccata', async () => {
  collegato(false);
  const vista = await renderRouter(app, { initialUrl: '/' });

  await fireEvent.press(await screen.findByRole('tab', { name: 'Carta' }));
  expect(screen).toHavePathname('/accesso');

  await act(() => router.push('/accesso/email'));
  await fireEvent.press(await screen.findByRole('button', { name: 'Accedi' }));

  expect(screen).toHavePathname('/carta');
  expect(await screen.findByText('schermata Carta')).toBeOnTheScreen();
  // Le schermate dell'accesso non restano sotto: "indietro" non riporta al modulo di accesso.
  const pila = vista.getRouterState()?.routes[0]?.state;
  expect(pila?.routes.map((rotta) => rotta.name)).toEqual(['(cliente)']);
});

it("arrivati direttamente all'accesso (ritorno da Google o Apple sul sito) si torna alla scheda", async () => {
  collegato(false);
  ricordaRitorno('profilo');
  const vista = await renderRouter(app, { initialUrl: '/accesso/email' });

  await fireEvent.press(await screen.findByRole('button', { name: 'Accedi' }));

  expect(screen).toHavePathname('/profilo');
  const pila = vista.getRouterState()?.routes[0]?.state;
  expect(pila?.routes.map((rotta) => rotta.name)).toEqual(['(cliente)']);
});

it('dal pulsante di un’email, senza essere entrati: accesso e poi proprio quell’appuntamento', async () => {
  collegato(false);
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const vista = await renderRouter(app, { initialUrl: `/appuntamenti/${id}` });
  expect(screen).toHavePathname('/accesso');

  await act(() => router.push('/accesso/email'));
  await fireEvent.press(await screen.findByRole('button', { name: 'Accedi' }));

  expect(screen).toHavePathname(`/appuntamenti/${id}`);
  expect(await screen.findByText(`appuntamento ${id}`)).toBeOnTheScreen();
  const pila = vista.getRouterState()?.routes[0]?.state;
  expect(pila?.routes.map((rotta) => rotta.name)).toEqual(['appuntamenti/[id]']);
});

it('senza scheda da ricordare, dopo l’accesso si arriva alla Home', async () => {
  collegato(false);
  await renderRouter(app, { initialUrl: '/accesso/email' });

  await fireEvent.press(await screen.findByRole('button', { name: 'Accedi' }));

  expect(screen).toHavePathname('/');
});

it('da un indirizzo diretto senza accesso: benvenuto, email, poi la scheda, senza accesso sotto', async () => {
  collegato(false);
  const vista = await renderRouter(app, { initialUrl: '/carta' });
  expect(await screen.findByText('schermata Benvenuto')).toBeOnTheScreen();
  expect(screen).toHavePathname('/accesso');

  await act(() => router.push('/accesso/email'));
  await fireEvent.press(await screen.findByRole('button', { name: 'Accedi' }));

  expect(screen).toHavePathname('/carta');
  expect(await screen.findByText('schermata Carta')).toBeOnTheScreen();
  const pila = vista.getRouterState()?.routes[0]?.state;
  expect(pila?.routes.map((rotta) => rotta.name)).toEqual(['(cliente)']);
});

describe('la sessione finisce con la scheda aperta', () => {
  async function apriCartaEPerdiLaSessione(prima?: () => void) {
    collegato(true);
    await renderRouter(app, { initialUrl: '/carta' });
    expect(await screen.findByText('schermata Carta')).toBeOnTheScreen();
    prima?.();
    collegato(false);
    // Un cambio qualsiasi ridisegna la guardia, come fa il contesto della sessione.
    await act(() => router.setParams({ giro: '1' }));
  }

  it('scaduta: accesso con il motivo, poi si torna alla scheda (prova 0.3.0, P4)', async () => {
    await apriCartaEPerdiLaSessione();
    expect(screen).toHavePathnameWithParams('/accesso?motivo=sessione');

    await act(() => router.push('/accesso/email'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Accedi' }));
    expect(screen).toHavePathname('/carta');
  });

  it('chiusa dal cliente: alla Home, senza passare dall’accesso', async () => {
    await apriCartaEPerdiLaSessione(segnaUscitaVoluta);
    expect(screen).toHavePathname('/');
    expect(consumaRitorno()).toBeNull();
  });
});
