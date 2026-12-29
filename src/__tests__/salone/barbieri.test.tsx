// Barbieri dal gestionale (PR 20b) con il router e il database finti: elenco, ordine, modulo con
// foto (scelta, permesso negato, foto che non si apre, rifiuto dello Storage), servizi con la loro
// durata, conferma, disattivazione rifiutata, nuovo barbiere, senza rete, doppi tocchi, deviato.
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Profiler, type ReactNode } from 'react';
import { Linking } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { clientFinto, type Esito, type Richiesta } from '@/aiuti-test/client-supabase-finto';
import BarbiereDelSalone from '@/app/(gestionale)/salone/barbieri/[id]';
import BarbieriSalone from '@/app/(gestionale)/salone/barbieri/index';
import NuovoBarbiere from '@/app/(gestionale)/salone/barbieri/nuovo';
import { creaClientDati } from '@/lib/dati/client';
import { azzeraPuliziaFotoOrfane, azzeraStatoRete, segnaEsitoLettura } from '@/lib/gestionale';
import { fotocameraDisponibile, scegliFoto } from '@/lib/gestionale/foto';
import { vociSalone } from '@/lib/navigazione/voci-salone';
import { useRuolo, type StatoRuolo } from '@/lib/ruolo';
import { supabase } from '@/lib/supabase';

const mockNavigazione = { isFocused: jest.fn(() => true) };
const mockParametri = { id: 'b1' };
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  Redirect: ({ href }: { href: string }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text>{`deviato a ${href}`}</Text>;
  },
  useNavigation: () => mockNavigazione,
  useLocalSearchParams: () => mockParametri,
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({
    sessione: { user: { id: 'u1', email: 'luigi@example.com' } },
    caricamento: false,
    configurato: true,
  }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/ruolo', () => ({ ...jest.requireActual('@/lib/ruolo'), useRuolo: jest.fn() }));
jest.mock('@/lib/salone', () => ({
  ...jest.requireActual('@/lib/salone'),
  useSalone: () => ({ data: { fuso: 'Europe/Rome' } }),
}));
// Solo la scelta: il selettore e il ritaglio veri sono provati in gestionale/foto.test.ts.
jest.mock('@/lib/gestionale/foto', () => ({
  misuraFotoBarbiere: { quadrata: true, massimo: 1024, minimo: 1 },
  scegliFoto: jest.fn(),
  fotocameraDisponibile: jest.fn(() => true),
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' }));

const righeServizi = [
  {
    id: 's1',
    nome: 'Taglio',
    descrizione: '',
    durata_minuti: 30,
    prezzo_centesimi: 1800,
    attivo: true,
    barbieri_servizi: [
      { barbiere_id: 'b1', durata_minuti: null },
      { barbiere_id: 'b2', durata_minuti: 45 },
    ],
  },
  {
    id: 's2',
    nome: 'Barba',
    descrizione: '',
    durata_minuti: 20,
    prezzo_centesimi: 1200,
    attivo: true,
    barbieri_servizi: [{ barbiere_id: 'b1', durata_minuti: null }],
  },
  {
    id: 's3',
    nome: 'Trattamento',
    descrizione: '',
    durata_minuti: 40,
    prezzo_centesimi: 2500,
    attivo: false,
    barbieri_servizi: [{ barbiere_id: 'b1', durata_minuti: null }],
  },
];
const righeBarbieri = [
  { id: 'b1', nome: 'Luigi G.', foto_percorso: 'barbieri/luigi.webp', attivo: true, ordine: 1 },
  { id: 'b2', nome: 'Marco', foto_percorso: null, attivo: true, ordine: 2 },
  { id: 'b3', nome: 'Dario', foto_percorso: null, attivo: false, ordine: 3 },
];

type Risposte = Partial<{
  barbieri: (r: Richiesta) => Esito;
  upload: jest.Mock;
  remove: jest.Mock;
  servizi_barbiere: jest.Mock;
  riordina: jest.Mock;
}>;

function backend(r: Risposte = {}, barbieri: unknown = righeBarbieri) {
  const finto = clientFinto({
    servizi: { data: righeServizi, error: null },
    barbieri: (q: Richiesta) =>
      q.metodi.includes('update') || q.metodi.includes('insert')
        ? (r.barbieri?.(q) ?? {
            data: q.metodi.includes('insert') ? null : [{ id: 'b1' }],
            error: null,
          })
        : { data: typeof barbieri === 'function' ? barbieri() : barbieri, error: null },
    'storage:upload': () => (r.upload?.() as Esito) ?? { data: { path: 'x' }, error: null },
    'storage:remove': () => (r.remove?.() as Esito) ?? { data: [], error: null },
    'rpc:salva_servizi_barbiere': (q: Richiesta) =>
      (r.servizi_barbiere?.(q.valori) as Esito) ?? { data: 0, error: null },
    'rpc:riordina_barbieri': (q: Richiesta) =>
      (r.riordina?.(q.valori) as Esito) ?? { data: null, error: null },
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
  return finto;
}

const rifiuto = (hint: string, details?: string): Esito => ({
  data: null,
  error: { code: 'P0001', hint, details, message: hint },
});

function proprietario(si = true) {
  jest.mocked(useRuolo).mockReturnValue({
    stato: 'staff',
    ruolo: { proprietario: si, barbiereId: si ? null : 'b2' },
  } as StatoRuolo);
}

async function apri(schermata: ReactNode) {
  const client = creaClientDati();
  const predefinite = client.getDefaultOptions();
  client.setDefaultOptions({ ...predefinite, queries: { ...predefinite.queries, retry: false } });
  await render(
    <GestureHandlerRootView>
      <QueryClientProvider client={client}>{schermata}</QueryClientProvider>
    </GestureHandlerRootView>,
  );
  return client;
}

const righeInOrdine = () =>
  screen.getAllByTestId(/^barbiere-b\d$/).map((r) => r.props.testID as string);

beforeEach(() => {
  jest.clearAllMocks();
  azzeraStatoRete();
  azzeraPuliziaFotoOrfane();
  proprietario();
  mockParametri.id = 'b1';
  jest.spyOn(global, 'fetch').mockResolvedValue({
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
  } as unknown as Response);
  jest.mocked(scegliFoto).mockResolvedValue({
    tipo: 'foto',
    foto: { uri: 'file:///cache/nuova.webp', formato: 'webp', larghezza: 1024, altezza: 1024 },
  });
});

describe('la riga di Salone', () => {
  it('Barbieri porta all’elenco, solo per il proprietario', () => {
    const voce = vociSalone({ proprietario: true, barbiereId: null })
      .flatMap((g) => g.voci)
      .find((v) => v.chiave === 'barbieri');
    expect(voce?.rotta).toBe('/salone/barbieri');
    expect(
      vociSalone({ proprietario: false, barbiereId: 'b2' })
        .flatMap((g) => g.voci)
        .some((v) => v.chiave === 'barbieri'),
    ).toBe(false);
  });
});

describe('elenco dei barbieri', () => {
  it('nome, servizi che fa, e perché i clienti non lo prenotano', async () => {
    backend();
    await apri(<BarbieriSalone />);
    expect(await screen.findByText('Taglio e Barba')).toBeOnTheScreen();
    expect(screen.getByText('Taglio')).toBeOnTheScreen();
    expect(screen.getByText('Disattivato: i clienti non lo vedono')).toBeOnTheScreen();
    expect(righeInOrdine()).toEqual(['barbiere-b1', 'barbiere-b2', 'barbiere-b3']);
    expect(
      screen.getByRole('button', {
        name: 'Dario, Nessun servizio, Disattivato: i clienti non lo vedono',
      }),
    ).toBeOnTheScreen();
  });

  it('un tocco apre il barbiere, "Aggiungi barbiere" il modulo vuoto', async () => {
    backend();
    await apri(<BarbieriSalone />);
    await fireEvent.press(await screen.findByTestId('barbiere-b2'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/salone/barbieri/[id]',
      params: { id: 'b2' },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Aggiungi barbiere' }));
    expect(router.push).toHaveBeenCalledWith('/salone/barbieri/nuovo');
  });

  it('il nuovo ordine si vede subito, prima della risposta, e si salva', async () => {
    let finisci: () => void = () => undefined;
    const riordina = jest.fn(
      () =>
        new Promise<Esito>((ok) => {
          finisci = () => ok({ data: null, error: null });
        }),
    );
    backend({ riordina });
    await apri(<BarbieriSalone />);
    await screen.findByTestId('barbiere-b1');
    await fireEvent(screen.getByLabelText('Sposta Luigi G.'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    expect(righeInOrdine()).toEqual(['barbiere-b2', 'barbiere-b1', 'barbiere-b3']);
    expect(riordina).toHaveBeenCalledWith({ barbieri: ['b2', 'b1', 'b3'] });
    await act(async () => finisci());
  });

  // 0.3.0-P29: la promessa si chiude prima che i dati riletti arrivino alla schermata.
  it('salvato l’ordine, quello di prima non ricompare nemmeno per un ridisegno', async () => {
    let salvato = false;
    let guarda = false;
    const riordina = jest.fn(() => {
      salvato = true;
      return { data: null, error: null };
    });
    const [luigi, marco, dario] = righeBarbieri;
    backend({ riordina }, () => (salvato ? [marco, luigi, dario] : righeBarbieri));
    const visti: string[][] = [];
    await apri(
      <Profiler id="elenco" onRender={() => guarda && visti.push(righeInOrdine())}>
        <BarbieriSalone />
      </Profiler>,
    );
    await screen.findByTestId('barbiere-b1');
    guarda = true;
    await fireEvent(screen.getByLabelText('Sposta Luigi G.'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    await act(() => new Promise((fine) => setTimeout(fine, 100)));
    expect(visti.length).toBeGreaterThan(1);
    for (const ordine of visti)
      expect(ordine).toEqual(['barbiere-b2', 'barbiere-b1', 'barbiere-b3']);
  });

  it('spostamenti rapidi: una richiesta alla volta, l’ultimo ordine parte per ultimo', async () => {
    const finisci: (() => void)[] = [];
    const riordina = jest.fn(
      () =>
        new Promise<Esito>((ok) => {
          finisci.push(() => ok({ data: null, error: null }));
        }),
    );
    backend({ riordina });
    await apri(<BarbieriSalone />);
    await screen.findByTestId('barbiere-b1');
    const giu = async () =>
      fireEvent(screen.getByLabelText('Sposta Luigi G.'), 'accessibilityAction', {
        nativeEvent: { actionName: 'increment' },
      });
    await giu();
    await giu();
    // Il secondo ordine aspetta che il primo finisca.
    expect(riordina).toHaveBeenCalledTimes(1);
    expect(righeInOrdine()).toEqual(['barbiere-b2', 'barbiere-b3', 'barbiere-b1']);
    await act(async () => finisci[0]?.());
    await waitFor(() => expect(riordina).toHaveBeenCalledTimes(2));
    expect(riordina).toHaveBeenLastCalledWith({ barbieri: ['b2', 'b3', 'b1'] });
    await act(async () => finisci[1]?.());
  });

  it('spostamenti rapidi: l’errore del primo ordine non conta se ne è già partito un altro', async () => {
    const finisci: ((esito: Esito) => void)[] = [];
    const riordina = jest.fn(
      () =>
        new Promise<Esito>((ok) => {
          finisci.push(ok);
        }),
    );
    backend({ riordina });
    await apri(<BarbieriSalone />);
    await screen.findByTestId('barbiere-b1');
    const giu = async () =>
      fireEvent(screen.getByLabelText('Sposta Luigi G.'), 'accessibilityAction', {
        nativeEvent: { actionName: 'increment' },
      });
    await giu();
    await giu();
    await act(async () => finisci[0]?.(rifiuto('elenco_cambiato')));
    await waitFor(() => expect(riordina).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(/Qualcosa è cambiato intanto/)).toBeNull();
    await act(async () => finisci[1]?.({ data: null, error: null }));
  });

  it('ordine rifiutato (elenco cambiato): torna quello vero e lo dice', async () => {
    backend({ riordina: jest.fn(() => rifiuto('elenco_cambiato')) });
    await apri(<BarbieriSalone />);
    await screen.findByTestId('barbiere-b1');
    await fireEvent(screen.getByLabelText('Sposta Luigi G.'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    expect(await screen.findByText(/Qualcosa è cambiato intanto/)).toBeOnTheScreen();
    await waitFor(() =>
      expect(righeInOrdine()).toEqual(['barbiere-b1', 'barbiere-b2', 'barbiere-b3']),
    );
  });

  it('senza rete: si guarda, l’ordine non si cambia', async () => {
    const riordina = jest.fn();
    backend({ riordina });
    await apri(<BarbieriSalone />);
    await screen.findByTestId('barbiere-b1');
    await act(async () => segnaEsitoLettura({ message: 'TypeError: Network request failed' }));
    expect(screen.getByText(/Senza rete i barbieri si possono solo guardare/)).toBeOnTheScreen();
    await fireEvent(screen.getByLabelText('Sposta Luigi G.'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    expect(riordina).not.toHaveBeenCalled();
  });

  it('nessun barbiere, skeleton, "Riprova"', async () => {
    backend({}, []);
    await apri(<BarbieriSalone />);
    expect(await screen.findByTestId('barbieri-vuoto')).toBeOnTheScreen();
    const finto = clientFinto({
      servizi: { data: null, error: { message: 'non disponibile' } },
      barbieri: { data: righeBarbieri, error: null },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    await apri(<BarbieriSalone />);
    expect(screen.getByTestId('attesa-barbieri')).toBeOnTheScreen();
    const riprova = await screen.findByRole('button', { name: 'Riprova' }, { timeout: 8000 });
    backend();
    await fireEvent.press(riprova);
    expect(await screen.findByTestId('barbiere-b1')).toBeOnTheScreen();
  });

  it('il barbiere che arriva dall’indirizzo torna a Salone', async () => {
    proprietario(false);
    backend();
    await apri(<BarbieriSalone />);
    expect(screen.getByText('deviato a /salone')).toBeOnTheScreen();
  });
});

describe('modulo del barbiere', () => {
  it('mostra nome, servizi visibili con la sua durata e "Attivo"; i servizi spenti no', async () => {
    backend();
    await apri(<BarbiereDelSalone />);
    expect(await screen.findByDisplayValue('Luigi G.')).toBeOnTheScreen();
    expect(screen.getByText('Luigi G.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Durata di Taglio').props.value).toBe('30 min');
    expect(screen.getByLabelText('Durata di Barba').props.value).toBe('20 min');
    expect(screen.queryByText('Trattamento')).toBeNull();
    expect(screen.getByRole('switch', { name: /Attivo/ })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Togli la foto' })).toBeOnTheScreen();
  });

  it('cambia nome e durata: una riga e i servizi, poi torna all’elenco', async () => {
    const servizi = jest.fn(() => ({ data: 0, error: null }));
    const finto = backend({ servizi_barbiere: servizi });
    await apri(<BarbiereDelSalone />);
    await fireEvent.changeText(await screen.findByLabelText('Nome'), '  Luigi   Galluccio ');
    await fireEvent.press(screen.getByLabelText('Più 5 minuti, Durata di Taglio'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(finto.chiamate.find((c) => c.metodo === 'update')?.argomenti[0]).toEqual({
      nome: 'Luigi Galluccio',
    });
    expect(servizi).toHaveBeenCalledWith({
      barbiere: 'b1',
      servizi: [
        { id: 's1', durata_minuti: 35 },
        { id: 's2', durata_minuti: null },
      ],
      conferma: false,
    });
  });

  it('nuova foto: si vede subito, si carica, la vecchia si cancella dopo', async () => {
    const remove = jest.fn(() => ({ data: [], error: null }));
    const finto = backend({ remove });
    await apri(<BarbiereDelSalone />);
    await screen.findByDisplayValue('Luigi G.');
    await fireEvent.press(screen.getByRole('button', { name: 'Scegli una foto dalla galleria' }));
    await waitFor(() => expect(scegliFoto).toHaveBeenCalledWith('galleria', expect.anything()));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    const posto = (cerca: (c: (typeof finto.chiamate)[number]) => boolean) =>
      finto.chiamate.findIndex(cerca);
    expect(posto((c) => c.tabella === 'storage:upload')).toBeLessThan(
      posto((c) => c.metodo === 'update'),
    );
    expect(posto((c) => c.metodo === 'update')).toBeLessThan(
      posto((c) => c.tabella === 'storage:remove'),
    );
    expect(finto.chiamate.find((c) => c.metodo === 'update')?.argomenti[0]).toEqual({
      foto_percorso: 'barbieri/aaaaaaaabbbb4ccc8dddeeeeeeeeeeee.webp',
    });
    expect(remove).toHaveBeenCalledTimes(1);
    expect(finto.chiamate.find((c) => c.tabella === 'storage:remove')?.argomenti[1]).toEqual([
      'barbieri/luigi.webp',
    ]);
  });

  it('fotocamera non permessa: lo spiega e porta alle impostazioni', async () => {
    jest.mocked(scegliFoto).mockResolvedValue({ tipo: 'permesso', perSempre: true });
    const impostazioni = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    backend();
    await apri(<BarbiereDelSalone />);
    await screen.findByDisplayValue('Luigi G.');
    await fireEvent.press(
      screen.getByRole('button', { name: 'Scatta una foto con la fotocamera' }),
    );
    expect(await screen.findByText(/lo dai dalle impostazioni del telefono/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Apri le impostazioni' }));
    expect(impostazioni).toHaveBeenCalled();
  });

  it('foto che non si apre o selettore chiuso', async () => {
    backend();
    await apri(<BarbiereDelSalone />);
    await screen.findByDisplayValue('Luigi G.');
    jest.mocked(scegliFoto).mockResolvedValueOnce({ tipo: 'non_letta' });
    await fireEvent.press(screen.getByRole('button', { name: 'Scegli una foto dalla galleria' }));
    expect(await screen.findByText('La foto non si apre: scegline un’altra.')).toBeOnTheScreen();
    jest.mocked(scegliFoto).mockResolvedValueOnce({ tipo: 'annullata' });
    await fireEvent.press(screen.getByRole('button', { name: 'Scegli una foto dalla galleria' }));
    await waitFor(() => expect(scegliFoto).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('permesso-fotocamera')).toBeNull();
  });

  it('Storage che rifiuta la foto: errore sotto la foto, niente riga cambiata', async () => {
    const finto = backend({
      upload: jest.fn(() => ({
        data: null,
        error: { status: 413, statusCode: '413', message: 'too large' },
      })),
    });
    await apri(<BarbiereDelSalone />);
    await screen.findByDisplayValue('Luigi G.');
    await fireEvent.press(screen.getByRole('button', { name: 'Scegli una foto dalla galleria' }));
    await waitFor(() => expect(scegliFoto).toHaveBeenCalled());
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText('La foto è troppo grande: al massimo 5 MB.')).toBeOnTheScreen();
    expect(finto.chiamate.some((c) => c.metodo === 'update')).toBe(false);
    expect(router.back).not.toHaveBeenCalled();
  });

  it('togli un servizio con appuntamenti: conferma, poi solo i servizi con conferma', async () => {
    const servizi = jest
      .fn()
      .mockReturnValueOnce(rifiuto('tocca_appuntamenti', '2'))
      .mockReturnValue({ data: 2, error: null });
    const finto = backend({ servizi_barbiere: servizi });
    await apri(<BarbiereDelSalone />);
    await fireEvent.changeText(await screen.findByLabelText('Nome'), 'Luigi');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Barba' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText('Tocca 2 appuntamenti futuri')).toBeOnTheScreen();
    const conferma = screen.getByRole('button', { name: 'Salva lo stesso' });
    await fireEvent.press(conferma);
    await fireEvent.press(conferma);
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(servizi).toHaveBeenCalledTimes(2);
    expect(servizi.mock.calls[1]?.[0]).toMatchObject({ conferma: true });
    // Il nome è andato con il primo invio, una volta sola.
    expect(finto.chiamate.filter((c) => c.metodo === 'update')).toHaveLength(1);
  });

  it('disattivare con appuntamenti futuri: pannello con quanti e fino a quando, agenda', async () => {
    backend({
      barbieri: () =>
        rifiuto('appuntamenti_futuri', '{"quanti": 12, "ultimo": "2027-01-15T18:30:00+00:00"}'),
    });
    await apri(<BarbiereDelSalone />);
    await screen.findByDisplayValue('Luigi G.');
    await fireEvent.press(screen.getByRole('switch', { name: /Attivo/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(
      await screen.findByText('Luigi G. ha 12 appuntamenti da adesso in poi'),
    ).toBeOnTheScreen();
    expect(screen.getByText(/fino a venerdì 15 gennaio/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Apri la sua agenda' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/agenda', params: { barbiere: 'b1' } });
    expect(router.back).not.toHaveBeenCalled();
  });

  it('disattivare con appuntamenti futuri: "Chiudi i suoi giorni" apre la chiusura già compilata', async () => {
    backend({
      barbieri: () =>
        rifiuto('appuntamenti_futuri', '{"quanti": 12, "ultimo": "2027-01-15T18:30:00+00:00"}'),
    });
    await apri(<BarbiereDelSalone />);
    await screen.findByDisplayValue('Luigi G.');
    await fireEvent.press(screen.getByRole('switch', { name: /Attivo/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Chiudi i suoi giorni' }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/salone/chiusure/nuova',
      params: expect.objectContaining({ barbiere: 'b1', al: '2027-01-15' }),
    });
  });

  it('nome vuoto o troppo lungo: errore sotto il campo, niente parte', async () => {
    const finto = backend();
    await apri(<BarbiereDelSalone />);
    await fireEvent.changeText(await screen.findByLabelText('Nome'), '   ');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(screen.getByText('Scrivi il nome del barbiere.')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Nome'), 'x'.repeat(61));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(screen.getByText('Al massimo 60 caratteri.')).toBeOnTheScreen();
    expect(finto.chiamate.some((c) => c.metodo === 'update')).toBe(false);
  });

  it('doppio tocco su "Salva": una sola scrittura', async () => {
    let finisci: () => void = () => undefined;
    const finto = backend({
      barbieri: () => ({ data: [{ id: 'b1' }], error: null }),
      servizi_barbiere: jest.fn(
        () =>
          new Promise<Esito>((ok) => {
            finisci = () => ok({ data: 0, error: null });
          }),
      ),
    });
    await apri(<BarbiereDelSalone />);
    await fireEvent.changeText(await screen.findByLabelText('Nome'), 'Luigi');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Barba' }));
    const salva = screen.getByRole('button', { name: 'Salva' });
    await fireEvent.press(salva);
    await fireEvent.press(salva);
    await act(async () => finisci());
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(finto.chiamate.filter((c) => c.metodo === 'update')).toHaveLength(1);
  });

  it('nuovo barbiere: fa tutti i servizi visibili, va in fondo all’elenco, niente "Attivo"', async () => {
    const servizi = jest.fn(() => ({ data: 0, error: null }));
    const finto = backend({ servizi_barbiere: servizi });
    await apri(<NuovoBarbiere />);
    expect(await screen.findByText(/Parte con l’orario del salone/)).toBeOnTheScreen();
    expect(screen.queryByRole('switch', { name: /Attivo/ })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Nome'), 'Vincenzo V.');
    await fireEvent.press(screen.getByRole('button', { name: 'Aggiungi barbiere' }));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(finto.chiamate.find((c) => c.metodo === 'insert')?.argomenti[0]).toEqual({
      id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      nome: 'Vincenzo V.',
      attivo: true,
      foto_percorso: null,
      ordine: 4,
    });
    expect(servizi).toHaveBeenCalledWith({
      barbiere: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      servizi: [
        { id: 's1', durata_minuti: null },
        { id: 's2', durata_minuti: null },
      ],
      conferma: false,
    });
  });

  it('nuovo barbiere, i servizi falliscono dopo la riga: il nuovo invio non crea un secondo barbiere', async () => {
    const servizi = jest
      .fn()
      .mockReturnValueOnce({ data: null, error: { code: 'XX000', message: 'errore del server' } })
      .mockReturnValue({ data: 0, error: null });
    const upload = jest.fn(() => ({ data: { path: 'x' }, error: null }));
    const finto = backend({ servizi_barbiere: servizi, upload });
    await apri(<NuovoBarbiere />);
    await fireEvent.changeText(await screen.findByLabelText('Nome'), 'Vincenzo V.');
    await fireEvent.press(screen.getByRole('button', { name: 'Scegli una foto dalla galleria' }));
    await waitFor(() => expect(scegliFoto).toHaveBeenCalled());
    await fireEvent.press(screen.getByRole('button', { name: 'Aggiungi barbiere' }));
    await waitFor(() => expect(servizi).toHaveBeenCalledTimes(1));
    expect(router.back).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Aggiungi barbiere' }));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    // Una sola riga e una sola foto caricata; il secondo invio manda solo i servizi.
    expect(finto.chiamate.filter((c) => c.metodo === 'insert')).toHaveLength(1);
    expect(finto.chiamate.filter((c) => c.metodo === 'update')).toHaveLength(0);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(servizi).toHaveBeenCalledTimes(2);
    expect(servizi.mock.calls[1]?.[0]).toMatchObject({
      barbiere: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    });
    expect(finto.chiamate.some((c) => c.tabella === 'storage:remove')).toBe(false);
  });

  it('nuovo barbiere: ogni invio dello stesso modulo usa lo stesso id', async () => {
    const finto = backend({
      barbieri: () => ({ data: null, error: { message: 'TypeError: Network request failed' } }),
    });
    await apri(<NuovoBarbiere />);
    await fireEvent.changeText(await screen.findByLabelText('Nome'), 'Vincenzo V.');
    await fireEvent.press(screen.getByRole('button', { name: 'Aggiungi barbiere' }));
    const invii = () => finto.chiamate.filter((c) => c.metodo === 'insert');
    await waitFor(() => expect(invii()).toHaveLength(1));
    // La rete è tornata: si riprova.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Aggiungi barbiere' })).toBeEnabled(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Aggiungi barbiere' }));
    await waitFor(() => expect(invii()).toHaveLength(2));
    const id = (i: number) => (invii()[i]?.argomenti[0] as { id: string }).id;
    expect(id(0)).toBe(id(1));
  });

  it('su un telefono che non può scattare (Android 7–9) resta solo la galleria', async () => {
    jest.mocked(fotocameraDisponibile).mockReturnValue(false);
    backend();
    await apri(<NuovoBarbiere />);
    await screen.findByRole('button', { name: 'Scegli una foto dalla galleria' });
    expect(screen.queryByRole('button', { name: 'Scatta una foto con la fotocamera' })).toBeNull();
    jest.mocked(fotocameraDisponibile).mockReturnValue(true);
  });

  it('aprendo l’elenco toglie le foto che nessuno indica, una volta per sessione', async () => {
    const vecchia = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const remove = jest.fn(() => ({ data: [{ name: 'barbieri/orfana.webp' }], error: null }));
    jest.mocked(supabase).mockReturnValue(
      clientFinto({
        servizi: { data: righeServizi, error: null },
        barbieri: { data: righeBarbieri, error: null },
        'storage:list': {
          data: [
            { name: 'luigi.webp', id: 'f1', created_at: vecchia },
            { name: 'orfana.webp', id: 'f2', created_at: vecchia },
          ],
          error: null,
        },
        'storage:remove': remove,
      }).client,
    );
    await apri(<BarbieriSalone />);
    await screen.findByTestId('barbiere-b1');
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
    // Riaprire l'elenco nella stessa sessione non pulisce di nuovo.
    await screen.unmount();
    await apri(<BarbieriSalone />);
    await screen.findByTestId('barbiere-b1');
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove.mock.calls[0]).toEqual([
      expect.objectContaining({
        valori: { bucket: 'salone-pubblico', argomenti: [['barbieri/orfana.webp']] },
      }),
    ]);
  });

  it('senza rete: "Salva" spento, niente parte', async () => {
    const finto = backend();
    await apri(<BarbiereDelSalone />);
    await screen.findByDisplayValue('Luigi G.');
    await act(async () => segnaEsitoLettura({ message: 'TypeError: Network request failed' }));
    expect(
      screen.getAllByText(/Senza rete i barbieri si possono solo guardare/).length,
    ).toBeGreaterThan(0);
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(finto.chiamate.some((c) => c.metodo === 'update')).toBe(false);
  });

  it('barbiere che non c’è: "Barbiere non trovato" e torna all’elenco', async () => {
    mockParametri.id = 'b99';
    backend();
    await apri(<BarbiereDelSalone />);
    expect(await screen.findByTestId('barbiere-non-trovato')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Torna ai barbieri' }));
    expect(router.replace).toHaveBeenCalledWith('/salone/barbieri');
  });
});
