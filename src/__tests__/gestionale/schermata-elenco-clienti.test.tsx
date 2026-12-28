// L'elenco dei clienti (schermata 30) con router e cache veri: pagine, filtri, ricerca, errori, e le
// due colonne da 900 punti.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router, Slot } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import * as Scheda from '@/app/(gestionale)/clienti/[id]';
import * as LayoutClienti from '@/app/(gestionale)/clienti/_layout';
import * as Elenco from '@/app/(gestionale)/clienti/index';
import { colonneClienti } from '@/components/clienti/colonne';
import {
  azzeraStatoRete,
  daJsonElenco,
  rigaElenco,
  segnoElenco,
  testoElencoVuoto,
  testoTotale,
  unisciClienti,
} from '@/lib/gestionale';
import { tema, type Fascia } from '@/theme';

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
let nomeScheda = 'Anna';
let mockFascia: Fascia = 'compatta';
let mockFinestra = 390;
jest.mock('@/theme', () => ({
  ...jest.requireActual('@/theme'),
  useLarghezza: () => mockFascia,
  useFinestra: () => ({ larghezza: mockFinestra, scalaTesto: 1 }),
}));

const uuid = (n: number) => `7d1f0a52-3c1e-4c55-9d0b-${String(n).padStart(12, '0')}`;
const cliente = (n: number, nome: string, campi: Json = {}): Json => ({
  id: uuid(n),
  tipo: 'app',
  nome,
  cognome: 'Rossi',
  telefono_finale: '567',
  tagli: 14,
  mancati: 0,
  timbri: 8,
  premi_pronti: 0,
  prossimo: null,
  ...campi,
});
const ok = (data: unknown): Risposta => ({ data, error: null });
const guasto: Risposta = { data: null, error: { code: 'P0001', hint: 'parametri_non_validi' } };
const cursore = { nome: 'chiave', id: uuid(1) };

let elenco: (p: Json) => Risposta | Promise<Risposta>;
beforeEach(() => {
  azzeraStatoRete();
  mockFascia = 'compatta';
  mockFinestra = 390;
  nomeScheda = 'Anna';
  elenco = () => ok({ clienti: [cliente(1, 'Anna'), cliente(2, 'Bruno')], dopo: null, totale: 2 });
  mockRpc.mockReset().mockImplementation(async (nome, p) => {
    if (nome === 'elenco_clienti') return elenco(p);
    if (nome === 'scheda_cliente') {
      return ok({
        ...cliente(1, p.cliente === uuid(1) ? nomeScheda : 'Bruno'),
        id: p.cliente,
        carta: { numero: '1', timbri: 1, timbri_totali: 10, premi_pronti: [] },
      });
    }
    if (nome === 'storico_cliente') return ok({ righe: [], prima_di: null });
    return { data: null, error: new Error(`funzione ${nome} non prevista`) };
  });
});
const richieste = () =>
  mockRpc.mock.calls.filter(([n]) => n === 'elenco_clienti').map(([, p]) => p);

let client: QueryClient;
async function apri(initialUrl = '/clienti') {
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
      'clienti/_layout': LayoutClienti,
      'clienti/index': Elenco,
      'clienti/[id]': Scheda,
    },
    { initialUrl, wrapper },
  );
}
afterEach(() => client?.clear());
const inFondo = () => act(async () => screen.getByTestId('elenco-clienti').props.onEndReached?.());

it('totale, righe con premio e mancati, e il tocco apre la scheda', async () => {
  elenco = () =>
    ok({
      clienti: [
        cliente(1, 'Anna', { premi_pronti: 1, timbri: 0, mancati: 2 }),
        cliente(2, 'Bruno', { mancati: 2 }),
        cliente(3, 'Piero', { tipo: 'senza_app', cognome: null, telefono_finale: null, tagli: 1 }),
      ],
      dopo: null,
      totale: 412,
    });
  await apri();
  expect(await screen.findByText('412 clienti')).toBeOnTheScreen();
  expect(screen.getByLabelText('Anna Rossi, Sconto pronto, 14 tagli')).toBeOnTheScreen();
  expect(screen.getByLabelText('Bruno Rossi, 2 mancati, 14 tagli, 8 timbri')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Piero, Senza app, 1 taglio, 8 timbri'));
  expect(screen).toHavePathname(`/clienti/${uuid(3)}`);
});

describe('pagine', () => {
  it('la pagina dopo riparte dal segno del server; un errore si riprova senza perdere le righe', async () => {
    let rotta = true;
    elenco = (p) => {
      if (!p.dopo) return ok({ clienti: [cliente(1, 'Anna')], dopo: cursore, totale: 2 });
      return rotta
        ? guasto
        : ok({ clienti: [cliente(1, 'Anna'), cliente(2, 'Bruno')], dopo: null });
    };
    await apri();
    await screen.findByText('Anna Rossi');
    await inFondo();
    const errore = await screen.findByTestId('clienti-altri-errore');
    expect(screen.getByText('Anna Rossi')).toBeOnTheScreen();
    rotta = false;
    await fireEvent.press(within(errore).getByText('Riprova'));
    expect(await screen.findByText('Bruno Rossi')).toBeOnTheScreen();
    expect(screen.getAllByText('Anna Rossi')).toHaveLength(1);
    expect(screen.getByText('2 clienti')).toBeOnTheScreen();
    expect(richieste().at(-1)).toMatchObject({ dopo: cursore, filtro: 'tutti' });
    const quante = richieste().length;
    await inFondo();
    expect(richieste()).toHaveLength(quante);
  });

  it('una pagina in arrivo mentre si cambia filtro non finisce sotto il filtro nuovo', async () => {
    let arriva = (_: Risposta) => {};
    elenco = (p) => {
      if (p.filtro === 'premio_pronto') {
        return ok({ clienti: [cliente(9, 'Zeno', { premi_pronti: 1 })], dopo: null, totale: 1 });
      }
      if (p.dopo) return new Promise((fatto) => (arriva = fatto));
      return ok({ clienti: [cliente(1, 'Anna')], dopo: cursore, totale: 2 });
    };
    await apri();
    await screen.findByText('Anna Rossi');
    await inFondo();
    await fireEvent.press(screen.getByText('Sconto pronto'));
    expect(await screen.findByText('Zeno Rossi')).toBeOnTheScreen();
    await act(async () => arriva(ok({ clienti: [cliente(2, 'Bruno')], dopo: null })));
    expect(screen.queryByText('Bruno Rossi')).toBeNull();
    expect(screen.queryByText('Anna Rossi')).toBeNull();
    expect(screen.getByText('1 cliente')).toBeOnTheScreen();
  });
});

it('la ricerca parte una volta sola, pulita; con una lettera valgono tutti; vuota lo dice', async () => {
  elenco = (p) =>
    p.testo === ''
      ? ok({ clienti: [cliente(1, 'Anna')], dopo: null, totale: 1 })
      : ok({ clienti: [], dopo: null, totale: 0 });
  await apri();
  await screen.findByText('Anna Rossi');
  const campo = screen.getByTestId('cerca-cliente');
  await fireEvent.changeText(campo, 'm');
  await fireEvent.changeText(campo, ' ma');
  await fireEvent.changeText(campo, ' mar  ');
  expect(await screen.findByText('Nessun cliente con «mar».')).toBeOnTheScreen();
  // Il conteggio sopra non lo ripete.
  expect(screen.queryByText('0 clienti')).toBeNull();
  expect(richieste().map((r) => r.testo)).toEqual(['', 'mar']);
  await fireEvent.changeText(campo, '');
  expect(await screen.findByText('Anna Rossi')).toBeOnTheScreen();
});

it('se non si carica lo dice e si riprova', async () => {
  let rotta = true;
  elenco = () => (rotta ? guasto : ok({ clienti: [cliente(1, 'Anna')], dopo: null, totale: 1 }));
  await apri();
  const errore = await screen.findByTestId('clienti-errore');
  rotta = false;
  await fireEvent.press(within(errore).getByText('Riprova'));
  expect(await screen.findByText('Anna Rossi')).toBeOnTheScreen();
});

it('su schermo largo: elenco a sinistra, scheda a destra, il cliente scelto è quello dell’indirizzo', async () => {
  mockFascia = 'larga';
  mockFinestra = 1180;
  await apri();
  expect(await screen.findByTestId('scegli-cliente')).toBeOnTheScreen();
  await fireEvent.press(await screen.findByTestId(`cliente-${uuid(1)}`));
  expect(await screen.findByTestId('scheda-riga')).toBeOnTheScreen();
  expect(screen.getByTestId(`cliente-${uuid(1)}`)).toBeSelected();
  await fireEvent.press(screen.getByTestId(`cliente-${uuid(2)}`));
  await waitFor(() => expect(screen).toHavePathname(`/clienti/${uuid(2)}`));
  expect(screen.getByTestId(`cliente-${uuid(1)}`)).not.toBeSelected();
  // Un cliente dopo l'altro non si impilano: indietro torna all'elenco.
  await act(async () => router.back());
  expect(screen).toHavePathname('/clienti');
});

it('due colonne solo se alla scheda resta un telefono: misure ai confini', () => {
  expect(colonneClienti(0)).toBeNull();
  expect(colonneClienti(639)).toBeNull();
  expect(colonneClienti(640)).toEqual({ elenco: 280, scheda: 360 });
  expect(colonneClienti(2280)).toEqual({ elenco: 420, scheda: 1860 });
});

it('iPhone grande girato: tolte le tacche resta poco, quindi una colonna sola', async () => {
  mockFascia = 'larga';
  mockFinestra = 956;
  await apri();
  expect(await screen.findByTestId('scegli-cliente')).toBeOnTheScreen();
  const misura = (width: number) => ({
    nativeEvent: { layout: { x: 0, y: 0, width, height: 400 } },
  });
  await fireEvent(screen.getByTestId('colonne-clienti'), 'layout', misura(552));
  expect(screen.queryByTestId('scegli-cliente')).toBeNull();
  expect(screen.getAllByTestId('elenco-clienti')).toHaveLength(1);
});

it('in una colonna stretta il nome lungo si rimpicciolisce invece di spezzarsi', async () => {
  mockFascia = 'larga';
  mockFinestra = 920;
  elenco = () => ok({ clienti: [cliente(1, 'Massimiliano')], dopo: null, totale: 1 });
  nomeScheda = 'Massimiliano';
  await apri();
  await fireEvent.press(await screen.findByTestId(`cliente-${uuid(1)}`));
  await screen.findByTestId('scheda-riga');
  const titolo = screen.getByRole('header', { name: /Massimiliano/ });
  expect(StyleSheet.flatten(titolo.props.style).fontSize).toBeLessThan(
    tema.testo.titoloM.stile.fontSize!,
  );
});

describe('lettura e testi', () => {
  it('righe rovinate, nomi vuoti, pagine con doppioni', () => {
    const p = daJsonElenco({
      clienti: [cliente(1, ''), null, { nome: 'x' }],
      dopo: 'boh',
      totale: 3,
    });
    expect(p.clienti).toHaveLength(1);
    expect(p.dopo).toBeNull();
    expect(daJsonElenco({ clienti: [cliente(1, '', { cognome: null })] }).clienti[0]!.nome).toBe(
      'Senza nome',
    );
    expect(unisciClienti([p, p])).toHaveLength(1);
    expect(() => daJsonElenco({ clienti: [null] })).toThrow();
    expect(() => daJsonElenco(null)).toThrow();
  });

  it('riga, segno, totale e vuoto', () => {
    const [c] = daJsonElenco({
      clienti: [cliente(1, 'A', { tagli: 0, timbri: 1, mancati: 1, telefono_finale: null })],
    }).clienti;
    expect(rigaElenco(c!)).toBe('nessun taglio, 1 timbro');
    expect(segnoElenco(c!)).toEqual({ testo: '1 mancato', colore: 'pericolo' });
    expect(segnoElenco({ ...c!, mancati: 0 })).toBeNull();
    expect([testoTotale(0), testoTotale(1)]).toEqual(['0 clienti', '1 cliente']);
    expect(testoElencoVuoto('x', 'senza_app')).toBe('Nessun cliente con «x» in questo filtro.');
    expect(testoElencoVuoto(null, 'premio_pronto')).toBe('Nessuno ha uno sconto da usare.');
  });
});
