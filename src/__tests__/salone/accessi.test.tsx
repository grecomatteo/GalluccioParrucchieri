import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { clientFinto, type Richiesta } from '@/aiuti-test/client-supabase-finto';
import ChiPuoEntrare from '@/app/(gestionale)/salone/accessi';
import PersonaStaffPagina from '@/app/(gestionale)/salone/persona';
import { creaClientDati } from '@/lib/dati/client';
import {
  azzeraStatoRete,
  descrizionePersona,
  erroreAccessi,
  leggiAccessi,
  nomeAccesso,
  segnaEsitoLettura,
} from '@/lib/gestionale';
import { chiaviRuolo, useRuolo, type StatoRuolo } from '@/lib/ruolo';
import { supabase } from '@/lib/supabase';

const mockNavigazione = { isFocused: jest.fn(() => true) };
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  Redirect: ({ href }: { href: string }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text>{`deviato a ${href}`}</Text>;
  },
  useNavigation: () => mockNavigazione,
  useLocalSearchParams: jest.fn(() => ({})),
}));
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

type Rpc = (r: Richiesta) => { data: unknown; error: unknown } | Promise<unknown>;

function backend(rpc: { aggiungi?: Rpc; togli?: Rpc } = {}, persone = staff) {
  const finto = clientFinto({
    'rpc:staff': { data: persone, error: null },
    barbieri: { data: barbieri, error: null },
    'rpc:aggiungi_staff': (rpc.aggiungi ?? (() => ({ data: 'u-nuovo', error: null }))) as never,
    'rpc:togli_staff': (rpc.togli ?? (() => ({ data: null, error: null }))) as never,
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
  return finto;
}

async function apri(schermata: ReactNode) {
  const client = creaClientDati();
  const predefinite = client.getDefaultOptions();
  client.setDefaultOptions({ ...predefinite, queries: { ...predefinite.queries, retry: false } });
  await render(<QueryClientProvider client={client}>{schermata}</QueryClientProvider>);
}

function apriPersona(utente?: string) {
  jest.mocked(useLocalSearchParams).mockReturnValue(utente ? { utente } : {});
  return apri(<PersonaStaffPagina />);
}

const rifiuto = (hint: string) => () => ({ data: null, error: { code: 'P0001', hint } });

beforeEach(() => {
  jest.clearAllMocks();
  azzeraStatoRete();
  jest.mocked(useRuolo).mockReturnValue({
    stato: 'staff',
    ruolo: { proprietario: true, barbiereId: 'b-luigi' },
  } as StatoRuolo);
});

describe('dati di Chi può entrare', () => {
  it('nome dal profilo, email se manca; solo le schede attive', async () => {
    const finto = backend({}, [
      { ...staff[1]!, nome: null as never, cognome: ' ' as never },
      staff[0]!,
    ]);
    const dati = await leggiAccessi(finto.client);
    expect(dati.persone.map((p) => p.nome)).toEqual(['dario@example.com', 'Luigi Galluccio']);
    expect(
      finto.chiamate.find((c) => c.tabella === 'barbieri' && c.metodo === 'eq')?.argomenti,
    ).toEqual(['attivo', true]);
  });

  it('il ruolo come si legge, anche per chi è tutte e due le cose', () => {
    expect(nomeAccesso({ proprietario: true, barbiereId: 'b' })).toBe('Proprietario e barbiere');
    expect(nomeAccesso({ proprietario: true, barbiereId: null })).toBe('Proprietario');
    expect(nomeAccesso({ proprietario: false, barbiereId: 'b' })).toBe('Barbiere');
  });

  it.each([
    ['account_non_trovato', 'email', /Nessun account/],
    ['email_non_confermata', 'email', /non ha ancora confermato/],
    ['scheda_collegata', 'scheda', /già collegata/],
    ['barbiere_non_valido', 'scheda', /non c’è più/],
    ['ultimo_proprietario', null, /unico proprietario/],
    ['non_trovato', null, /non ha più un accesso/],
  ])('%s: testo e campo giusti', (hint, campo, testo) => {
    const e = erroreAccessi({ code: 'P0001', hint });
    expect(e.campo).toBe(campo);
    expect(`${e.titolo} ${e.testo}`).toMatch(testo);
  });

  it('senza rete e ruolo tolto: i testi del gestionale', () => {
    expect(erroreAccessi({ message: 'TypeError: Network request failed' }).testo).toMatch(
      /Senza rete gli accessi/,
    );
    expect(erroreAccessi({ code: '42501' }).azione).toBe('ruolo');
  });
});

describe('elenco', () => {
  it('ognuno con ruolo, email e scheda; io segnato', async () => {
    backend();
    await apri(<ChiPuoEntrare />);
    expect(await screen.findByText('Luigi Galluccio (tu)')).toBeOnTheScreen();
    expect(screen.getByText('Proprietario e barbiere\u00a0· luigi@example.com')).toBeOnTheScreen();
    expect(screen.getByText('Barbiere\u00a0· dario@example.com')).toBeOnTheScreen();
    expect(screen.getByText('2 persone')).toBeOnTheScreen();
    await act(async () => segnaEsitoLettura({ message: 'TypeError: Network request failed' }));
    expect(screen.getByText(/Senza rete gli accessi/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Aggiungi una persona' })).toBeDisabled();
  });

  it('la scheda si dice solo se ha un nome diverso', () => {
    const p = {
      utenteId: 'x',
      nome: 'Vincenzo Verdi',
      email: 'v@example.com',
      proprietario: false,
      barbiereId: 'b',
      barbiere: 'Enzo',
    };
    expect(descrizionePersona(p)).toBe('Barbiere (scheda: Enzo)\u00a0· v@example.com');
    // "Luigi G." è la scheda di Luigi Galluccio; "Emanuele I." di "Emanuele" no.
    const conScheda = (nome: string, barbiere: string) =>
      descrizionePersona({ ...p, nome, barbiere }).includes('scheda');
    expect(conScheda('Luigi Galluccio', 'Luigi G.')).toBe(false);
    expect(conScheda('luigi galluccio', 'Luigi G.')).toBe(false);
    expect(conScheda('Vincenzo Vitale', 'Vincenzo V.')).toBe(false);
    expect(conScheda('Emanuele', 'Emanuele I.')).toBe(true);
    expect(conScheda('Vincenzo Iannone', 'Vincenzo V.')).toBe(true);
    expect(conScheda('Anna', '...')).toBe(true);
  });

  it('una riga apre la persona, il pulsante una nuova', async () => {
    backend();
    await apri(<ChiPuoEntrare />);
    await fireEvent.press(await screen.findByTestId('persona-u-dario'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/salone/persona',
      params: { utente: 'u-dario' },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Aggiungi una persona' }));
    expect(router.push).toHaveBeenCalledWith('/salone/persona');
  });

  it('se il database dice che non è più proprietario, si rilegge il ruolo', async () => {
    const { QueryClient } = jest.requireActual('@tanstack/react-query');
    const invalida = jest.spyOn(QueryClient.prototype, 'invalidateQueries');
    const finto = clientFinto({
      'rpc:staff': { data: null, error: { code: '42501', message: 'Solo il proprietario' } },
      barbieri: { data: barbieri, error: null },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    await apri(<ChiPuoEntrare />);
    await waitFor(() =>
      expect(invalida).toHaveBeenCalledWith({ queryKey: chiaviRuolo.ruolo('u-luigi') }),
    );
    invalida.mockRestore();
  });

  it('un barbiere che apre l’indirizzo torna a Salone', async () => {
    jest.mocked(useRuolo).mockReturnValue({
      stato: 'staff',
      ruolo: { proprietario: false, barbiereId: 'b-dario' },
    } as StatoRuolo);
    backend();
    await apri(<ChiPuoEntrare />);
    expect(screen.getByText('deviato a /salone')).toBeOnTheScreen();
  });
});

describe('aggiungere una persona', () => {
  it('barbiere con la sua scheda: email esatta, ruolo e scheda al database', async () => {
    const aggiungi = jest.fn((_r: Richiesta) => ({ data: 'u-nuovo', error: null }));
    backend({ aggiungi });
    await apriPersona();
    await fireEvent.changeText(await screen.findByLabelText('Email'), ' Vincenzo@Example.com ');
    await fireEvent.press(screen.getByTestId('scheda-b-vincenzo'));
    await fireEvent.press(screen.getByRole('button', { name: 'Dai l’accesso' }));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(aggiungi.mock.calls[0]?.[0].valori).toEqual({
      email: 'Vincenzo@Example.com',
      proprietario: false,
      barbiere: 'b-vincenzo',
    });
  });

  it('proprietario senza scheda; con "È anche barbiere" la chiede', async () => {
    const aggiungi = jest.fn((_r: Richiesta) => ({ data: 'u-nuovo', error: null }));
    backend({ aggiungi });
    await apriPersona();
    await fireEvent.changeText(await screen.findByLabelText('Email'), 'socio@example.com');
    await fireEvent.press(screen.getByTestId('ruolo-proprietario'));
    expect(screen.queryByText('Scheda del barbiere')).toBeNull();
    await fireEvent.press(screen.getByTestId('anche-barbiere'));
    expect(screen.getByText('Scheda del barbiere')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Dai l’accesso' }));
    expect(screen.getByText('Scegli la scheda del barbiere.')).toBeOnTheScreen();
    expect(aggiungi).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('anche-barbiere'));
    await fireEvent.press(screen.getByRole('button', { name: 'Dai l’accesso' }));
    // Diventare proprietario si conferma: prima niente parte.
    expect(screen.getByText('Questa persona diventa proprietario?')).toBeOnTheScreen();
    expect(screen.getByText(/dare o togliere l’accesso a chiunque, anche a te/)).toBeOnTheScreen();
    expect(aggiungi).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('conferma-ruolo'));
    await waitFor(() => expect(aggiungi).toHaveBeenCalledTimes(1));
    expect(aggiungi.mock.calls[0]?.[0].valori).toMatchObject({ proprietario: true });
    expect(aggiungi.mock.calls[0]?.[0].valori?.barbiere).toBeUndefined();
  });

  it('senza email non parte', async () => {
    const aggiungi = jest.fn();
    backend({ aggiungi });
    await apriPersona();
    await screen.findByLabelText('Email');
    await fireEvent.press(screen.getByRole('button', { name: 'Dai l’accesso' }));
    expect(screen.getByText('Scrivi l’email della persona.')).toBeOnTheScreen();
    expect(aggiungi).not.toHaveBeenCalled();
  });

  it.each([
    ['account_non_trovato', /Nessun account con questa email/],
    ['email_non_confermata', /non ha ancora confermato/],
  ])('%s: errore sotto l’email, si resta sul modulo', async (hint, testo) => {
    backend({ aggiungi: rifiuto(hint) });
    await apriPersona();
    await fireEvent.changeText(await screen.findByLabelText('Email'), 'chi@example.com');
    await fireEvent.press(screen.getByTestId('scheda-b-vincenzo'));
    await fireEvent.press(screen.getByRole('button', { name: 'Dai l’accesso' }));
    expect(await screen.findByText(testo)).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('una scheda già collegata non si sceglie: dice a chi e apre quella persona', async () => {
    backend();
    await apriPersona();
    const scheda = await screen.findByTestId('scheda-b-dario');
    expect(screen.getByText('Collegata a Dario Esposito')).toBeOnTheScreen();
    await fireEvent.press(scheda);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/salone/persona',
      params: { utente: 'u-dario' },
    });
  });

  it('tutte le schede collegate: dice di crearne una in Barbieri', async () => {
    const vincenzo = {
      ...staff[1]!,
      utente_id: 'u-vincenzo',
      nome: 'Vincenzo',
      email: 'vincenzo@example.com',
      barbiere_id: 'b-vincenzo',
      barbiere: 'Vincenzo',
    };
    backend({}, [...staff, vincenzo]);
    await apriPersona();
    expect(await screen.findByText(/Tutte le schede sono già collegate/)).toBeOnTheScreen();
  });

  it('con una scheda libera l’avviso non c’è', async () => {
    backend();
    await apriPersona();
    await screen.findByTestId('scheda-b-vincenzo');
    expect(screen.queryByText(/Tutte le schede sono già collegate/)).toBeNull();
  });

  it('un doppio tocco manda una richiesta sola', async () => {
    let finisci: () => void = () => undefined;
    const aggiungi = jest.fn(
      () =>
        new Promise((ok) => {
          finisci = () => ok({ data: 'u-nuovo', error: null });
        }),
    );
    backend({ aggiungi });
    await apriPersona();
    await fireEvent.changeText(await screen.findByLabelText('Email'), 'v@example.com');
    await fireEvent.press(screen.getByTestId('scheda-b-vincenzo'));
    const dai = screen.getByRole('button', { name: 'Dai l’accesso' });
    await fireEvent.press(dai);
    await fireEvent(screen.getByLabelText('Email'), 'submitEditing');
    await act(async () => finisci());
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(aggiungi).toHaveBeenCalledTimes(1);
  });

  it('senza rete: si guarda e niente parte', async () => {
    const aggiungi = jest.fn();
    backend({ aggiungi });
    await apriPersona();
    await screen.findByLabelText('Email');
    await act(async () => segnaEsitoLettura({ message: 'TypeError: Network request failed' }));
    expect(screen.getByText(/Senza rete gli accessi/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Dai l’accesso' }));
    expect(aggiungi).not.toHaveBeenCalled();
  });
});

describe('cambiare e togliere un accesso', () => {
  it('l’email è fissa e il ruolo di partenza è quello di adesso', async () => {
    backend();
    await apriPersona('u-dario');
    expect(await screen.findByText('dario@example.com')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Email')).toBeNull();
    expect(screen.getByTestId('ruolo-barbiere')).toBeChecked();
  });

  it('l’unico proprietario che si fa barbiere: il database dice no e l’app spiega', async () => {
    backend({ aggiungi: rifiuto('ultimo_proprietario') });
    await apriPersona('u-luigi');
    await fireEvent.press(await screen.findByTestId('ruolo-barbiere'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(screen.getByText('Smettere di essere proprietario?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('conferma-ruolo'));
    expect(await screen.findByText(/unico proprietario.*a un’altra persona/)).toBeOnTheScreen();
  });

  it('chi smette di essere proprietario conferma; "No" non manda niente', async () => {
    const aggiungi = jest.fn((_r: Richiesta) => ({ data: 'u-luigi', error: null }));
    backend({ aggiungi });
    await apriPersona('u-luigi');
    await fireEvent.press(await screen.findByTestId('ruolo-barbiere'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(screen.getByText(/Solo un altro proprietario può ridarti il ruolo/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'No, torna indietro' }));
    expect(aggiungi).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await fireEvent.press(screen.getByTestId('conferma-ruolo'));
    await waitFor(() => expect(aggiungi).toHaveBeenCalledTimes(1));
    expect(aggiungi.mock.calls[0]?.[0].valori).toMatchObject({ proprietario: false });
  });

  it('dare il ruolo di proprietario a un barbiere chiede conferma; un barbiere che resta tale no', async () => {
    const aggiungi = jest.fn((_r: Richiesta) => ({ data: 'u-dario', error: null }));
    backend({ aggiungi });
    await apriPersona('u-dario');
    await fireEvent.press(await screen.findByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(aggiungi).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Dario Esposito diventa proprietario?')).toBeNull();
    await fireEvent.press(screen.getByTestId('ruolo-proprietario'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(screen.getByText('Dario Esposito diventa proprietario?')).toBeOnTheScreen();
    expect(aggiungi).toHaveBeenCalledTimes(1);
  });

  it('un altro proprietario ha cambiato la persona nel frattempo: niente sovrascritto', async () => {
    const aggiungi = jest.fn((_r: Richiesta) => ({ data: 'u-dario', error: null }));
    let letture = 0;
    const dopo = staff.map((p) => (p.utente_id === 'u-dario' ? { ...p, proprietario: true } : p));
    const finto = clientFinto({
      'rpc:staff': () => ({ data: letture++ === 0 ? staff : dopo, error: null }),
      barbieri: { data: barbieri, error: null },
      'rpc:aggiungi_staff': aggiungi as never,
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    await apriPersona('u-dario');
    expect(await screen.findByTestId('ruolo-barbiere')).toBeChecked();
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText(/Qualcuno ha appena cambiato questo accesso/)).toBeOnTheScreen();
    expect(aggiungi).not.toHaveBeenCalled();
    expect(screen.getByTestId('ruolo-proprietario')).toBeChecked();
    // Con i valori di adesso si salva davvero (già proprietario: nessuna conferma).
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(aggiungi).toHaveBeenCalledTimes(1));
    expect(aggiungi.mock.calls[0]?.[0].valori).toMatchObject({ proprietario: true });
  });

  it('togliere chiede conferma, poi torna all’elenco', async () => {
    const togli = jest.fn((_r: Richiesta) => ({ data: null, error: null }));
    backend({ togli });
    await apriPersona('u-dario');
    await fireEvent.press(await screen.findByRole('button', { name: 'Togli l’accesso' }));
    expect(screen.getByText('Togliere l’accesso a Dario Esposito?')).toBeOnTheScreen();
    expect(togli).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Sì, togli l’accesso' }));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(togli.mock.calls[0]?.[0].valori).toEqual({ utente: 'u-dario' });
  });

  it('togliere se stesso da unico proprietario: rifiutato con la spiegazione', async () => {
    backend({ togli: rifiuto('ultimo_proprietario') });
    await apriPersona('u-luigi');
    await fireEvent.press(await screen.findByRole('button', { name: 'Togli il mio accesso' }));
    expect(screen.getByText(/Esci subito dal gestionale/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Sì, togli l’accesso' }));
    expect(await screen.findByText(/unico proprietario/)).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('una persona tolta nel frattempo: lo dice e riporta all’elenco', async () => {
    backend();
    await apriPersona('u-sparito');
    expect(await screen.findByText(/non ha più un accesso/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Torna a Chi può entrare' }));
    expect(router.replace).toHaveBeenCalledWith('/salone/accessi');
  });
});
