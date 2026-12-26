// Tipi di taglio dal gestionale (la stessa schermata dei reparti) con il database finto: elenco,
// aggiunta, nome doppio, spegnere, eliminare, ordine, un altro telefono, rete, barbiere deviato.
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { clientFinto, type Esito, type Richiesta } from '@/aiuti-test/client-supabase-finto';
import TipiDiTaglio from '@/app/(gestionale)/salone/foto/tipi';
import { ElencoCategorie } from '@/components/contenuti/elenco-categorie';
import { creaClientDati } from '@/lib/dati/client';
import {
  azzeraStatoRete,
  nomeCategoriaValido,
  segnaEsitoLettura,
  testoUso,
} from '@/lib/gestionale';
import { useRuolo, type StatoRuolo } from '@/lib/ruolo';
import { supabase } from '@/lib/supabase';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  Redirect: ({ href }: { href: string }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text>{`deviato a ${href}`}</Text>;
  },
  useNavigation: () => ({ isFocused: () => true }),
  useLocalSearchParams: () => ({}),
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

type Voce = { id: string; nome: string; attiva: boolean; versione: string; usata: number };
const voce = (id: string, nome: string, altro: Partial<Voce> = {}): Voce => ({
  id,
  nome,
  attiva: true,
  versione: 'v1',
  usata: 0,
  ...altro,
});

const rifiuto = (hint: string): Esito => ({
  data: null,
  error: { code: 'P0001', hint, message: hint },
});

/** Un database che tiene davvero l'elenco: quello che si rilegge è quello che si è scritto. */
function backend(voci: Voce[], risposte: Record<string, (r: Richiesta) => Esito | undefined> = {}) {
  const stato = { voci, leggi: undefined as Esito | undefined };
  const fatto: Esito = { data: null, error: null };
  const finto = clientFinto({
    'rpc:salone_categorie': () =>
      stato.leggi ?? {
        data: { lavori: stato.voci, vetrina: [voce('r1', 'Capelli', { usata: 1 })] },
        error: null,
      },
    'rpc:salva_categoria': (r: Richiesta) => {
      const no = risposte.salva?.(r);
      if (no) return no;
      const v = r.valori as { categoria: string | null; nome: string; attiva: boolean };
      stato.voci = v.categoria
        ? stato.voci.map((x) =>
            x.id === v.categoria ? { ...x, nome: v.nome, attiva: v.attiva, versione: 'v2' } : x,
          )
        : [...stato.voci, voce('nuova', v.nome)];
      return fatto;
    },
    'rpc:togli_categoria': (r: Richiesta) => {
      const no = risposte.togli?.(r);
      if (no) return no;
      stato.voci = stato.voci.filter((x) => x.id !== r.valori?.categoria);
      return fatto;
    },
    'rpc:ordina_categorie': (r: Richiesta) => {
      const no = risposte.ordina?.(r);
      if (no) return no;
      const ids = r.valori?.ids as string[];
      stato.voci = ids.flatMap((id) => stato.voci.filter((x) => x.id === id));
      return fatto;
    },
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
  const mandate = (nome: string) =>
    finto.chiamate.filter((c) => c.tabella === `rpc:${nome}`).map((c) => c.argomenti[0]);
  return { stato, mandate };
}

const partenza = () => [
  voce('c1', 'Sfumature', { usata: 12 }),
  voce('c2', 'Barba'),
  voce('c3', 'Disegni', { attiva: false, usata: 3 }),
];

async function apri(schermata = <TipiDiTaglio />) {
  const client = creaClientDati();
  const predefinite = client.getDefaultOptions();
  client.setDefaultOptions({ ...predefinite, queries: { ...predefinite.queries, retry: false } });
  await render(
    <GestureHandlerRootView>
      <QueryClientProvider client={client}>{schermata}</QueryClientProvider>
    </GestureHandlerRootView>,
  );
}
const tocca = async (testID: string) => fireEvent.press(await screen.findByTestId(testID));
const scrivi = (testo: string) => fireEvent.changeText(screen.getByLabelText('Nome'), testo);
const chiuso = () => waitFor(() => expect(screen.queryByTestId('modulo-categoria')).toBeNull());

function proprietario(si = true) {
  jest.mocked(useRuolo).mockReturnValue({
    stato: 'staff',
    ruolo: { proprietario: si, barbiereId: si ? null : 'b2' },
  } as StatoRuolo);
}

beforeEach(() => {
  jest.clearAllMocks();
  azzeraStatoRete();
  proprietario();
});

describe('testi e limiti', () => {
  it('nome: da 2 a 30 caratteri senza contare gli spazi ai lati', () => {
    expect(nomeCategoriaValido(' a ')).toBe(false);
    expect(nomeCategoriaValido('ab')).toBe(true);
    expect(nomeCategoriaValido('a'.repeat(30))).toBe(true);
    expect(nomeCategoriaValido('a'.repeat(31))).toBe(false);
    expect(nomeCategoriaValido('   ')).toBe(false);
  });

  it('quante foto o prodotti, al singolare e a zero', () => {
    expect([0, 1, 12].map((n) => testoUso('lavori', n))).toEqual([
      'Nessuna foto',
      '1 foto',
      '12 foto',
    ]);
    expect([0, 1, 12].map((n) => testoUso('vetrina', n))).toEqual([
      'Nessun prodotto',
      '1 prodotto',
      '12 prodotti',
    ]);
  });
});

describe('elenco', () => {
  it('le voci con quante foto hanno, quelle spente dette anche a voce', async () => {
    backend(partenza());
    await apri();
    expect(await screen.findByRole('button', { name: 'Sfumature, 12 foto' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Barba, Nessuna foto' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Disegni, 3 foto, spento' })).toBeOnTheScreen();
  });

  it('per la vetrina parla di reparti e prodotti', async () => {
    backend(partenza());
    await apri(<ElencoCategorie ambito="vetrina" />);
    expect(await screen.findByRole('button', { name: 'Capelli, 1 prodotto' })).toBeOnTheScreen();
    expect(screen.getByText('Reparti.')).toBeOnTheScreen();
    expect(screen.queryByText('Sfumature')).toBeNull();
  });

  it('un barbiere viene deviato senza leggere niente', async () => {
    proprietario(false);
    const { mandate } = backend(partenza());
    await apri();
    expect(screen.getByText(/deviato a/)).toBeOnTheScreen();
    expect(mandate('salone_categorie')).toHaveLength(0);
  });

  it('errore con "Riprova", poi vuoto', async () => {
    const { stato } = backend([]);
    stato.leggi = rifiuto('strano');
    await apri();
    expect(await screen.findByTestId('errore-categorie')).toBeOnTheScreen();
    stato.leggi = undefined;
    await fireEvent.press(screen.getByRole('button', { name: /Riprova/ }));
    expect(await screen.findByTestId('categorie-vuoto')).toBeOnTheScreen();
  });
});

describe('aggiungere e cambiare', () => {
  it('una voce nuova: nome corto fermato in app, doppio tocco una volta sola', async () => {
    let finisci: (e: Esito) => void = () => undefined;
    const b = backend(partenza(), {
      salva: () => new Promise<Esito>((ok) => (finisci = ok)) as unknown as Esito,
    });
    const { mandate } = b;
    await apri();
    await tocca('aggiungi-categoria');
    await scrivi(' a ');
    await tocca('salva-categoria');
    expect(screen.getByText('Scrivi un nome da 2 a 30 caratteri.')).toBeOnTheScreen();
    expect(mandate('salva_categoria')).toHaveLength(0);
    await scrivi('  Colore ');
    await tocca('salva-categoria');
    await tocca('salva-categoria');
    b.stato.voci = [...partenza(), voce('c4', 'Colore')];
    await act(async () => finisci({ data: null, error: null }));
    await chiuso();
    expect(await screen.findByRole('button', { name: 'Colore, Nessuna foto' })).toBeOnTheScreen();
    expect(mandate('salva_categoria')).toEqual([
      { categoria: null, ambito: 'lavori', nome: 'Colore', attiva: true },
    ]);
  });

  it('nome doppio: resta aperto con l’errore sotto il campo', async () => {
    backend(partenza(), { salva: () => rifiuto('nome_doppio') });
    await apri();
    await tocca('aggiungi-categoria');
    await scrivi('barba');
    await tocca('salva-categoria');
    expect(await screen.findByText('C’è già una voce con questo nome.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Nome')).toHaveProp('value', 'barba');
  });

  it('risposta persa: non si ripete da sola e lo dice', async () => {
    const { mandate } = backend(partenza(), {
      salva: () => ({ data: null, error: { message: 'Failed to fetch' } }),
    });
    await apri();
    await tocca('aggiungi-categoria');
    await scrivi('Colore');
    await tocca('salva-categoria');
    expect(await screen.findByText(/La connessione si è interrotta/)).toBeOnTheScreen();
    expect(mandate('salva_categoria')).toHaveLength(1);
  });

  it('si spegne con la versione letta, dopo aver detto che cosa succede', async () => {
    const { mandate } = backend(partenza());
    await apri();
    await tocca('categoria-c1');
    await fireEvent.press(screen.getByRole('switch'));
    expect(screen.getByText(/non vedono più le sue foto/)).toBeOnTheScreen();
    await tocca('salva-categoria');
    await chiuso();
    expect(mandate('salva_categoria')).toEqual([
      { categoria: 'c1', ambito: 'lavori', nome: 'Sfumature', attiva: false, versione: 'v1' },
    ]);
    expect(
      await screen.findByRole('button', { name: 'Sfumature, 12 foto, spento' }),
    ).toBeOnTheScreen();
  });

  it('niente di cambiato: si chiude senza scrivere', async () => {
    const { mandate } = backend(partenza());
    await apri();
    await tocca('categoria-c1');
    await tocca('salva-categoria');
    await chiuso();
    expect(mandate('salva_categoria')).toHaveLength(0);
  });

  it('cambiata da un altro telefono: il pannello mostra i valori nuovi', async () => {
    const b = backend(partenza(), {
      salva: () => {
        b.stato.voci = [voce('c2', 'Barba e baffi', { versione: 'v9' })];
        return rifiuto('contenuto_cambiato');
      },
    });
    await apri();
    await tocca('categoria-c2');
    await scrivi('Barbe');
    await tocca('salva-categoria');
    expect(await screen.findByText(/Qualcuno l’ha cambiato intanto/)).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByLabelText('Nome')).toHaveProp('value', 'Barba e baffi'));
  });

  it('tolta da un altro telefono: il pannello si chiude e l’elenco lo dice', async () => {
    const b = backend(partenza(), {
      salva: () => {
        b.stato.voci = [voce('c1', 'Sfumature')];
        return rifiuto('non_trovato');
      },
    });
    await apri();
    await tocca('categoria-c2');
    await scrivi('Barbe');
    await tocca('salva-categoria');
    expect(await screen.findByText(/l’ha tolto qualcun altro/)).toBeOnTheScreen();
    await chiuso();
    expect(screen.queryByTestId('categoria-c2')).toBeNull();
  });
});

describe('eliminare', () => {
  it('solo una voce vuota; una con delle foto spiega come fare', async () => {
    const { mandate } = backend(partenza());
    await apri();
    await tocca('categoria-c1');
    expect(screen.queryByTestId('elimina-categoria')).toBeNull();
    expect(screen.getByTestId('categoria-piena')).toBeOnTheScreen();
    await tocca('categoria-c2');
    await tocca('elimina-categoria');
    await chiuso();
    expect(mandate('togli_categoria')).toEqual([{ categoria: 'c2' }]);
    expect(screen.queryByTestId('categoria-c2')).toBeNull();
  });

  it('usata intanto da un altro: lo dice e non offre più di eliminarla', async () => {
    const b = backend(partenza(), {
      togli: () => {
        b.stato.voci = [voce('c2', 'Barba', { usata: 1 })];
        return rifiuto('categoria_usata');
      },
    });
    await apri();
    await tocca('categoria-c2');
    await tocca('elimina-categoria');
    expect(await screen.findByText(/Intanto qualcuno l’ha usata/)).toBeOnTheScreen();
    await waitFor(() => expect(screen.queryByTestId('elimina-categoria')).toBeNull());
    expect(b.mandate('togli_categoria')).toHaveLength(1);
  });
});

describe('ordine', () => {
  const giu = async (maniglia: string) =>
    fireEvent(await screen.findByLabelText(maniglia), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });

  it('si vede subito e si salva tutto intero', async () => {
    const { mandate } = backend(partenza());
    await apri();
    await giu('Sposta Sfumature');
    await waitFor(() =>
      expect(mandate('ordina_categorie')).toEqual([{ ambito: 'lavori', ids: ['c2', 'c1', 'c3'] }]),
    );
  });

  it('elenco cambiato intanto: si rilegge e lo dice', async () => {
    const b = backend(partenza(), {
      ordina: () => {
        b.stato.voci = [...partenza(), voce('c4', 'Colore')];
        return rifiuto('elenco_cambiato');
      },
    });
    await apri();
    await giu('Sposta Sfumature');
    expect(await screen.findByText(/L’elenco è cambiato intanto/)).toBeOnTheScreen();
    expect(await screen.findByTestId('categoria-c4')).toBeOnTheScreen();
    expect(b.mandate('ordina_categorie')).toHaveLength(1);
  });
});

it('senza rete si guarda e basta', async () => {
  const { mandate } = backend(partenza());
  await apri();
  await screen.findByTestId('categoria-c1');
  await act(async () => segnaEsitoLettura(new TypeError('Failed to fetch')));
  expect(screen.getByTestId('aggiungi-categoria')).toBeDisabled();
  await tocca('categoria-c1');
  expect(screen.getByTestId('salva-categoria')).toBeDisabled();
  expect(mandate('salva_categoria')).toHaveLength(0);
});
