// I prodotti della vetrina dal gestionale con il router e il database finti: griglia, prodotto nuovo,
// scelta tra quantità e pezzo, prezzi, cambio della foto, ordine, cancellazione, rete, deviato.
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { clientFinto, type Esito, type Richiesta } from '@/aiuti-test/client-supabase-finto';
import ProdottoInVetrina from '@/app/(gestionale)/salone/vetrina/[id]';
import VetrinaDelSalone from '@/app/(gestionale)/salone/vetrina/index';
import NuovoProdotto from '@/app/(gestionale)/salone/vetrina/nuovo';
import OrdineDellaVetrina from '@/app/(gestionale)/salone/vetrina/ordine';
import { creaClientDati } from '@/lib/dati/client';
import { azzeraStatoRete, segnaEsitoLettura } from '@/lib/gestionale';
import { scegliFoto } from '@/lib/gestionale/foto';
import { vociSalone } from '@/lib/navigazione/voci-salone';
import { useRuolo, type StatoRuolo } from '@/lib/ruolo';
import { supabase } from '@/lib/supabase';

const mockNavigazione = { isFocused: jest.fn(() => true) };
const mockParametri = { id: 'p1' };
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
jest.mock('@/lib/gestionale/foto', () => ({
  misuraFotoProdotto: { quadrata: true, massimo: 1440, minimo: 480 },
  scegliFoto: jest.fn(),
  fotocameraDisponibile: jest.fn(() => true),
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => `0000000${++mockN}-0000-4000-8000-000000000000`,
}));

const riga = (altro: Record<string, unknown> = {}) => ({
  id: 'p1',
  foto: 'prodotti/a.webp',
  larghezza: 900,
  altezza: 900,
  nome: 'Cera opaca',
  descrizione: 'Tenuta forte',
  prezzo_centesimi: 1400,
  quantita: 100,
  unita: 'ml',
  categoria_id: 'r1',
  categoria: 'Capelli',
  visibile: true,
  ordine: 1,
  versione: 'v1',
  ...altro,
});
const reparto = (id: string, nome: string, attiva = true) => ({
  id,
  nome,
  attiva,
  versione: 'v',
  usata: 0,
});
const tre = () => [
  riga(),
  riga({ id: 'p2', nome: 'Pettine', prezzo_centesimi: 550, unita: 'pezzo', quantita: null }),
  riga({ id: 'p3', nome: 'Olio', visibile: false }),
];

type Risposte = {
  vetrina?: () => Esito;
  salva?: (r: Richiesta) => Esito | undefined;
  ordina?: () => Esito;
  reparti?: unknown[];
};

function backend({ vetrina, salva, ordina, reparti }: Risposte = {}) {
  const finto = clientFinto({
    'rpc:salone_vetrina': () =>
      vetrina?.() ?? { data: { prodotti: tre(), orfani: [] }, error: null },
    'rpc:salone_categorie': {
      data: {
        vetrina: reparti ?? [reparto('r1', 'Capelli'), reparto('r2', 'Spento', false)],
      },
      error: null,
    },
    'rpc:salva_prodotto': (r: Richiesta) =>
      salva?.(r) ?? {
        data: {
          ...riga({ ...r.valori, id: 'nuovo', categoria_id: r.valori?.categoria }),
          // Come il database: gli spazi ai lati non restano.
          nome: String(r.valori?.nome).trim(),
          versione: 'v2',
          file_da_togliere: r.valori?.prodotto ? 'prodotti/a.webp' : null,
        },
        error: null,
      },
    'rpc:togli_prodotto': { data: { file: ['prodotti/a.webp'] }, error: null },
    'rpc:ordina_prodotti': () => ordina?.() ?? { data: null, error: null },
    'storage:upload': { data: {}, error: null },
    'storage:remove': { data: [], error: null },
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
  const mandate = (tabella: string) =>
    finto.chiamate.filter((c) => c.tabella === tabella).map((c) => c.argomenti);
  return { mandate, salvati: () => mandate('rpc:salva_prodotto').map((a) => a[0]) };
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
  return render(
    <GestureHandlerRootView>
      <QueryClientProvider client={client}>{schermata}</QueryClientProvider>
    </GestureHandlerRootView>,
  );
}

const tocca = async (testID: string) => fireEvent.press(await screen.findByTestId(testID));
const scrivi = async (etichetta: string, testo: string) => {
  const campo = screen.getByLabelText(etichetta);
  await fireEvent.changeText(campo, testo);
  await fireEvent(campo, 'blur');
};
const pulsante = () => screen.getByTestId('salva-prodotto');

beforeEach(() => {
  jest.clearAllMocks();
  mockN = 0;
  azzeraStatoRete();
  proprietario();
  mockParametri.id = 'p1';
  jest.spyOn(global, 'fetch').mockResolvedValue({
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
  } as unknown as Response);
  jest.mocked(scegliFoto).mockResolvedValue({
    tipo: 'foto',
    foto: { uri: 'file:///cera.webp', formato: 'webp', larghezza: 900, altezza: 900 },
  });
});

describe('griglia', () => {
  it('la riga di Salone è accesa solo per il proprietario; il barbiere viene deviato', async () => {
    const rotta = (si: boolean) =>
      vociSalone({ proprietario: si, barbiereId: 'b2' })
        .flatMap((g) => g.voci)
        .find((v) => v.chiave === 'vetrina')?.rotta;
    expect(rotta(true)).toBe('/salone/vetrina');
    expect(rotta(false)).toBeUndefined();
    proprietario(false);
    const { mandate } = backend();
    await apri(<VetrinaDelSalone />);
    expect(screen.getByText(/deviato a/)).toBeOnTheScreen();
    expect(mandate('rpc:salone_vetrina')).toHaveLength(0);
  });

  it('nell’ordine della vetrina, con nome, prezzo e reparto a voce', async () => {
    backend();
    await apri(<VetrinaDelSalone />);
    expect(await screen.findByText('3 prodotti')).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: /^Cera opaca, 14\s€, Capelli$/ })).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: /^Olio.*nascosto$/ })).toBeOnTheScreen();
    await tocca('tessera-aggiungi');
    expect(router.push).toHaveBeenCalledWith('/salone/vetrina/nuovo');
    await tocca('apri-ordine');
    expect(router.push).toHaveBeenCalledWith('/salone/vetrina/ordine');
  });

  it('vuota: lo dice, e non c’è un ordine da cambiare', async () => {
    backend({ vetrina: () => ({ data: { prodotti: [], orfani: [] }, error: null }) });
    await apri(<VetrinaDelSalone />);
    expect(await screen.findByText(/Ancora nessun prodotto/)).toBeOnTheScreen();
    expect(screen.queryByTestId('apri-ordine')).toBeNull();
    expect(screen.getByTestId('apri-reparti')).toBeOnTheScreen();
  });
});

describe('prodotto nuovo', () => {
  it('il pulsante dice che cosa manca; senza quantità né pezzo non si salva', async () => {
    const { mandate, salvati } = backend();
    await apri(<NuovoProdotto />);
    await screen.findByTestId('salva-prodotto');
    const manca = (testo: string) => {
      expect(pulsante()).toHaveTextContent(testo);
      expect(pulsante()).toBeDisabled();
    };
    manca('Metti in vetrina');
    await tocca('scegli-foto');
    // La foto parte subito: non c'è un permesso da chiedere.
    await waitFor(() => expect(mandate('storage:upload')).toHaveLength(1));
    manca('Scrivi il nome');
    await scrivi('Nome', ' Cera ');
    manca('Scrivi il prezzo');
    await scrivi('Prezzo', '9,90');
    manca('Scegli come si vende');
    await tocca('scelta-g');
    manca('Scrivi quanto contiene');
    await scrivi('Quanti grammi contiene', '75');
    expect(screen.getByText(/I clienti vedono anche 132\s€\/kg/)).toBeOnTheScreen();
    manca('Scegli il reparto');
    expect(screen.queryByText('Spento')).toBeNull();
    await tocca('scelta-r1');
    expect(pulsante()).toHaveTextContent('Metti in vetrina');
    await fireEvent.press(pulsante());
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(salvati()).toHaveLength(1);
    expect(salvati()[0]).toMatchObject({
      prodotto: null,
      nome: ' Cera ',
      prezzo_centesimi: 990,
      quantita: 75,
      unita: 'g',
      categoria: 'r1',
      visibile: true,
    });
  });

  it('a pezzo la quantità non c’è, nemmeno se era già scritta', async () => {
    const { salvati } = backend();
    await apri(<NuovoProdotto />);
    await tocca('scegli-foto');
    await scrivi('Nome', 'Pettine');
    await scrivi('Prezzo', '5');
    await tocca('scelta-ml');
    await scrivi('Quanti millilitri contiene', '100');
    await tocca('scelta-pezzo');
    await tocca('scelta-r1');
    await fireEvent.press(pulsante());
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(salvati()[0]).toMatchObject({ unita: 'pezzo', quantita: null });
  });

  it.each([
    ['14', 1400],
    ['14,5', 1450],
    ['14.50', 1450],
    ['999,99', 99999],
    ['0', /sopra lo zero/],
    ['1.400,00', /troppo alto/],
    ['', /^Scrivi il prezzo\.$/],
    ['gratis', /Scrivi solo il numero/],
  ])('prezzo "%s"', async (scritto, atteso) => {
    backend();
    await apri(<NuovoProdotto />);
    await screen.findByTestId('salva-prodotto');
    await tocca('scegli-foto');
    await scrivi('Nome', 'Cera');
    await scrivi('Prezzo', scritto);
    if (typeof atteso === 'number') {
      expect(pulsante()).toHaveTextContent('Scegli come si vende');
    } else {
      expect(screen.getByText(atteso, { exact: false })).toBeOnTheScreen();
      expect(pulsante()).toHaveTextContent('Scrivi il prezzo');
    }
  });

  it('senza reparti si può andare a farne uno senza perdere quello che si è scritto', async () => {
    backend({ reparti: [] });
    await apri(<NuovoProdotto />);
    await tocca('apri-reparti');
    expect(router.push).toHaveBeenCalledWith('/salone/vetrina/reparti');
  });

  it('uscendo a metà il file si cancella', async () => {
    const { mandate } = backend();
    const { unmount } = await apri(<NuovoProdotto />);
    await tocca('scegli-foto');
    await screen.findByText('Foto pronta.');
    await unmount();
    expect(mandate('storage:remove')).toHaveLength(1);
  });
});

describe('prodotto in vetrina', () => {
  it('un’altra foto: sale quella nuova e la vecchia si cancella', async () => {
    const { mandate, salvati } = backend();
    await apri(<ProdottoInVetrina />);
    await screen.findByText('Cera opaca.');
    expect(screen.getByLabelText('Nome')).toHaveProp('value', 'Cera opaca');
    expect(screen.getByLabelText('Quanti millilitri contiene')).toHaveProp('value', '100');
    await tocca('scegli-foto');
    await screen.findByText('Foto pronta.');
    await fireEvent.press(pulsante());
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(salvati()[0]).toMatchObject({ prodotto: 'p1', versione: 'v1' });
    expect(salvati()[0]).not.toMatchObject({ foto: 'prodotti/a.webp' });
    expect(mandate('storage:remove').map((a) => a[1])).toEqual([['prodotti/a.webp']]);
  });

  it('cambiato da un altro telefono: si vedono i valori nuovi', async () => {
    let versione = 'v1';
    backend({
      vetrina: () => ({
        data: { prodotti: [riga({ versione, prezzo_centesimi: versione === 'v1' ? 1400 : 1650 })] },
        error: null,
      }),
      salva: () => {
        versione = 'v2';
        return rifiuto('contenuto_cambiato');
      },
    });
    await apri(<ProdottoInVetrina />);
    await screen.findByText('Cera opaca.');
    await fireEvent.press(pulsante());
    expect(await screen.findByText(/Qualcuno l’ha cambiato intanto/)).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByLabelText('Prezzo')).toHaveProp('value', '16,50'));
  });

  it('un rifiuto del database va sotto il suo campo', async () => {
    backend({ salva: () => rifiuto('descrizione_non_valida') });
    await apri(<ProdottoInVetrina />);
    await screen.findByText('Cera opaca.');
    await fireEvent.press(pulsante());
    expect(await screen.findByText(/al massimo di 140 caratteri/)).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('si toglie in due tocchi, con il suo file', async () => {
    const { mandate } = backend();
    await apri(<ProdottoInVetrina />);
    await tocca('togli-prodotto');
    expect(mandate('rpc:togli_prodotto')).toHaveLength(0);
    await tocca('conferma-togli');
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(mandate('storage:remove')[0]?.[1]).toEqual(['prodotti/a.webp']);
    // La pagina sta ancora scorrendo via: il prodotto non c'è più ma non si dice "non trovato".
    expect(screen.queryByTestId('prodotto-non-trovato')).toBeNull();
  });

  it('un id inventato lo dice', async () => {
    mockParametri.id = 'inventato';
    backend();
    await apri(<ProdottoInVetrina />);
    expect(await screen.findByTestId('prodotto-non-trovato')).toBeOnTheScreen();
  });

  it('senza rete si guarda e basta', async () => {
    backend();
    await apri(<ProdottoInVetrina />);
    await screen.findByText('Cera opaca.');
    await act(async () => segnaEsitoLettura(new TypeError('Failed to fetch')));
    expect(pulsante()).toBeDisabled();
    expect(screen.getByTestId('togli-prodotto')).toBeDisabled();
    expect(screen.getByText(/Senza rete si può solo guardare/)).toBeOnTheScreen();
  });
});

describe('ordine', () => {
  const inFila = () => screen.getAllByTestId(/^riga-p/).map((r) => r.props.testID as string);
  const giu = async (nome: string) =>
    fireEvent(await screen.findByLabelText(`Sposta ${nome}`), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });

  it('si salva tutto intero, anche i nascosti', async () => {
    const { mandate } = backend();
    await apri(<OrdineDellaVetrina />);
    await giu('Cera opaca');
    expect(mandate('rpc:ordina_prodotti')).toEqual([[{ ids: ['p2', 'p1', 'p3'] }]]);
  });

  it('un prodotto appena aggiunto da un altro: rifiutato, si rilegge e lo dice', async () => {
    let prodotti = tre();
    const { mandate } = backend({
      vetrina: () => ({ data: { prodotti }, error: null }),
      ordina: () => {
        prodotti = [...tre(), riga({ id: 'p4', nome: 'Balsamo' })];
        return rifiuto('elenco_cambiato');
      },
    });
    await apri(<OrdineDellaVetrina />);
    await giu('Cera opaca');
    expect(await screen.findByText(/L’elenco è cambiato intanto/)).toBeOnTheScreen();
    await waitFor(() => expect(inFila()).toEqual(['riga-p1', 'riga-p2', 'riga-p3', 'riga-p4']));
    expect(mandate('rpc:ordina_prodotti')).toHaveLength(1);
  });
});
