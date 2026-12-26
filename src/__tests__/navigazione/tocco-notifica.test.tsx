// Il tocco su una notifica con il router vero, i layout veri e il gestore vero: conta dove si
// arriva, non quali chiamate partono. Ad app chiusa si parte dalla Home del cliente con il ruolo
// non ancora letto, e la deviazione dello staff verso l'agenda non deve cancellare il tocco.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useState } from 'react';
import { Text } from 'react-native';

import * as LayoutCliente from '@/app/(cliente)/_layout';
import * as LayoutGestionale from '@/app/(gestionale)/_layout';
import * as LayoutAgenda from '@/app/(gestionale)/agenda/_layout';
import * as LayoutSalone from '@/app/(gestionale)/salone/_layout';
import * as LayoutAppuntamenti from '@/app/appuntamenti/_layout';
import * as LayoutMieiAvvisi from '@/app/i-tuoi-avvisi/_layout';
import { GestoreNotifiche } from '@/lib/notifiche/gestore';
import type { StatoRuolo } from '@/lib/ruolo';

let mockStato: StatoRuolo = { stato: 'attesa' };
let mockRisposta: unknown = null;
const mockAscoltatori = new Set<() => void>();
const mockLegge = (leggi: () => unknown) =>
  jest.requireActual('react').useSyncExternalStore((ascolta: () => void) => {
    mockAscoltatori.add(ascolta);
    return () => mockAscoltatori.delete(ascolta);
  }, leggi);
jest.mock('@/lib/ruolo', () => ({
  ...jest.requireActual('@/lib/ruolo'),
  useRuolo: () => mockLegge(() => mockStato),
}));
jest.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'tocco',
  setNotificationHandler: jest.fn(),
  useLastNotificationResponse: () => mockLegge(() => mockRisposta),
  clearLastNotificationResponse: jest.fn(),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
}));
jest.mock('@/lib/notifiche/telefono', () => ({
  registraTelefono: jest.fn(() => Promise.resolve('registrato')),
  statoPermesso: jest.fn(() => Promise.resolve('concesso')),
  preparaCanaleSalone: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn(() => ({})) }));
jest.mock('@/lib/gestionale/tempo-reale', () => ({
  ...jest.requireActual('@/lib/gestionale/tempo-reale'),
  useAgendaInTempoReale: () => undefined,
}));
jest.mock('@/components/fine-giornata', () => ({ CardFineGiornata: () => null }));
jest.mock('@/lib/accesso/provider', () => ({ usePrecaricaProvider: () => undefined }));
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: { user: { id: 'u' } }, caricamento: false, configurato: true }),
}));
jest.mock('@/lib/salone', () => ({
  ...jest.requireActual('@/lib/salone'),
  useSalone: () => ({ data: { fuso: 'Europe/Rome' }, isError: false }),
}));

const ID = 'c0000000-0000-4000-8000-000000000001';
const giornata = { tipo: 'fine_giornata', giornata: '2027-01-12' };
const fineGiornata = '/agenda/fine-giornata?giorno=2027-01-12';
const staff: StatoRuolo = { stato: 'staff', ruolo: { proprietario: true, barbiereId: 'b' } };
const cliente: StatoRuolo = { stato: 'cliente', ruolo: { proprietario: false, barbiereId: null } };

const cambia = (fai: () => void) =>
  act(async () => {
    fai();
    mockAscoltatori.forEach((ascolta) => ascolta());
  });
let quando = 0;
const tocca = (data: unknown) =>
  cambia(() => {
    mockRisposta = {
      actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
      notification: { date: ++quando, request: { identifier: 'n', content: { data } } },
    };
  });
const vai = (percorso: string) => act(async () => router.push(percorso as never));

const schermata = (nome: string) =>
  function Schermata() {
    return <Text>{nome}</Text>;
  };
/** Come la vera: le scelte non confermate vivono nella schermata. */
function FineGiornata() {
  const [assenti, setAssenti] = useState(0);
  return <Text onPress={() => setAssenti(assenti + 1)}>{`assenti ${assenti}`}</Text>;
}

const cache = new QueryClient();
const app = {
  _layout: () => (
    <QueryClientProvider client={cache}>
      <GestoreNotifiche />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(cliente)" />
        <Stack.Screen name="(gestionale)" />
        <Stack.Screen name="appuntamenti" dangerouslySingular />
        <Stack.Screen name="i-tuoi-avvisi" dangerouslySingular />
      </Stack>
    </QueryClientProvider>
  ),
  '(cliente)/_layout': LayoutCliente,
  '(cliente)/index': schermata('Home'),
  '(cliente)/prenota': schermata('Prenota'),
  '(cliente)/carta': schermata('Carta'),
  '(cliente)/profilo': schermata('Profilo'),
  'appuntamenti/_layout': LayoutAppuntamenti,
  'appuntamenti/index': schermata('Appuntamenti'),
  'appuntamenti/[id]': schermata('Appuntamento'),
  'i-tuoi-avvisi/_layout': LayoutMieiAvvisi,
  'i-tuoi-avvisi/index': schermata('I tuoi avvisi'),
  'i-tuoi-avvisi/scelte': schermata('Cosa ricevi'),
  'i-tuoi-avvisi/[id]': schermata('Avviso ricevuto'),
  '(gestionale)/_layout': LayoutGestionale,
  '(gestionale)/agenda/_layout': LayoutAgenda,
  '(gestionale)/agenda/index': schermata('Agenda'),
  '(gestionale)/agenda/nuovo': schermata('Nuovo'),
  '(gestionale)/agenda/[id]': schermata('Dettaglio'),
  '(gestionale)/agenda/fine-giornata': FineGiornata,
  '(gestionale)/clienti': schermata('Clienti'),
  '(gestionale)/avvisi': schermata('Avvisi'),
  '(gestionale)/salone/_layout': LayoutSalone,
  '(gestionale)/salone/index': schermata('Salone'),
  '(gestionale)/salone/account': schermata('Account'),
};

async function apri(stato: StatoRuolo, initialUrl: string) {
  mockStato = stato;
  await renderRouter(app, { initialUrl });
}

beforeEach(() => {
  mockRisposta = null;
  mockAscoltatori.clear();
});
afterEach(() => cache.clear());

describe('ad app chiusa', () => {
  it.each([
    [giornata, fineGiornata],
    [{ tipo: 'staff_nuova', appuntamento_id: ID }, `/agenda?apri=${ID}`],
  ])('lo staff arriva dove dice l avviso, non solo all agenda (%#)', async (data, arrivo) => {
    await apri({ stato: 'attesa' }, '/');
    await tocca(data);
    expect(screen).toHavePathname('/');
    await cambia(() => (mockStato = staff));
    expect(screen).toHavePathnameWithParams(arrivo);
  });

  it('indietro dalla fine giornata porta all agenda', async () => {
    await apri({ stato: 'attesa' }, '/');
    await tocca(giornata);
    await cambia(() => (mockStato = staff));
    await act(async () => router.back());
    expect(screen).toHavePathname('/agenda');
  });

  it('un cliente resta alla Home; la sua carta piena apre la carta', async () => {
    await apri({ stato: 'attesa' }, '/');
    await tocca(giornata);
    await cambia(() => (mockStato = cliente));
    expect(screen).toHavePathname('/');
    await tocca({ tipo: 'premio_pronto' });
    expect(screen).toHavePathname('/carta');
  });
});

describe('un avviso del salone', () => {
  const avviso = { tipo: 'avviso', avviso_id: ID };

  it('ad app chiusa apre il dettaglio, con l elenco sotto', async () => {
    await apri({ stato: 'attesa' }, '/');
    await tocca(avviso);
    await cambia(() => (mockStato = cliente));
    expect(screen).toHavePathname(`/i-tuoi-avvisi/${ID}`);
    await act(async () => router.back());
    expect(screen).toHavePathname('/i-tuoi-avvisi');
  });

  it('dalle scelte si torna all elenco, da Prenota alle stesse schede', async () => {
    await apri(cliente, '/');
    await vai('/i-tuoi-avvisi');
    await vai('/i-tuoi-avvisi/scelte');
    await act(async () => router.back());
    expect(screen).toHavePathname('/i-tuoi-avvisi');
    await vai(`/i-tuoi-avvisi/${ID}`);
    await act(async () => router.dismissTo('/prenota'));
    expect(screen).toHavePathname('/prenota');
    expect(screen.queryByText('Avviso ricevuto')).toBeNull();
  });

  it('lo staff che apre l indirizzo degli avvisi del cliente va all agenda', async () => {
    await apri(staff, '/i-tuoi-avvisi');
    expect(screen).toHavePathname('/agenda');
  });

  it('dove ora c è lo staff non apre niente', async () => {
    await apri(staff, '/agenda');
    await tocca(avviso);
    expect(screen).toHavePathname('/agenda');
  });

  it('la carta piena, da un avviso aperto, torna alle schede', async () => {
    await apri(cliente, '/');
    await vai(`/i-tuoi-avvisi/${ID}`);
    await tocca({ tipo: 'premio_pronto' });
    expect(screen).toHavePathname('/carta');
    expect(screen.queryByText('Avviso ricevuto')).toBeNull();
  });
});

describe('ad app aperta', () => {
  it.each([[['/agenda']], [['/agenda', `/agenda/${ID}`]], [['/salone', '/salone/account']]])(
    'da %j apre la fine giornata sopra l agenda',
    async ([inizio, ...passi]) => {
      await apri(staff, inizio as string);
      for (const passo of passi) await vai(passo);
      await tocca(giornata);
      expect(screen).toHavePathnameWithParams(fineGiornata);
      await act(async () => router.back());
      expect(screen).toHavePathname('/agenda');
    },
  );

  it.each([[[]], [['/clienti']], [['/salone']]])(
    'la fine giornata già aperta tiene le scelte non confermate (poi %j)',
    async (passi: string[]) => {
      await apri(staff, '/agenda');
      await vai('/agenda/fine-giornata?giorno=2027-01-12');
      await fireEvent.press(screen.getByText('assenti 0'));
      for (const passo of passi) await act(async () => router.navigate(passo as never));
      await tocca(giornata);
      expect(screen).toHavePathnameWithParams(fineGiornata);
      expect(screen.getByText('assenti 1')).toBeOnTheScreen();
    },
  );

  it('la carta piena, da un appuntamento, torna alle schede senza impilarne altre', async () => {
    await apri(cliente, '/');
    await vai(`/appuntamenti/${ID}`);
    await tocca({ tipo: 'premio_pronto' });
    expect(screen).toHavePathname('/carta');
    expect(screen.queryByText('Appuntamento')).toBeNull();
  });
});
