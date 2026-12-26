// "Leggi il QR" (schermata 32): letture ripetute, QR estraneo, permesso, codice a mano, esito perso.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LeggiQr } from '@/components/clienti/leggi-qr';
import { codiceAGruppi, testoQr } from '@/lib/carta';
import {
  azzeraStatoRete,
  codiceDalQr,
  codiceScritto,
  leggiCodicePremio,
  segnaEsitoLettura,
} from '@/lib/gestionale';

type Json = Record<string, unknown>;
type Risposta = { data: unknown; error: unknown };

const mockRpc = jest.fn<Promise<Risposta>, [string, Json]>();
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  supabase: () => ({
    rpc: (nome: string, p: Json) => {
      const risposta = mockRpc(nome, p);
      return Object.assign(risposta, { abortSignal: () => risposta });
    },
  }),
}));
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: { user: { id: 'u1' } }, caricamento: false, configurato: true }),
}));
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: () => new Date('2026-12-10T17:00:00Z'),
}));
const mockBloccaUscita = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePreventRemove: (blocca: boolean) => mockBloccaUscita(blocca),
}));
type Permesso = { granted: boolean; canAskAgain: boolean } | null;
let mockPermesso: Permesso;
const mockChiedi = jest.fn(async () => undefined);
const mockRileggi = jest.fn(async () => undefined);
type PropsCamera = {
  onBarcodeScanned: (r: { data: string }) => void;
  onMountError: () => void;
  barcodeScannerSettings: unknown;
};
let mockCamera: PropsCamera | null;
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [mockPermesso, mockChiedi, mockRileggi],
  CameraView: (p: PropsCamera) => {
    mockCamera = p;
    const { View } = jest.requireActual('react-native');
    return <View testID="inquadratura" />;
  },
}));

const ok = (data: unknown): Risposta => ({ data, error: null });
const rifiuto = (hint: string, details?: string): Risposta => ({
  data: null,
  error: { code: 'P0001', hint, details },
});
const rete: Risposta = { data: null, error: new TypeError('Failed to fetch') };
const letto = ok({
  premio_id: 'p1',
  sconto_percento: 20,
  testo: 'su un prodotto a scelta',
  cliente: 'Marco R.',
  numero: 7,
});
let risposte: Record<string, () => Risposta>;
const chiamate = (nome: string) => mockRpc.mock.calls.filter(([n]) => n === nome).map(([, p]) => p);

let client: QueryClient;
const metriche = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, right: 0, bottom: 34, left: 0 },
};
const onIndietro = jest.fn();
const pagina = (attiva = true) => (
  <SafeAreaProvider initialMetrics={metriche}>
    <QueryClientProvider client={client}>
      <LeggiQr attiva={attiva} fuso="Europe/Rome" onIndietro={onIndietro} />
    </QueryClientProvider>
  </SafeAreaProvider>
);
const inquadra = (data: string) => act(async () => mockCamera!.onBarcodeScanned({ data }));

beforeEach(() => {
  azzeraStatoRete();
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  mockPermesso = { granted: true, canAskAgain: true };
  mockCamera = null;
  risposte = { salone_leggi_codice: () => letto, salone_usa_codice: () => ok({ ripetuta: false }) };
  mockRpc.mockReset().mockImplementation(async (nome) => risposte[nome]!());
  onIndietro.mockReset();
  mockBloccaUscita.mockClear();
});
afterEach(() => client.clear());

it('trenta letture dello stesso QR sono una richiesta; poi si applica una volta sola', async () => {
  await render(pagina());
  expect(mockCamera!.barcodeScannerSettings).toEqual({ barcodeTypes: ['qr'] });
  await act(async () => {
    for (let i = 0; i < 30; i++) mockCamera!.onBarcodeScanned({ data: 'galluccio:ABCD2345' });
  });
  expect(await screen.findByText('Marco R.')).toBeOnTheScreen();
  expect(screen.getByText('20% di sconto su un prodotto a scelta.')).toBeOnTheScreen();
  expect(chiamate('salone_leggi_codice')).toEqual([{ codice: 'ABCD2345' }]);
  // Letto: la fotocamera si spegne.
  expect(screen.queryByTestId('inquadratura')).toBeNull();
  const applica = screen.getByTestId('applica-premio');
  await fireEvent.press(applica);
  await fireEvent.press(applica);
  expect(await screen.findByText('Premio applicato.')).toBeOnTheScreen();
  expect(chiamate('salone_usa_codice')).toEqual([{ codice: 'ABCD2345' }]);
  await fireEvent.press(screen.getByTestId('leggi-un-altro'));
  expect(screen.getByTestId('inquadratura')).toBeOnTheScreen();
});

it('un QR estraneo non arriva al server', async () => {
  await render(pagina());
  for (const t of ['https://example.com', 'ABCD2345', 'galluccio:ABC', 'galluccio:ABCD2O45', '']) {
    await inquadra(t);
  }
  expect(screen.getByText('Non è una carta del salone.')).toBeOnTheScreen();
  expect(mockRpc).not.toHaveBeenCalled();
});

it('un codice scaduto non si richiede da solo; quello nuovo sì', async () => {
  risposte.salone_leggi_codice = () => rifiuto('codice_scaduto');
  await render(pagina());
  await inquadra('galluccio:ABCD2345');
  expect(
    await screen.findByText('Il codice è scaduto. Fai girare di nuovo la carta al cliente.'),
  ).toBeOnTheScreen();
  await inquadra('galluccio:ABCD2345');
  expect(chiamate('salone_leggi_codice')).toHaveLength(1);
  risposte.salone_leggi_codice = () => letto;
  await inquadra('galluccio:WXYZ6789');
  expect(await screen.findByText('Marco R.')).toBeOnTheScreen();
});

it('senza risposta la fotocamera riprova lo stesso codice, ma non subito', async () => {
  const ora = jest.spyOn(Date, 'now');
  const inizio = Date.now();
  risposte.salone_leggi_codice = () => rete;
  await render(pagina());
  await inquadra('galluccio:ABCD2345');
  await screen.findByText('Connessione assente o lenta. Riprova.');
  await inquadra('galluccio:ABCD2345');
  expect(chiamate('salone_leggi_codice')).toHaveLength(1);
  risposte.salone_leggi_codice = () => letto;
  ora.mockReturnValue(inizio + 60_000);
  await inquadra('galluccio:ABCD2345');
  ora.mockRestore();
  expect(await screen.findByText('Marco R.')).toBeOnTheScreen();
});

it('premio già usato: dice quando e torna a leggere', async () => {
  risposte.salone_usa_codice = () =>
    rifiuto('premio_gia_usato', JSON.stringify({ usato_il: '2026-12-10T16:32:00+00:00' }));
  await render(pagina());
  await inquadra('galluccio:ABCD2345');
  await fireEvent.press(await screen.findByTestId('applica-premio'));
  expect(await screen.findByText('Premio già usato oggi alle 17:32.')).toBeOnTheScreen();
  expect(screen.getByTestId('inquadratura')).toBeOnTheScreen();
});

it('esito perso: riprova da sola la stessa chiamata', async () => {
  let volte = 0;
  risposte.salone_usa_codice = () => (++volte < 3 ? rete : ok({ ripetuta: true }));
  await render(pagina());
  await inquadra('galluccio:ABCD2345');
  await fireEvent.press(await screen.findByTestId('applica-premio'));
  expect(await screen.findByText('Premio applicato.', {}, { timeout: 5000 })).toBeOnTheScreen();
  expect(chiamate('salone_usa_codice')).toEqual(Array(3).fill({ codice: 'ABCD2345' }));
});

it('esito perso anche dopo i tentativi: resta lì e si ripete a mano', async () => {
  risposte.salone_usa_codice = () => rete;
  await render(pagina());
  await inquadra('galluccio:ABCD2345');
  await fireEvent.press(await screen.findByTestId('applica-premio'));
  expect(
    await screen.findByText(/Non sappiamo se è arrivato/, {}, { timeout: 5000 }),
  ).toBeOnTheScreen();
  risposte.salone_usa_codice = () => ok({ ripetuta: true });
  await fireEvent.press(screen.getByTestId('applica-premio'));
  expect(await screen.findByText('Premio applicato.')).toBeOnTheScreen();
});

it('mentre applica non si esce: l’esito si legge sempre', async () => {
  let rispondi!: (r: Risposta) => void;
  await render(pagina());
  await inquadra('galluccio:ABCD2345');
  await screen.findByTestId('applica-premio');
  expect(mockBloccaUscita).not.toHaveBeenCalledWith(true);
  mockRpc.mockImplementationOnce(() => new Promise((fatto) => (rispondi = fatto)));
  await fireEvent.press(screen.getByTestId('applica-premio'));
  expect(mockBloccaUscita).toHaveBeenLastCalledWith(true);
  await act(async () => rispondi(ok({ ripetuta: false })));
  expect(await screen.findByText('Premio applicato.')).toBeOnTheScreen();
  expect(mockBloccaUscita).toHaveBeenLastCalledWith(false);
});

it('esito incerto, poi senza rete: non dice che non è partito', async () => {
  risposte.salone_usa_codice = () => rete;
  await render(pagina());
  await inquadra('galluccio:ABCD2345');
  await fireEvent.press(await screen.findByTestId('applica-premio'));
  await screen.findByText(/Non sappiamo se è arrivato/, {}, { timeout: 5000 });
  await act(async () => segnaEsitoLettura(new TypeError('Failed to fetch')));
  await fireEvent.press(screen.getByTestId('applica-premio'));
  expect(chiamate('salone_usa_codice')).toHaveLength(3);
  expect(screen.getByText(/Non sappiamo se è arrivato/)).toBeOnTheScreen();
});

it('la rete cade a codice già letto: il pulsante spento dice perché, e torna da solo', async () => {
  const motivo = 'Senza rete il premio non si può usare.';
  await render(pagina());
  await inquadra('galluccio:ABCD2345');
  await screen.findByText('Marco R.');
  expect(screen.queryByText(motivo)).toBeNull();
  await act(async () => segnaEsitoLettura(new TypeError('Failed to fetch')));
  expect(screen.getByText(motivo)).toBeOnTheScreen();
  expect(screen.getByTestId('applica-premio')).toBeDisabled();
  await act(async () => segnaEsitoLettura(null));
  expect(screen.queryByText(motivo)).toBeNull();
  expect(screen.getByTestId('applica-premio')).toBeEnabled();
});

it('con «senza rete» acceso la lettura parte lo stesso e, riuscita, lo spegne', async () => {
  await act(async () => segnaEsitoLettura(new TypeError('Failed to fetch')));
  await render(pagina());
  await inquadra('galluccio:ABCD2345');
  await fireEvent.press(await screen.findByTestId('applica-premio'));
  expect(await screen.findByText('Premio applicato.')).toBeOnTheScreen();
});

it('dopo un QR estraneo torna il motivo del codice rifiutato', async () => {
  risposte.salone_leggi_codice = () => rifiuto('codice_scaduto');
  await render(pagina());
  await inquadra('galluccio:ABCD2345');
  await screen.findByText(/Il codice è scaduto/);
  await inquadra('https://example.com');
  expect(screen.getByText('Non è una carta del salone.')).toBeOnTheScreen();
  await inquadra('galluccio:ABCD2345');
  expect(screen.getByText(/Il codice è scaduto/)).toBeOnTheScreen();
  expect(chiamate('salone_leggi_codice')).toHaveLength(1);
});

describe('fotocamera', () => {
  it('spenta quando la schermata non è in vista, riaccesa al ritorno', async () => {
    const { rerender } = await render(pagina());
    await rerender(pagina(false));
    expect(screen.queryByTestId('inquadratura')).toBeNull();
    await rerender(pagina());
    expect(screen.getByTestId('inquadratura')).toBeOnTheScreen();
  });

  it('prima spiega, poi chiede al tocco', async () => {
    mockPermesso = { granted: false, canAskAgain: true };
    await render(pagina());
    expect(mockChiedi).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('usa-fotocamera'));
    expect(mockChiedi).toHaveBeenCalledTimes(1);
  });

  it('negata per sempre: impostazioni, codice a mano, e al ritorno rilegge il permesso', async () => {
    const ascolta = jest.mocked(AppState.addEventListener);
    ascolta.mockClear();
    const impostazioni = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    mockPermesso = { granted: false, canAskAgain: false };
    await render(pagina());
    await fireEvent.press(screen.getByTestId('apri-impostazioni'));
    expect(impostazioni).toHaveBeenCalled();
    expect(screen.getByTestId('codice-scritto')).toBeOnTheScreen();
    await act(async () => ascolta.mock.calls.forEach(([, f]) => f('active')));
    expect(mockRileggi).toHaveBeenCalled();
    impostazioni.mockRestore();
  });

  it('non si apre: lo dice e resta il codice', async () => {
    await render(pagina());
    await act(async () => mockCamera!.onMountError());
    expect(screen.getByText(/La fotocamera non si apre/)).toBeOnTheScreen();
    expect(screen.getByTestId('codice-scritto')).toBeOnTheScreen();
  });
});

it('il codice a mano: incompleto si ferma qui, minuscole e spazi vanno bene', async () => {
  await render(pagina());
  await fireEvent.changeText(screen.getByTestId('codice-scritto'), 'abcd');
  await fireEvent.press(screen.getByTestId('controlla-codice'));
  expect(screen.getByText(/Il codice ha 8/)).toBeOnTheScreen();
  expect(mockRpc).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByTestId('codice-scritto'), 'abcd 23-45');
  await fireEvent.press(screen.getByTestId('controlla-codice'));
  expect(await screen.findByText('Marco R.')).toBeOnTheScreen();
  expect(chiamate('salone_leggi_codice')).toEqual([{ codice: 'ABCD2345' }]);
});

describe('codice e risposta', () => {
  it('legge quello che scrive la carta del cliente', () => {
    expect(codiceDalQr(testoQr('ABCD2345'))).toBe('ABCD2345');
    expect(codiceScritto(codiceAGruppi('WXYZ6789'))).toBe('WXYZ6789');
  });

  it('dal QR serve il prefisso, a mano no', () => {
    expect(codiceDalQr('GALLUCCIO:abcd2345')).toBe('ABCD2345');
    expect(codiceDalQr('galluccio:galluccio:ABCD2345')).toBeNull();
    expect(codiceDalQr('x'.repeat(5000))).toBeNull();
    expect(codiceScritto('ABCD\u00a02345')).toBe('ABCD2345');
    for (const c of ['ABCD0345', 'ABCDO345', 'ABCD1345', 'ABCDI345', 'ABCD23456', '']) {
      expect(codiceScritto(c)).toBeNull();
    }
  });

  it('una risposta rovinata è un errore, mai uno sconto inventato', async () => {
    const con = (data: unknown) =>
      leggiCodicePremio({ rpc: async () => ok(data) } as never, { codice: 'ABCD2345' });
    await expect(con(null)).rejects.toThrow();
    await expect(con({ sconto_percento: 200, testo: 'x' })).rejects.toThrow();
    await expect(con({ sconto_percento: 20, testo: 'x', cliente: null })).resolves.toMatchObject({
      cliente: 'Cliente',
    });
  });
});
