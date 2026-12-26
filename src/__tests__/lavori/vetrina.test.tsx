// La vetrina dei clienti: letture prudenti, prezzo per unità, reparti, nessun acquisto.
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import PaginaVetrina from '@/app/vetrina/index';
import { creaClientDati } from '@/lib/dati/client';
import { dettagliProdotto, etichettaProdotto, prodottoDaRiga } from '@/lib/salone/vetrina';
import { supabase } from '@/lib/supabase';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: null, caricamento: false, configurato: true }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));

const riga = (altro: Record<string, unknown> = {}) => ({
  id: 'p1',
  foto: 'prodotti/a.webp',
  larghezza: 900,
  altezza: 900,
  nome: 'Cera opaca',
  descrizione: 'Tenuta forte.',
  prezzo_centesimi: 1400,
  quantita: 100,
  unita: 'ml',
  categoria_id: 'r1',
  categoria: 'Capelli',
  ...altro,
});
const olio = riga({ id: 'p2', nome: 'Olio da barba', categoria_id: 'r2' });
const reparti = [
  { id: 'r1', nome: 'Capelli' },
  { id: 'r2', nome: 'Barba' },
];

const elenco = jest.fn();
beforeEach(() => {
  elenco.mockReset().mockResolvedValue({
    data: { reparti, prodotti: [riga(), olio] },
    error: null,
  });
  jest.mocked(supabase).mockReturnValue({ rpc: elenco } as never);
});
const monta = () => {
  const client = creaClientDati();
  client.setDefaultOptions({ queries: { retry: false, gcTime: Infinity } });
  return render(
    <QueryClientProvider client={client}>
      <PaginaVetrina />
    </QueryClientProvider>,
  );
};

describe('righe', () => {
  it.each([
    ['senza prezzo', { prezzo_centesimi: 0 }],
    ['a millilitri senza quantità: mancherebbe il prezzo al litro', { quantita: null }],
    ['unità sconosciuta', { unita: 'litri' }],
    ['senza nome', { nome: '' }],
    ['senza foto', { foto: null }],
  ])('salta un prodotto %s', (_caso, altro) => {
    expect(prodottoDaRiga(riga(altro))).toEqual([]);
  });

  it('a pezzo non ha quantità né prezzo per unità', () => {
    const [p] = prodottoDaRiga(riga({ unita: 'pezzo', quantita: 5 }));
    expect(p?.quantita).toBeNull();
    expect(dettagliProdotto(p!)).toBe('Tenuta forte.');
    expect(etichettaProdotto(p!)).not.toContain('al ');
  });

  it('dice tutto in una frase', () => {
    const [p] = prodottoDaRiga(riga());
    expect(dettagliProdotto(p!)).toBe('Tenuta forte · 100\u00a0ml');
    expect(etichettaProdotto(p!).replace(/\u00a0/g, ' ')).toBe(
      'Cera opaca, Tenuta forte, 100 ml, 14 €, 140 € al litro',
    );
  });
});

describe('pagina', () => {
  it('sagome, poi i prodotti con prezzo e prezzo al litro; niente da comprare', async () => {
    // La risposta aspetta: su una macchina lenta arriverebbe prima di guardare le sagome.
    let arriva: (v: unknown) => void = () => undefined;
    elenco.mockReturnValue(new Promise((r) => (arriva = r)));
    await monta();
    expect(screen.getByTestId('attesa-vetrina')).toBeOnTheScreen();
    await act(async () => arriva({ data: { reparti, prodotti: [riga(), olio] }, error: null }));
    expect(await screen.findByTestId('prodotto-p1')).toBeOnTheScreen();
    expect(screen.getAllByText(/140.€\/l/)).toHaveLength(2);
    // Solo la freccia per tornare indietro.
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('il reparto filtra senza altre richieste', async () => {
    await monta();
    await fireEvent.press(await screen.findByRole('radio', { name: 'Barba' }));
    expect(screen.queryByTestId('prodotto-p1')).toBeNull();
    expect(screen.getByTestId('prodotto-p2')).toBeOnTheScreen();
    expect(elenco).toHaveBeenCalledTimes(1);
  });

  it('di 100 prodotti ne disegna 12, e cresce solo finché serve', async () => {
    const cento = Array.from({ length: 100 }, (_, n) => riga({ id: `n${n}` }));
    elenco.mockResolvedValue({ data: { reparti, prodotti: cento }, error: null });
    await monta();
    await screen.findByTestId('prodotto-n0');
    const quanti = () => screen.getAllByTestId(/^prodotto-/).length;
    const cresce = (height: number) =>
      fireEvent(screen.getByTestId('prodotti'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 200, width: 350, height } },
      });
    expect(quanti()).toBe(12);
    await cresce(500);
    expect(quanti()).toBe(24);
    await cresce(6000);
    expect(quanti()).toBe(24);
    await fireEvent.scroll(screen.getByTestId('vetrina-scorre'), {
      nativeEvent: {
        contentOffset: { x: 0, y: 5500 },
        layoutMeasurement: { width: 390, height: 800 },
        contentSize: { width: 390, height: 6400 },
      },
    });
    expect(quanti()).toBe(36);
  });

  it('errore con "Riprova"; vuota lo dice', async () => {
    elenco.mockResolvedValueOnce({ data: null, error: new Error('rete') });
    await monta();
    await screen.findByTestId('errore-vetrina');
    elenco.mockResolvedValue({ data: { reparti: [], prodotti: [] }, error: null });
    await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));
    expect(await screen.findByTestId('vetrina-vuota')).toBeOnTheScreen();
    expect(screen.queryByRole('radio')).toBeNull();
  });
});
