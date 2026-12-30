// Foto dei lavori dal gestionale con il router e il database finti: griglia, permesso prima del
// caricamento, pubblicazione, doppio tocco, rete persa, modifica, cancellazione, indirizzi, deviato.
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { clientFinto, type Esito, type Richiesta } from '@/aiuti-test/client-supabase-finto';
import FotoDelLavoro from '@/app/(gestionale)/salone/foto/[id]';
import FotoDeiLavori from '@/app/(gestionale)/salone/foto/index';
import NuovaFoto from '@/app/(gestionale)/salone/foto/nuova';
import { creaClientDati } from '@/lib/dati/client';
import { azzeraStatoRete, segnaEsitoLettura } from '@/lib/gestionale';
import { scegliFoto } from '@/lib/gestionale/foto';
import { vociSalone } from '@/lib/navigazione/voci-salone';
import { useRuolo, type StatoRuolo } from '@/lib/ruolo';
import { supabase } from '@/lib/supabase';

const mockNavigazione = { isFocused: jest.fn(() => true) };
const mockParametri = { id: 'l1' };
let mockN = 0;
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
jest.mock('@/lib/gestionale/foto', () => ({
  misuraFotoLavoro: { quadrata: false, massimo: 1440, minimo: 480 },
  scegliFoto: jest.fn(),
  fotocameraDisponibile: jest.fn(() => true),
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => `0000000${++mockN}-0000-4000-8000-000000000000`,
}));

const riga = (altro: Record<string, unknown> = {}) => ({
  id: 'l1',
  tipo: 'foto',
  file: 'lavori/a.webp',
  copertina: null,
  larghezza: 1080,
  altezza: 1440,
  categoria_id: 'c1',
  categoria: 'Sfumature',
  barbiere_id: 'b1',
  barbiere: 'Andrea',
  persona: 'consenso',
  consenso_il: '2026-12-12T10:00:00Z',
  consenso_da: 'Luigi',
  visibile: true,
  creato_il: '2026-12-12T10:00:00Z',
  versione: 'v1',
  ...altro,
});
const categoria = (id: string, nome: string, attiva = true) => ({
  id,
  nome,
  attiva,
  versione: 'v',
  usata: 0,
});

type Risposte = {
  lavori?: (r: Richiesta) => Esito;
  salva?: jest.Mock;
  upload?: jest.Mock;
  remove?: () => unknown;
};

function backend({ lavori, salva, upload, remove }: Risposte = {}) {
  const finto = clientFinto({
    'rpc:salone_lavori': (r: Richiesta) =>
      lavori?.(r) ?? {
        data: {
          lavori: [riga(), riga({ id: 'l2', barbiere: null, visibile: false })],
          dopo: null,
          totale: 2,
          orfani: [],
        },
        error: null,
      },
    'rpc:salone_categorie': {
      data: {
        lavori: [
          categoria('c1', 'Sfumature'),
          categoria('c2', 'Barba'),
          categoria('c3', 'Spenta', false),
        ],
      },
      error: null,
    },
    servizi: { data: [], error: null },
    barbieri: {
      data: [
        { id: 'b1', nome: 'Andrea', foto_percorso: null, attivo: true, ordine: 1 },
        { id: 'b2', nome: 'Dario', foto_percorso: null, attivo: false, ordine: 2 },
      ],
      error: null,
    },
    'rpc:salva_lavoro': (r: Richiesta) =>
      (salva?.(r.valori) as Esito) ?? {
        data: riga({
          id: 'nuovo',
          file: r.valori?.file,
          persona: r.valori?.persona,
          categoria_id: r.valori?.categoria,
          barbiere_id: r.valori?.barbiere,
          visibile: r.valori?.visibile,
        }),
        error: null,
      },
    'rpc:togli_lavoro': { data: { file: ['lavori/a.webp'] }, error: null },
    'storage:upload': () => (upload?.() as Esito) ?? { data: {}, error: null },
    'storage:remove': () => (remove?.() as Esito) ?? { data: [], error: null },
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
  const quante = (tabella: string) => finto.chiamate.filter((c) => c.tabella === tabella);
  return { ...finto, quante };
}

const rifiuto = (hint: string): Esito => ({
  data: null,
  error: { code: 'P0001', hint, message: hint },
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
  return render(<QueryClientProvider client={client}>{schermata}</QueryClientProvider>);
}

const tocca = async (testID: string) => fireEvent.press(await screen.findByTestId(testID));
const pulsante = () => screen.getByTestId('salva-lavoro');

beforeEach(() => {
  jest.clearAllMocks();
  mockN = 0;
  azzeraStatoRete();
  proprietario();
  mockParametri.id = 'l1';
  jest.spyOn(global, 'fetch').mockResolvedValue({
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
  } as unknown as Response);
  jest.mocked(scegliFoto).mockResolvedValue({
    tipo: 'foto',
    foto: { uri: 'file:///taglio.webp', formato: 'webp', larghezza: 1080, altezza: 1440 },
  });
});

describe('griglia', () => {
  it('la riga di Salone è accesa solo per il proprietario; il barbiere viene deviato', async () => {
    const rotta = (si: boolean) =>
      vociSalone({ proprietario: si, barbiereId: 'b2' })
        .flatMap((g) => g.voci)
        .find((v) => v.chiave === 'foto')?.rotta;
    expect(rotta(true)).toBe('/salone/foto');
    expect(rotta(false)).toBeUndefined();
    proprietario(false);
    const { quante } = backend();
    await apri(<FotoDeiLavori />);
    expect(screen.getByText(/deviato a/)).toBeOnTheScreen();
    expect(quante('rpc:salone_lavori')).toHaveLength(0);
  });

  it('"Aggiungi" per prima, poi le foto con chi, cosa, quando e se è nascosta', async () => {
    backend();
    await apri(<FotoDeiLavori />);
    expect(await screen.findByText('2 foto')).toBeOnTheScreen();
    expect(
      screen.getByRole('link', { name: 'Sfumature, Andrea, 12 dicembre 2026' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('link', { name: 'Sfumature, 12 dicembre 2026, nascosto' }),
    ).toBeOnTheScreen();
    await tocca('tessera-aggiungi');
    expect(router.push).toHaveBeenCalledWith('/salone/foto/nuova');
    await tocca('lavoro-l2');
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/salone/foto/[id]',
      params: { id: 'l2' },
    });
  });

  it('vuota lo dice, in errore offre "Riprova"', async () => {
    let esito = rifiuto('strano');
    backend({ lavori: () => esito });
    await apri(<FotoDeiLavori />);
    expect(await screen.findByTestId('errore-lavori')).toBeOnTheScreen();
    esito = { data: { lavori: [], dopo: null, totale: 0, orfani: [] }, error: null };
    await fireEvent.press(screen.getByRole('button', { name: /Riprova/ }));
    expect(await screen.findByText(/Ancora nessuna foto/)).toBeOnTheScreen();
    expect(screen.getByTestId('tessera-aggiungi')).toBeOnTheScreen();
  });
});

describe('foto nuova', () => {
  it('niente parte prima della risposta sulla persona, e il pulsante dice che cosa manca', async () => {
    let finisci: (e: Esito) => void = () => undefined;
    const { quante } = backend({
      salva: jest.fn(() => new Promise<Esito>((ok) => (finisci = ok))),
    });
    await apri(<NuovaFoto />);
    await screen.findByTestId('salva-lavoro');
    expect(pulsante()).toHaveTextContent('Pubblica');
    expect(pulsante()).toBeDisabled();
    await tocca('scegli-foto');
    await waitFor(() => expect(pulsante()).toHaveTextContent('Rispondi sulla persona'));
    expect(screen.getByTestId('persona-nessuno')).not.toBeChecked();
    expect(screen.getByTestId('persona-consenso')).not.toBeChecked();
    expect(quante('storage:upload')).toHaveLength(0);
    await tocca('persona-consenso');
    expect(
      screen.getByText(/meno di 18 anni serve il sì di tutti e due i genitori/),
    ).toBeOnTheScreen();
    await waitFor(() => expect(quante('storage:upload')).toHaveLength(1));
    expect(pulsante()).toHaveTextContent('Scegli il tipo di taglio');
    // Una categoria spenta e un barbiere che non lavora più non si scelgono.
    expect(screen.queryByText('Spenta')).toBeNull();
    expect(screen.queryByText('Dario')).toBeNull();
    await tocca('scelta-c1');
    await tocca('scelta-b1');
    await fireEvent.press(pulsante());
    await fireEvent.press(pulsante());
    await act(async () => finisci({ data: riga({ file: 'lavori/x.webp' }), error: null }));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(quante('rpc:salva_lavoro')).toHaveLength(1);
    expect(quante('rpc:salva_lavoro')[0]?.argomenti[0]).toMatchObject({
      persona: 'consenso',
      categoria: 'c1',
      barbiere: 'b1',
      visibile: true,
    });
  });

  it('un’altra foto chiede di nuovo il permesso; uscire a metà cancella il file', async () => {
    const { quante } = backend();
    const { unmount } = await apri(<NuovaFoto />);
    await tocca('scegli-foto');
    await tocca('persona-nessuno');
    expect(await screen.findByText('Foto pronta.')).toBeOnTheScreen();
    await tocca('scegli-foto');
    await waitFor(() => expect(screen.getByTestId('persona-nessuno')).not.toBeChecked());
    expect(quante('storage:remove')).toHaveLength(1);
    expect(quante('storage:upload')).toHaveLength(1);
    await tocca('persona-nessuno');
    await screen.findByText('Foto pronta.');
    await unmount();
    expect(quante('storage:remove')).toHaveLength(2);
  });

  it('una foto nuova nascosta si salva, e non dice che era già uscita', async () => {
    backend();
    await apri(<NuovaFoto />);
    await tocca('scegli-foto');
    await tocca('persona-nessuno');
    await tocca('scelta-c1');
    expect(screen.getByText('Pubblica')).toBeOnTheScreen();
    await tocca('interruttore-visibile');
    expect(screen.getByText('Salva')).toBeOnTheScreen();
    expect(screen.getByText(/Per ora la vedi solo nel gestionale/)).toBeOnTheScreen();
    expect(screen.queryByText(/ha già il suo indirizzo/)).toBeNull();
  });

  it('la foto non sale: "Pubblica" la rimanda', async () => {
    const upload = jest
      .fn()
      .mockReturnValueOnce({ data: null, error: { message: 'Failed to fetch' } });
    const { quante } = backend({ upload });
    await apri(<NuovaFoto />);
    await tocca('scegli-foto');
    await tocca('persona-nessuno');
    expect(await screen.findByText(/La foto non è partita/)).toBeOnTheScreen();
    await tocca('scelta-c2');
    await fireEvent.press(pulsante());
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(quante('storage:upload')).toHaveLength(2);
  });

  it('esito perso: la foto non si cambia più e si riprova con la stessa richiesta', async () => {
    const salva = jest.fn(() => ({ data: null, error: { message: 'strano', code: 'XX000' } }));
    const { quante } = backend({ salva });
    await apri(<NuovaFoto />);
    await tocca('scegli-foto');
    await tocca('persona-nessuno');
    await tocca('scelta-c1');
    await screen.findByText('Foto pronta.');
    await fireEvent.press(pulsante());
    expect(
      await screen.findByText(/non viene fatto due volte/, {}, { timeout: 5000 }),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('scegli-foto')).toBeNull();
    salva.mockReturnValue(undefined as never);
    await fireEvent.press(pulsante());
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    const richieste = quante('rpc:salva_lavoro').map(
      (c) => (c.argomenti[0] as { richiesta: string }).richiesta,
    );
    expect(new Set(richieste).size).toBe(1);
    expect(quante('storage:upload')).toHaveLength(1);
  });

  it('foto piccola o illeggibile, permesso negato, rifiuto del server: ognuno al suo posto', async () => {
    backend({ salva: jest.fn(() => rifiuto('barbiere_non_valido')) });
    await apri(<NuovaFoto />);
    jest.mocked(scegliFoto).mockResolvedValueOnce({ tipo: 'troppo_piccola' });
    await tocca('scegli-foto');
    expect(await screen.findByText(/troppo piccola/)).toBeOnTheScreen();
    jest.mocked(scegliFoto).mockResolvedValueOnce({ tipo: 'permesso', perSempre: true });
    await tocca('scatta-foto');
    expect(await screen.findByTestId('apri-impostazioni')).toBeOnTheScreen();
    await tocca('scegli-foto');
    await tocca('persona-nessuno');
    await tocca('scelta-c1');
    await fireEvent.press(pulsante());
    expect(await screen.findByText(/non lavora più in salone/)).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('senza rete non si sceglie e non si pubblica', async () => {
    backend();
    await apri(<NuovaFoto />);
    await screen.findByTestId('salva-lavoro');
    await act(async () => segnaEsitoLettura(new TypeError('Failed to fetch')));
    expect(screen.getByTestId('scegli-foto')).toBeDisabled();
    expect(screen.getByText(/Senza rete si può solo guardare/)).toBeOnTheScreen();
  });
});

describe('foto pubblicata', () => {
  it('si vede chi ha segnato il permesso; si cambia tutto tranne la foto', async () => {
    const { quante } = backend();
    await apri(<FotoDelLavoro />);
    expect(
      await screen.findByText('Permesso segnato il 12 dicembre 2026 da Luigi.'),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('scegli-foto')).toBeNull();
    await fireEvent.press(screen.getByRole('switch'));
    expect(screen.getByText(/Se una persona non vuole più esserci, toglila/)).toBeOnTheScreen();
    await tocca('scelta-nessuna');
    await fireEvent.press(pulsante());
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(quante('rpc:salva_lavoro')[0]?.argomenti[0]).toMatchObject({
      lavoro: 'l1',
      file: 'lavori/a.webp',
      barbiere: null,
      visibile: false,
      versione: 'v1',
    });
    expect(quante('storage:upload')).toHaveLength(0);
  });

  it('cambiata da un altro telefono: si vedono i valori nuovi, con l’avviso', async () => {
    let versione = 'v1';
    backend({
      lavori: () => ({
        data: {
          lavori: [riga({ versione, categoria_id: versione === 'v1' ? 'c1' : 'c2' })],
          dopo: null,
          totale: 1,
        },
        error: null,
      }),
      salva: jest.fn(() => {
        versione = 'v2';
        return rifiuto('contenuto_cambiato');
      }),
    });
    await apri(<FotoDelLavoro />);
    await screen.findByTestId('salva-lavoro');
    await fireEvent.press(pulsante());
    expect(await screen.findByText(/Qualcuno l’ha cambiato intanto/)).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByTestId('scelta-c2')).toBeChecked());
  });

  it('si toglie in due tocchi, con il suo file', async () => {
    const { quante } = backend();
    await apri(<FotoDelLavoro />);
    await tocca('togli-lavoro');
    expect(quante('rpc:togli_lavoro')).toHaveLength(0);
    await tocca('conferma-togli');
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(quante('storage:remove')[0]?.argomenti[1]).toEqual(['lavori/a.webp']);
  });

  it('tolta: mentre la pagina si chiude non dice "non trovata" e non legge le altre pagine', async () => {
    const { quante } = backend({
      lavori: () => ({ data: { lavori: [riga()], dopo: { id: 'l1' }, totale: 30 }, error: null }),
    });
    await apri(<FotoDelLavoro />);
    await tocca('togli-lavoro');
    const lette = quante('rpc:salone_lavori').length;
    await tocca('conferma-togli');
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('lavoro-non-trovato')).toBeNull();
    expect(quante('rpc:salone_lavori')).toHaveLength(lette);
  });

  it('se il file non si cancella lo dice, e si riprova solo con il file', async () => {
    let funziona = false;
    const { quante } = backend({
      remove: () =>
        funziona ? { data: [], error: null } : { data: null, error: new Error('storage fermo') },
    });
    await apri(<FotoDelLavoro />);
    await tocca('togli-lavoro');
    await tocca('conferma-togli');
    expect(await screen.findByTestId('file-rimasto')).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
    await tocca('cancella-file-rimasto');
    await waitFor(() => expect(quante('storage:remove')).toHaveLength(4));
    expect(await screen.findByText(/Il file non si è ancora cancellato/)).toBeOnTheScreen();
    funziona = true;
    await tocca('cancella-file-rimasto');
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(quante('rpc:togli_lavoro')).toHaveLength(1);
  });

  it('aperta da un indirizzo la cerca nelle pagine dopo; se non c’è lo dice', async () => {
    const lavori = (r: Richiesta): Esito => ({
      data: r.valori?.dopo
        ? { lavori: [riga({ id: 'lontano' })], dopo: null, totale: 2 }
        : { lavori: [riga()], dopo: { id: 'l1' }, totale: 2 },
      error: null,
    });
    backend({ lavori });
    mockParametri.id = 'lontano';
    const { unmount } = await apri(<FotoDelLavoro />);
    expect(await screen.findByTestId('salva-lavoro')).toBeOnTheScreen();
    await unmount();
    mockParametri.id = 'inventato';
    await apri(<FotoDelLavoro />);
    expect(await screen.findByTestId('lavoro-non-trovato')).toBeOnTheScreen();
  });
});
