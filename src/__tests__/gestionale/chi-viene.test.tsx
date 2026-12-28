// "Chi viene?" del nuovo appuntamento: la ricerca aspetta 150 ms dopo l'ultima lettera, una
// lettera sola non cerca, la risposta vecchia non torna sopra quella nuova, nessun risultato, le
// lettere in oro, il nome nuovo con nome, cognome e telefono, "Cambia".
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState, type ReactNode } from 'react';
import { Dimensions } from 'react-native';

import { clientFinto, type Risposta } from '@/aiuti-test/client-supabase-finto';
import { ChiViene, type SceltaChi } from '@/components/agenda/chi-viene';
import { creaClientDati } from '@/lib/dati/client';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';
import { tema } from '@/theme';

jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));

const clienti: QueryClient[] = [];
let ricerche: string[] = [];

function riga(id: string, nome: string, cognome: string | null, extra = {}) {
  return {
    tipo: 'app',
    id,
    nome,
    cognome,
    telefono_finale: '000',
    tagli: 22,
    ultimo_appuntamento: null,
    ...extra,
  };
}

function prepara(risposta: (testo: string) => unknown[]) {
  const r: Risposta = ({ valori }) => {
    const testo = String((valori as { testo: string }).testo);
    ricerche.push(testo);
    return { data: risposta(testo), error: null };
  };
  const finto = clientFinto({ 'rpc:cerca_clienti': r });
  jest.mocked(supabase).mockReturnValue(finto.client);
}

let ultimaScelta: SceltaChi | null = null;
function Prova({ mostraErrori = false }: { mostraErrori?: boolean }) {
  const [scelta, setScelta] = useState<SceltaChi | null>(null);
  const cambia = (nuova: SceltaChi | null) => {
    ultimaScelta = nuova;
    setScelta(nuova);
  };
  return <ChiViene scelta={scelta} onCambia={cambia} mostraErrori={mostraErrori} />;
}

async function disegna(elemento: ReactNode) {
  const client = creaClientDati();
  const predefinite = client.getDefaultOptions();
  client.setDefaultOptions({ ...predefinite, queries: { ...predefinite.queries, retry: false } });
  clienti.push(client);
  await render(<QueryClientProvider client={client}>{elemento}</QueryClientProvider>);
}

async function scrivi(testo: string) {
  await fireEvent.changeText(screen.getByLabelText('Chi viene'), testo);
}

/** Solo il tempo, in un passo: per controllare l'attesa dopo l'ultima lettera. */
async function avanza(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function aspetta(ms = 1000) {
  // Due passi: nel primo scade l'attesa e la schermata chiede la ricerca, nel secondo arriva la
  // risposta (con le promesse) e si ridisegna.
  for (const passo of [ms, 50]) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(passo);
    });
  }
}

beforeEach(() => {
  jest.useFakeTimers();
  ricerche = [];
  ultimaScelta = null;
  jest.mocked(useSessione).mockReturnValue({ sessione: { user: { id: 'staff1' } } } as never);
});
afterEach(() => {
  for (const c of clienti.splice(0)) c.clear();
  jest.useRealTimers();
});

it('una lettera non cerca; dalla seconda cerca dopo 150 ms dall’ultima', async () => {
  prepara(() => [riga('c1', 'Franco', 'Delle Donne')]);
  await disegna(<Prova />);
  await scrivi('F');
  await aspetta();
  expect(ricerche).toEqual([]);
  await scrivi('Fr');
  await avanza(100);
  await scrivi('Fra');
  await avanza(100);
  expect(ricerche).toEqual([]);
  await avanza(100);
  expect(ricerche).toEqual(['Fra']);
  await aspetta();
  expect(screen.getByText('…000 · 22 tagli')).toBeOnTheScreen();
  // Le lettere cercate in oro, il resto no.
  expect(screen.getByText('Fra')).toHaveStyle({ color: tema.colori.oro });
  expect(screen.getByLabelText('Franco D., …000 · 22 tagli')).toBeOnTheScreen();
});

it('"Usa … come nome nuovo" sta sotto il campo, prima dei risultati: non si sposta quando cambiano', async () => {
  const persone = [riga('c1', 'Franco', 'Delle Donne'), riga('c2', 'Franca', 'Pace')];
  prepara(() => persone);
  await disegna(<Prova />);
  const ordine = () =>
    screen.getAllByRole('button').map((b) => String(b.props.accessibilityLabel).split(/[.,]/)[0]);
  await scrivi('Fr');
  expect(screen.getByLabelText('Ricerca in corso')).toBeOnTheScreen();
  expect(ordine()[0]).toBe('Usa «Fr» come nome nuovo');
  await aspetta();
  expect(ordine()).toEqual(['Usa «Fr» come nome nuovo', 'Franco D', 'Franca P']);
});

it('chi arriva al posto di un altro non si sceglie subito, chi resta al suo posto sì', async () => {
  const aldo = riga('c1', 'Aldo', 'Marra');
  const alba = riga('c2', 'Alba', 'Neri');
  const alda = riga('c3', 'Alda', 'Pace');
  let persone = [aldo, alda];
  prepara(() => persone);
  await disegna(<Prova />);
  await scrivi('Ald');
  await aspetta();
  await avanza(400);
  persone = [aldo, alba, alda];
  await scrivi('Al');
  await aspetta();
  const tocca = async (nome: RegExp) => {
    const r = screen.getByRole('button', { name: nome });
    await fireEvent(r, 'pressIn');
    await fireEvent.press(r);
  };
  await tocca(/^Alba N/);
  expect(ultimaScelta).toBeNull();
  await avanza(400);
  await tocca(/^Alba N/);
  expect(ultimaScelta).toMatchObject({ id: 'c2' });
  await fireEvent.press(screen.getByRole('button', { name: /Cambia cliente/ }));
});

it('chi non si è mosso si sceglie anche appena cambiata la lista', async () => {
  let persone = [riga('c1', 'Aldo', 'Marra')];
  prepara(() => persone);
  await disegna(<Prova />);
  await scrivi('Ald');
  await aspetta();
  await avanza(400);
  persone = [...persone, riga('c2', 'Alba', 'Neri')];
  await scrivi('Al');
  await aspetta();
  const primo = screen.getByRole('button', { name: /^Aldo M/ });
  await fireEvent(primo, 'pressIn');
  await fireEvent.press(primo);
  expect(ultimaScelta).toMatchObject({ id: 'c1' });
});

it('nessun risultato: lo dice, e propone il nome nuovo diviso in nome e cognome', async () => {
  prepara(() => []);
  await disegna(<Prova />);
  await scrivi('  Antonio   Ferrante ');
  await aspetta();
  expect(screen.getByText('Nessun cliente con questo nome.')).toBeOnTheScreen();
  await fireEvent.press(
    screen.getByRole('button', { name: /Usa «Antonio Ferrante» come nome nuovo/ }),
  );
  expect(ultimaScelta).toEqual({
    tipo: 'nuovo',
    campi: { nome: 'Antonio', cognome: 'Ferrante', telefono: '' },
  });
  expect(screen.getByLabelText('Nome')).toHaveDisplayValue('Antonio');
  expect(screen.getByLabelText('Cognome')).toHaveDisplayValue('Ferrante');
  // Un telefono sbagliato si segnala dopo aver lasciato il campo.
  await fireEvent.changeText(screen.getByLabelText('Telefono, se lo hai'), '12');
  await fireEvent(screen.getByLabelText('Telefono, se lo hai'), 'blur');
  expect(screen.getByText(/Scrivi un numero valido/)).toBeOnTheScreen();
  // "Cambia" torna alla ricerca.
  await fireEvent.press(screen.getByRole('button', { name: /Cambia cliente/ }));
  expect(ultimaScelta).toBeNull();
  expect(screen.getByLabelText('Chi viene')).toBeOnTheScreen();
});

it('con mostraErrori il nome vuoto si segnala subito', async () => {
  prepara(() => []);
  await disegna(<Prova mostraErrori />);
  await scrivi('333 12');
  await aspetta();
  await fireEvent.press(screen.getByTestId('suggerimento-nuovo'));
  expect(ultimaScelta).toMatchObject({ campi: { nome: '', telefono: '333 12' } });
  expect(screen.getByText('Scrivi il nome.')).toBeOnTheScreen();
});

it('sceglie un cliente: resta la card "Per …" con Cambia', async () => {
  prepara(() => [riga('k1', 'Franco', 'Pace', { tipo: 'senza_app', tagli: 1 })]);
  await disegna(<Prova />);
  await scrivi('franco');
  await aspetta();
  await fireEvent.press(screen.getByLabelText('Franco P., Senza app · …000 · 1 taglio'));
  expect(ultimaScelta).toEqual({
    tipo: 'senza_app',
    id: 'k1',
    nome: 'Franco P.',
    riga: 'Senza app · …000 · 1 taglio',
  });
  expect(screen.getByLabelText('Per Franco P., Senza app · …000 · 1 taglio')).toBeOnTheScreen();
  expect(screen.queryByLabelText('Chi viene')).toBeNull();
});

it.each([
  [1, 'row'],
  // Tra la spunta e "Cambia" il nome si leggeva una lettera per riga.
  [2, 'column'],
] as const)(
  'con il testo a %d volte la card della scelta è in %s',
  async (fontScale, flexDirection) => {
    const vera = Dimensions.get('window');
    Dimensions.set({ window: { ...vera, width: 390, fontScale }, screen: vera });
    try {
      await disegna(
        <ChiViene
          scelta={{ tipo: 'nuovo', campi: { nome: 'Massimiliano', cognome: '', telefono: '' } }}
          onCambia={() => {}}
          mostraErrori={false}
        />,
      );
      expect(screen.getByTestId('chi-nuovo')).toHaveStyle({ flexDirection });
    } finally {
      await act(async () => Dimensions.set({ window: vera, screen: vera }));
    }
  },
);

it('errore della ricerca: "Riprova" rilegge', async () => {
  let volte = 0;
  const finto = clientFinto({
    'rpc:cerca_clienti': () => {
      volte++;
      // Un rifiuto (non di rete) non si riprova da solo: si chiede "Riprova".
      return volte === 1
        ? { data: null, error: { message: 'no', code: 'P0001', hint: 'x' } }
        : { data: [riga('c1', 'Franco', 'Pace')], error: null };
    },
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
  await disegna(<Prova />);
  await scrivi('Fr');
  await aspetta();
  expect(volte).toBe(1);
  await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));
  await aspetta();
  expect(screen.getByText('…000 · 22 tagli')).toBeOnTheScreen();
});
