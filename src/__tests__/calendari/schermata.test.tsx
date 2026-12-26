// "Calendari" con il router vero, la cache vera e il database finto.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Slot } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Linking } from 'react-native';

import * as Pagina from '@/app/(gestionale)/salone/calendari';
import { azzeraStatoRete, segnaEsitoLettura } from '@/lib/gestionale';

type Json = Record<string, unknown>;
type Risposta = { data: unknown; error: unknown };

const mockRpc = jest.fn<Promise<Risposta>, [string, Json | undefined]>();
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  supabase: () => ({ rpc: (nome: string, p?: Json) => mockRpc(nome, p) }),
}));
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: { user: { id: 'u1' } }, caricamento: false, configurato: true }),
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));

const gettone = 'g'.repeat(43);
const ok = (data: unknown): Risposta => ({ data, error: null });
const no = (error: unknown): Risposta => ({ data: null, error });
const calendario = (id: string, campi: Json = {}): Json => ({
  id,
  nome: `Cal ${id}`,
  tutto: false,
  mostra_nome: false,
  creato_il: '2026-12-26T10:30:00+00:00',
  ...campi,
});

let calendari: Json[];
let permessi: Json;
let risposte: Record<string, (p: Json) => Risposta | Promise<Risposta>>;
let client: QueryClient;
let apri: jest.SpyInstance;
const chiamate = (nome: string) => mockRpc.mock.calls.filter(([n]) => n === nome).map(([, p]) => p);

beforeEach(() => {
  azzeraStatoRete();
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://api.esempio.it';
  calendari = [];
  permessi = { puo_tutto: true, puo_suoi: true };
  risposte = {
    collega_calendario: (p) => {
      const nuovo = calendario('nuovo', p);
      calendari = [...calendari, nuovo];
      return ok({ calendario: nuovo, gettone });
    },
    rigenera_calendario: () => ok({ calendario: calendari[0], gettone }),
    cambia_calendario: () => ok(calendari[0]),
    scollega_calendario: () => {
      calendari = [];
      return ok(null);
    },
  };
  mockRpc.mockReset().mockImplementation(async (nome, p) => {
    if (nome === 'miei_calendari') return ok({ calendari, massimo: 5, ...permessi });
    return risposte[nome]?.(p ?? {}) ?? no(new Error(nome));
  });
  jest.mocked(Clipboard.setStringAsync).mockReset().mockResolvedValue(true);
  apri = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(() => {
  client.clear();
  apri.mockRestore();
});

const mostra = () =>
  renderRouter(
    {
      _layout: () => (
        <QueryClientProvider client={client}>
          <Slot />
        </QueryClientProvider>
      ),
      'salone/calendari': Pagina.default,
    },
    { initialUrl: '/salone/calendari' },
  );
const premi = async (id: string) => fireEvent.press(await screen.findByTestId(id));
const indirizzo = `https://api.esempio.it/rest/v1/rpc/calendario?g=${gettone}`;

it('collega: nome del cliente spento, solo i suoi, e l’indirizzo si vede una volta', async () => {
  await mostra();
  await premi('collega-apple');
  await premi('calendario-crea');
  expect(await screen.findByText(indirizzo)).toBeOnTheScreen();
  expect(chiamate('collega_calendario')).toEqual([
    { nome: 'iPhone', tutto: false, mostra_nome: false },
  ]);
  await premi('calendario-apri');
  expect(apri).toHaveBeenCalledWith(indirizzo.replace('https:', 'webcal:'));
  await premi('calendario-copia');
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith(indirizzo, {
    android: { isSensitive: true },
  });
  expect(await screen.findByText('Indirizzo copiato.')).toBeOnTheScreen();
  await premi('calendario-fatto');
  await waitFor(() => expect(screen.queryByText(indirizzo)).toBeNull());
  // Non resta in nessuna cache, e riaprendo il calendario non c'è.
  const cache = [client.getQueryCache(), client.getMutationCache()].flatMap((c) =>
    c.getAll().map((x) => JSON.stringify(x.state)),
  );
  expect(cache.join()).not.toContain(gettone);
  await premi('calendario-nuovo');
  await screen.findByTestId('calendario-gestisci');
  expect(screen.queryByText(indirizzo)).toBeNull();
});

it('dice cosa esce dall’app prima di scegliere, e il nome parte solo se acceso', async () => {
  await mostra();
  await premi('collega-altro');
  expect(await screen.findByText(/Ora, servizio e barbiere arrivano ai server/)).toBeOnTheScreen();
  await premi('calendario-mostra-nome');
  // Senza nome non parte niente.
  await premi('calendario-crea');
  expect(await screen.findByText('Scrivi un nome per riconoscerlo.')).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('Come lo chiami'), ' Casa ');
  await premi('calendario-tutto');
  await premi('calendario-crea');
  await screen.findByTestId('calendario-pronto');
  expect(chiamate('collega_calendario')).toEqual([
    { nome: 'Casa', tutto: true, mostra_nome: true },
  ]);
});

it('doppio tocco: nasce un calendario solo', async () => {
  let rispondi: (r: Risposta) => void = () => undefined;
  risposte.collega_calendario = () => new Promise((r) => (rispondi = r));
  await mostra();
  await premi('collega-outlook');
  await premi('calendario-crea');
  await premi('calendario-crea');
  await act(async () => rispondi(ok({ calendario: calendario('x'), gettone })));
  await screen.findByTestId('calendario-pronto');
  expect(chiamate('collega_calendario')).toHaveLength(1);
});

it('risposta persa: non ripete, rilegge l’elenco e dice di rigenerare', async () => {
  risposte.collega_calendario = () => {
    calendari = [calendario('perso')];
    return no({ message: 'Network request failed' });
  };
  await mostra();
  await premi('collega-google');
  expect(screen.getByText(/solo dal computer/)).toBeOnTheScreen();
  await premi('calendario-crea');
  expect(await screen.findByText(/tocca Rigenera/)).toBeOnTheScreen();
  // Un altro tocco farebbe un doppione: al suo posto si guarda l'elenco.
  expect(screen.queryByTestId('calendario-crea')).toBeNull();
  await premi('calendario-guarda');
  expect(chiamate('collega_calendario')).toHaveLength(1);
  expect(await screen.findByTestId('calendario-perso')).toBeOnTheScreen();
});

it('appunti negati o nessun calendario installato: lo dice', async () => {
  jest.mocked(Clipboard.setStringAsync).mockRejectedValue(new Error('negato'));
  apri.mockRejectedValue(new Error('nessuna app'));
  await mostra();
  await premi('collega-apple');
  await premi('calendario-crea');
  await premi('calendario-copia');
  expect(await screen.findByText(/Tieni premuto/)).toBeOnTheScreen();
  await premi('calendario-apri');
  expect(await screen.findByText(/Non si è aperto nessun calendario/)).toBeOnTheScreen();
});

it('rigenera e scollega chiedono conferma', async () => {
  calendari = [calendario('k1')];
  await mostra();
  await premi('calendario-k1');
  await premi('calendario-rigenera');
  expect(chiamate('rigenera_calendario')).toHaveLength(0);
  await premi('calendario-conferma');
  expect(await screen.findByText(indirizzo)).toBeOnTheScreen();
  expect(screen.getByText(/Togli dal calendario quello di prima/)).toBeOnTheScreen();
  await premi('calendario-fatto');
  await waitFor(() => expect(screen.queryByTestId('calendario-pronto')).toBeNull());
  await premi('calendario-k1');
  await premi('calendario-scollega');
  await premi('calendario-conferma');
  await waitFor(() => expect(screen.queryByTestId('calendario-k1')).toBeNull());
  expect(chiamate('scollega_calendario')).toEqual([{ id: 'k1' }]);
});

it('cambia nome e visibilità; Salva è spento finché non cambia niente', async () => {
  calendari = [calendario('k1')];
  await mostra();
  await premi('calendario-k1');
  expect(await screen.findByTestId('calendario-salva')).toBeDisabled();
  await premi('calendario-mostra-nome');
  await premi('calendario-salva');
  expect(chiamate('cambia_calendario')).toEqual([{ id: 'k1', nome: 'Cal k1', mostra_nome: true }]);
});

it('il barbiere collega solo i suoi; senza scheda lo spiega', async () => {
  permessi = { puo_tutto: false, puo_suoi: true };
  await mostra();
  await premi('collega-apple');
  await screen.findByTestId('calendario-crea');
  expect(screen.queryByTestId('calendario-tutto')).toBeNull();
  permessi = { puo_tutto: false, puo_suoi: false };
  await act(() => client.invalidateQueries());
  expect(await screen.findByText(/non è collegato a un barbiere/)).toBeOnTheScreen();
});

it('il proprietario senza scheda collega tutto il salone', async () => {
  permessi = { puo_tutto: true, puo_suoi: false };
  await mostra();
  await premi('collega-apple');
  await premi('calendario-crea');
  await screen.findByTestId('calendario-pronto');
  expect(chiamate('collega_calendario')).toEqual([
    { nome: 'iPhone', tutto: true, mostra_nome: false },
  ]);
});

it('a cinque calendari non se ne aggiungono altri', async () => {
  calendari = ['1', '2', '3', '4', '5'].map((id) => calendario(id));
  await mostra();
  expect(await screen.findByText(/Ne hai già 5/)).toBeOnTheScreen();
  expect(screen.queryByTestId('collega-apple')).toBeNull();
});

it('rete caduta e tornata: il tocco rifiutato rilegge e la schermata si riaccende', async () => {
  calendari = [calendario('k1')];
  await mostra();
  await screen.findByTestId('calendario-k1');
  await act(async () => segnaEsitoLettura({ message: 'Network request failed' }));
  expect(screen.queryByTestId('collega-apple')).toBeNull();
  await premi('calendari-riprova');
  expect(await screen.findByTestId('collega-apple')).toBeOnTheScreen();
  await act(async () => segnaEsitoLettura({ message: 'Network request failed' }));
  await premi('calendario-k1');
  await premi('calendario-scollega');
  await premi('calendario-conferma');
  expect(await screen.findByText(/^Senza rete non si può/)).toBeOnTheScreen();
  await premi('calendario-conferma');
  await waitFor(() => expect(chiamate('scollega_calendario')).toHaveLength(1));
});

it('una rilettura fallita dice che l’elenco è vecchio', async () => {
  calendari = [calendario('k1')];
  await mostra();
  await screen.findByTestId('calendario-k1');
  mockRpc.mockResolvedValue(no({ code: 'P0001' }));
  await act(() => client.invalidateQueries());
  expect(await screen.findByText(/Dati non aggiornati/)).toBeOnTheScreen();
  expect(screen.getByTestId('calendari-riprova')).toBeOnTheScreen();
});

it('rigenera con la risposta persa avvisa che il vecchio può essere spento', async () => {
  calendari = [calendario('k1')];
  risposte.rigenera_calendario = () => no({ message: 'Network request failed' });
  await mostra();
  await premi('calendario-k1');
  await premi('calendario-rigenera');
  await premi('calendario-conferma');
  expect(await screen.findByText(/può aver già smesso/)).toBeOnTheScreen();
  // L'errore non passa alla conferma di un'altra azione.
  await fireEvent.press(screen.getByText('Lascia com’è'));
  await premi('calendario-scollega');
  expect(screen.queryByText(/può aver già smesso/)).toBeNull();
});

it('permessi spariti: l’indirizzo in vista resta suo e quello collegato si scollega', async () => {
  await mostra();
  await premi('collega-apple');
  await premi('calendario-crea');
  await screen.findByText(indirizzo);
  permessi = { puo_tutto: false, puo_suoi: false };
  await act(() => client.invalidateQueries());
  await premi('calendario-fatto');
  await waitFor(() => expect(screen.queryByText(indirizzo)).toBeNull());
  permessi = { puo_tutto: true, puo_suoi: true };
  await act(() => client.invalidateQueries());
  expect(screen.queryByText(indirizzo)).toBeNull();
  expect(screen.getByTestId('calendario-nuovo')).toBeOnTheScreen();
});
