// "Collega a un account": scelta, conferma, sovrapposti, risposta persa, chi non può.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router, Slot } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import * as Scheda from '@/app/(gestionale)/clienti/[id]';
import * as LayoutClienti from '@/app/(gestionale)/clienti/_layout';
import * as Collega from '@/app/(gestionale)/clienti/collega';
import {
  anteprimaCollega,
  azzeraStatoRete,
  sovrappostiDaErrore,
  testoEsitoCollega,
  type CartaCliente,
} from '@/lib/gestionale';

type Json = Record<string, unknown>;
type Risposta = { data: unknown; error: unknown };

const mockRpc = jest.fn<Promise<Risposta>, [string, Json]>();
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  supabase: () => ({
    rpc: (nome: string, p: Json) =>
      Object.assign(mockRpc(nome, p), {
        abortSignal(this: Promise<Risposta>) {
          return this;
        },
      }),
  }),
}));
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: { user: { id: 'u1' } }, caricamento: false, configurato: true }),
}));
jest.mock('@/lib/salone', () => ({
  ...jest.requireActual('@/lib/salone'),
  useSalone: () => ({ data: { fuso: 'Europe/Rome' }, isError: false, refetch: jest.fn() }),
}));
jest.mock('@/lib/carta', () => ({
  ...jest.requireActual('@/lib/carta'),
  useRegoleCarta: () => ({ data: undefined }),
}));
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: () => new Date('2026-12-10T09:00:00Z'),
}));

const piero = '7d1f0a52-3c1e-4c55-9d0b-000000000001';
const franco = '7d1f0a52-3c1e-4c55-9d0b-000000000002';
const visita = '7d1f0a52-3c1e-4c55-9d0b-000000000003';
const ok = (data: unknown): Risposta => ({ data, error: null });
const rifiuto = (hint: string, details?: string): Risposta => ({
  data: null,
  error: { code: 'P0001', hint, details },
});
const rete: Risposta = { data: null, error: new TypeError('Failed to fetch') };
const persona = (id: string, campi: Json = {}): Json => ({
  id,
  tipo: 'app',
  nome: 'Franco',
  cognome: 'Pace',
  telefono: null,
  telefono_finale: '567',
  cliente_dal: null,
  tagli: 1,
  mancati: 0,
  prossimo: null,
  carta: { numero: '9', timbri: 2, timbri_totali: 10, premi_pronti: [] },
  candidati: null,
  ...campi,
});
let schede: Record<string, Json | null>;
let collega: () => Risposta;
let trovati: Json[];
let storia: Json[];
const collegataOra = { tipo: 'scheda_collegata', quando: '2026-12-10T08:59:30+00:00', chi: null };
const chiamate = (nome: string) => mockRpc.mock.calls.filter(([n]) => n === nome).map(([, p]) => p);

beforeEach(() => {
  azzeraStatoRete();
  schede = {
    [piero]: persona(piero, {
      tipo: 'senza_app',
      nome: 'Piero',
      cognome: 'Amato',
      tagli: 3,
      carta: { numero: '8', timbri: 3, timbri_totali: 10, premi_pronti: [] },
      candidati: [{ id: franco, nome: 'Franco', cognome: 'Pace', telefono_finale: '567' }],
    }),
    [franco]: persona(franco),
  };
  trovati = [persona(franco, { timbri: 2, premi_pronti: 0 })];
  storia = [];
  collega = () => {
    schede[piero] = null;
    return ok({ appuntamenti: 3, staccati: 0, timbri: 5, premi: 0, persi: 0 });
  };
  mockRpc.mockReset().mockImplementation(async (nome, p) => {
    if (nome === 'scheda_cliente') {
      const s = schede[p.cliente as string];
      return s ? ok(s) : rifiuto('non_trovato');
    }
    if (nome === 'elenco_clienti')
      return ok({ clienti: trovati, dopo: null, totale: trovati.length });
    if (nome === 'storico_cliente') return ok({ righe: storia, prima_di: null });
    if (nome === 'salone_collega_cliente') return collega();
    return { data: null, error: new Error(`funzione ${nome} non prevista`) };
  });
});

let client: QueryClient;
async function apri(initialUrl = `/clienti/collega?scheda=${piero}`) {
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  await renderRouter(
    {
      _layout: () => (
        <GestureHandlerRootView style={{ flex: 1 }}>
          <Slot />
        </GestureHandlerRootView>
      ),
      '(gestionale)/_layout': () => <Slot />,
      '(gestionale)/agenda/[id]': () => <Text>appuntamento</Text>,
      '(gestionale)/agenda/fine-giornata': () => <Text>fine giornata</Text>,
      '(gestionale)/clienti/_layout': LayoutClienti,
      '(gestionale)/clienti/index': () => <Text>elenco</Text>,
      '(gestionale)/clienti/[id]': Scheda,
      '(gestionale)/clienti/collega': Collega,
      '(gestionale)/clienti/prenota': () => null,
      '(gestionale)/clienti/leggi-qr': () => null,
    },
    { initialUrl, wrapper },
  );
}
afterEach(() => client?.clear());
const scegli = async () => fireEvent.press(await screen.findByTestId(`account-${franco}`));

it('dalla scheda: candidato, conferma, doppio tocco, poi la scheda dell’account e indietro all’elenco', async () => {
  await apri(`/clienti/${piero}`);
  await fireEvent.press(await screen.findByTestId('collega-account'));
  await scegli();
  expect(await screen.findByTestId('collega-da')).toHaveTextContent(/Piero Amato.*Timbri: 3 di 10/);
  expect(screen.getByTestId('collega-a')).toHaveTextContent(/Franco Pace.*Timbri: 2 di 10/);
  expect(screen.getByTestId('anteprima-collega')).toHaveTextContent(
    'Appuntamenti, timbri e sconti passano sull’account di Franco Pace. La carta passa da 2 a 5 su 10.',
  );
  const si = screen.getByTestId('collega');
  await fireEvent.press(si);
  await fireEvent.press(si);
  expect(
    await screen.findByText('Sono passati 3 appuntamenti. La carta è a 5 su 10.'),
  ).toBeOnTheScreen();
  expect(chiamate('salone_collega_cliente')).toEqual([{ scheda: piero, cliente: franco }]);
  await fireEvent.press(screen.getByTestId('apri-account'));
  await waitFor(() => expect(screen).toHavePathname(`/clienti/${franco}`));
  await act(async () => router.back());
  expect(screen).toHavePathname('/clienti');
});

it('senza candidati si cerca, e solo tra chi ha l’app', async () => {
  schede[piero] = { ...schede[piero], candidati: [] };
  await apri();
  const campo = await screen.findByTestId('cerca-account');
  expect(screen.queryByTestId('collega-candidati')).toBeNull();
  expect(chiamate('elenco_clienti')).toHaveLength(0);
  await fireEvent.changeText(campo, 'Franco');
  await scegli();
  expect(await screen.findByTestId('conferma-collega')).toBeOnTheScreen();
  expect(chiamate('elenco_clienti').every((p) => p.filtro === 'con_app')).toBe(true);
});

it('nessuno con l’app: dice che deve registrarsi', async () => {
  trovati = [];
  await apri();
  await fireEvent.changeText(await screen.findByTestId('cerca-account'), 'Zeno');
  expect(await screen.findByTestId('nessun-account')).toHaveTextContent(
    'Nessuno con l’app per «Zeno». Deve prima registrarsi.',
  );
});

it('sovrapposti: non cambia niente e si apre l’appuntamento da spostare', async () => {
  collega = () =>
    rifiuto(
      'appuntamenti_sovrapposti',
      JSON.stringify([
        { scheda: visita, cliente: 'x', inizio: '2026-12-17T16:30:00+00:00' },
        { scheda: visita, cliente: 'y', inizio: '2026-12-17T16:30:00+00:00' },
      ]),
    );
  await apri();
  await scegli();
  await fireEvent.press(await screen.findByTestId('collega'));
  expect(await screen.findByText('Gio 17 dic, 17:30')).toBeOnTheScreen();
  expect(
    screen.getByText(
      'Ha due appuntamenti alla stessa ora. Spostane uno e riprova. Non è cambiato niente.',
    ),
  ).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId(`sovrapposto-${visita}`));
  expect(screen).toHavePathname(`/agenda/${visita}`);
});

it('uno già iniziato senza presenza: si apre la fine giornata di quel giorno, a Roma', async () => {
  collega = () =>
    rifiuto(
      'presenza_da_confermare',
      JSON.stringify([{ scheda: visita, cliente: 'x', inizio: '2026-12-09T23:30:00+00:00' }]),
    );
  await apri();
  await scegli();
  await fireEvent.press(await screen.findByTestId('collega'));
  expect(await screen.findByText(/Segna prima se è venuto, poi riprova/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Segna se è venuto'));
  expect(screen).toHavePathname('/agenda/fine-giornata');
  expect(screen).toHaveSearchParams({ giorno: '2026-12-10' });
});

it('risposta persa: riprova da sola e «non trovato» vuol dire già collegato', async () => {
  let volte = 0;
  collega = () => (++volte === 1 ? rete : rifiuto('non_trovato'));
  storia = [collegataOra];
  await apri();
  await scegli();
  await fireEvent.press(await screen.findByTestId('collega'));
  expect(await screen.findByTestId('collegato', {}, { timeout: 4000 })).toHaveTextContent(
    /Collegato.*Franco Pace.*La sua storia è sulla sua carta/,
  );
  expect(volte).toBe(2);
});

it('la rete non torna: non dà per fatto niente; se la scheda è sparita porta all’account', async () => {
  collega = () => rete;
  await apri();
  await scegli();
  await fireEvent.press(await screen.findByTestId('collega'));
  expect(
    await screen.findByText(/Non sappiamo se è arrivato/, {}, { timeout: 5000 }),
  ).toBeOnTheScreen();
  schede[piero] = null;
  await act(async () => {
    await client.invalidateQueries();
  });
  await fireEvent.press(await screen.findByTestId('apri-account'));
  await waitFor(() => expect(screen).toHavePathname(`/clienti/${franco}`));
}, 10000);

it('dopo «Collegato.» il gesto indietro va all’elenco, non alla scheda sparita', async () => {
  await apri(`/clienti/${piero}`);
  await fireEvent.press(await screen.findByTestId('collega-account'));
  await scegli();
  await fireEvent.press(await screen.findByTestId('collega'));
  await screen.findByTestId('collegato');
  await act(async () => router.back());
  expect(screen).toHavePathname('/clienti');
});

it('mentre collega non si esce, e l’esito si legge', async () => {
  let rispondi!: (r: Risposta) => void;
  await apri(`/clienti/${piero}`);
  await fireEvent.press(await screen.findByTestId('collega-account'));
  await scegli();
  const si = await screen.findByTestId('collega');
  const altre = mockRpc.getMockImplementation()!;
  mockRpc.mockImplementation((nome, p) =>
    nome === 'salone_collega_cliente' ? new Promise((fatto) => (rispondi = fatto)) : altre(nome, p),
  );
  await fireEvent.press(si);
  await waitFor(() => expect(screen.getByTestId('collega')).toBeBusy());
  await act(async () => router.back());
  expect(screen).toHavePathname('/clienti/collega');
  await act(async () => router.replace(`/clienti/${franco}`));
  expect(screen).toHavePathname('/clienti/collega');
  await act(async () => rispondi(collega()));
  expect(await screen.findByTestId('collegato')).toBeOnTheScreen();
});

it('scheda sparita per mano di un altro dopo una risposta persa: non dice «Collegato»', async () => {
  let volte = 0;
  collega = () => {
    if (++volte === 1) return rete;
    schede[piero] = null;
    return rifiuto('non_trovato');
  };
  storia = [{ ...collegataOra, quando: '2026-12-01T08:00:00+00:00' }];
  await apri();
  await scegli();
  await fireEvent.press(await screen.findByTestId('collega'));
  expect(await screen.findByTestId('scheda-tolta', {}, { timeout: 4000 })).toHaveTextContent(
    /Da qui non è cambiato niente/,
  );
  expect(screen.queryByTestId('collegato')).toBeNull();
});

it('senza risposta per Franco, poi si guarda Zeno: la scheda sparita porta a Franco', async () => {
  const zeno = '7d1f0a52-3c1e-4c55-9d0b-000000000009';
  schede[zeno] = persona(zeno, { nome: 'Zeno' });
  schede[piero] = {
    ...schede[piero],
    candidati: [franco, zeno].map((id) => ({ id, nome: 'X', cognome: null })),
  };
  collega = () => rete;
  await apri();
  await scegli();
  await fireEvent.press(await screen.findByTestId('collega'));
  await screen.findByText(/Non sappiamo se è arrivato/, {}, { timeout: 5000 });
  await fireEvent.press(screen.getByTestId('scegli-altro'));
  await fireEvent.press(await screen.findByTestId(`account-${zeno}`));
  await screen.findByTestId('conferma-collega');
  schede[piero] = null;
  await act(async () => {
    await client.invalidateQueries();
  });
  await fireEvent.press(await screen.findByTestId('apri-account'));
  await waitFor(() => expect(screen).toHavePathname(`/clienti/${franco}`));
}, 10000);

it('l’anteprima aspetta i timbri di adesso, non mostra quelli in memoria', async () => {
  await apri(`/clienti/${franco}`);
  await screen.findByTestId('scheda-carta');
  schede[franco] = persona(franco, {
    carta: { numero: '9', timbri: 9, timbri_totali: 10, premi_pronti: [] },
  });
  let lascia!: () => void;
  const attesa = new Promise<void>((fatto) => (lascia = fatto));
  const rispondi = mockRpc.getMockImplementation()!;
  mockRpc.mockImplementation(async (nome, p) => {
    if (nome === 'scheda_cliente' && p.cliente === franco) await attesa;
    return rispondi(nome, p);
  });
  await act(async () => router.push(`/clienti/collega?scheda=${piero}`));
  await scegli();
  expect(screen.queryByTestId('collega')).toBeNull();
  await act(async () => lascia());
  expect(await screen.findByTestId('anteprima-collega')).toHaveTextContent(
    /si riempie e lo sconto è pronto\. 2 timbri in più si perdono/,
  );
});

it('l’account si elimina tra la scelta e la conferma', async () => {
  collega = () => {
    schede[franco] = null;
    return rifiuto('non_trovato');
  };
  await apri();
  await scegli();
  await fireEvent.press(await screen.findByTestId('collega'));
  expect(await screen.findByTestId('account-sparito')).toBeOnTheScreen();
  expect(screen.queryByTestId('collegato')).toBeNull();
  await fireEvent.press(screen.getByText('Scegli un altro'));
  expect(await screen.findByTestId('cerca-account')).toBeOnTheScreen();
});

it.each([
  ['barbiere', { candidati: null }, /solo il proprietario/],
  ['ha già l’app', { tipo: 'app', candidati: null }, /niente da collegare/],
])('%s: non si collega, nemmeno dall’indirizzo', async (_chi, campi, testo) => {
  schede[piero] = { ...schede[piero], ...campi };
  await apri();
  expect(await screen.findByTestId('non-si-collega')).toHaveTextContent(testo);
  expect(screen.queryByTestId('cerca-account')).toBeNull();
});

it('un id falso non chiede niente al server', async () => {
  await apri('/clienti/collega?scheda=boh');
  expect(await screen.findByTestId('cliente-non-trovato')).toBeOnTheScreen();
  expect(mockRpc).not.toHaveBeenCalled();
});

describe('testi', () => {
  const premio = { id: 'p', sconto: 20, testo: 'x' };
  const c = (timbri: number, pronti = 0): CartaCliente => ({
    numero: 1,
    timbri,
    totale: 10,
    pronti: Array(pronti).fill(premio),
  });
  it.each([
    [c(0), c(4), 'La carta resta a 4 su 10.'],
    [c(3), c(6), 'La carta passa da 6 a 9 su 10.'],
    [c(3), c(7), 'La carta si riempie e lo sconto è pronto.'],
    [c(4), c(7), 'La carta si riempie e lo sconto è pronto. 1 timbro in più si perde.'],
    [c(2), c(0, 1), 'La sua carta è già piena. 2 timbri si perdono.'],
    [c(0, 1), c(1), 'Passa anche 1 sconto pronto: la carta diventa piena. 1 timbro si perde.'],
    [c(0, 1), c(0, 1), 'Le due carte sono piene: avrà 2 sconti da usare, uno alla volta.'],
  ])('anteprima %#', (scheda, account, atteso) => {
    expect(anteprimaCollega(scheda, account)).toBe(atteso);
  });

  it('esito con appuntamenti staccati, due premi e timbri persi', () => {
    expect(
      testoEsitoCollega({ appuntamenti: 1, staccati: 1, timbri: 0, premi: 2, persi: 3 }, 10),
    ).toBe(
      'È passato 1 appuntamento. 1 del passato era alla stessa ora di un altro e resta senza cliente. La carta è piena, con 2 sconti da usare. 3 timbri in più sono andati persi.',
    );
  });

  it('nessun passato e uno staccato: l’esito non si contraddice', () => {
    expect(
      testoEsitoCollega({ appuntamenti: 0, staccati: 1, timbri: 2, premi: 0, persi: 0 }, 10),
    ).toBe(
      'Nessun appuntamento è passato. 1 del passato era alla stessa ora di un altro e resta senza cliente. La carta è a 2 su 10.',
    );
  });

  it('dettaglio dei sovrapposti rovinato: nessuna riga, nessun errore', () => {
    const e = (details: unknown) => ({ code: 'P0001', hint: 'appuntamenti_sovrapposti', details });
    for (const d of [undefined, 'boh', '{}', '[null,{"scheda":1},{"scheda":"a","inizio":"boh"}]']) {
      expect(sovrappostiDaErrore(e(d))).toEqual([]);
    }
  });
});
