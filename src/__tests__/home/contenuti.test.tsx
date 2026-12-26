// "I nostri lavori" e "In vetrina" in Home: lettura unica, sezioni vuote, copia sul telefono.
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import { InVetrina, NostriLavori } from '@/components/home/contenuti';
import { leggiContenutiHome } from '@/lib/salone/contenuti-home';
import { eContenutiHome, leggiCopia, scriviCopia } from '@/lib/salone/copia';
import type { Fascia } from '@/theme';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
// Senza l'indirizzo di Supabase una foto non ha un indirizzo.
jest.mock('@/lib/salone/foto', () => ({
  urlFoto: (percorso: string) => `https://foto.test/${percorso}`,
}));
const mockFascia = jest.fn<Fascia, []>(() => 'compatta');
jest.mock('@/theme', () => ({
  ...jest.requireActual('@/theme'),
  useLarghezza: () => mockFascia(),
}));

const lavoro = (n: number) => ({
  id: `l${n}`,
  tipo: 'foto',
  file: 'lavori/a.webp',
  copertina: null,
  larghezza: 1080,
  altezza: 1440,
  categoria: 'Sfumature',
  barbiere: n === 0 ? null : 'Andrea',
  creato_il: '2026-12-12T10:00:00Z',
});
const prodotto = (n: number) => ({
  id: `p${n}`,
  foto: 'prodotti/a.webp',
  larghezza: 900,
  altezza: 900,
  nome: 'Cera opaca',
  prezzo_centesimi: 1400,
  quantita: 100,
  unita: 'ml',
});
const dieci = Array.from({ length: 10 }, (_, n) => n);
const leggi = (data: unknown, error: unknown = null) =>
  leggiContenutiHome(clientFinto({ 'rpc:contenuti_home': { data, error } }).client);
const pieni = () => leggi({ lavori: dieci.map(lavoro), prodotti: dieci.map(prodotto) });

beforeEach(() => {
  jest.clearAllMocks();
  mockFascia.mockReturnValue('compatta');
});

describe('lettura', () => {
  it('porta lavori e prodotti; il barbiere è solo un nome', async () => {
    const { lavori, prodotti } = await pieni();
    expect(lavori.map((l) => l.barbiere).slice(0, 2)).toEqual([null, { nome: 'Andrea' }]);
    expect(prodotti).toHaveLength(10);
  });

  it.each([null, {}, { lavori: [], prodotti: null }])('illeggibile è un errore: %j', async (r) => {
    await expect(leggi(r)).rejects.toThrow();
  });

  it('la copia sul telefono torna uguale; una rovinata o di prima si ignora', async () => {
    const dati = await pieni();
    expect(leggiCopia(scriviCopia(dati, 1000), eContenutiHome, 2000)?.dati).toEqual(dati);
    const vecchia = JSON.stringify({ versione: 1, salvataIl: 1000, dati });
    expect(leggiCopia(vecchia, eContenutiHome, 2000)).toBeNull();
    for (const rotta of [
      null,
      {},
      { ...dati, prodotti: [{ ...dati.prodotti[0], prezzoCentesimi: '14' }] },
      { ...dati, prodotti: [{ ...dati.prodotti[0], quantita: null }] },
      { ...dati, lavori: [{ ...dati.lavori[0], barbiere: 'Andrea' }] },
    ]) {
      expect(eContenutiHome(rotta)).toBe(false);
    }
  });
});

describe('sezioni', () => {
  it('sagome, poi le foto; una foto apre la sua pagina, "Vedi tutti" l’elenco', async () => {
    const { rerender } = await render(<NostriLavori lavori={undefined} fuso={null} />);
    expect(screen.getByLabelText('Caricamento dei lavori')).toBeTruthy();
    await rerender(<NostriLavori lavori={(await pieni()).lavori} fuso="Europe/Rome" />);
    // Tutte le tessere, ma solo le prime foto: le altre si scaricano se si scorre, e poi restano.
    const foto = () => screen.getAllByTestId('foto-immagine', { includeHiddenElements: true });
    expect(screen.getAllByTestId(/^home-lavoro-/)).toHaveLength(10);
    expect(foto()).toHaveLength(3);
    const scorri = (x: number) =>
      fireEvent.scroll(screen.getByTestId('lavori-in-home'), {
        nativeEvent: { contentOffset: { x, y: 0 } },
      });
    await scorri(5000);
    expect(foto()).toHaveLength(10);
    await scorri(0);
    expect(foto()).toHaveLength(10);
    await fireEvent.press(screen.getByTestId('home-lavoro-l1'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/lavori/[id]', params: { id: 'l1' } });
    await fireEvent.press(screen.getByRole('button', { name: 'Vedi tutti i lavori' }));
    expect(router.push).toHaveBeenLastCalledWith('/lavori');
  });

  it('i prodotti dicono anche il prezzo al litro e portano alla vetrina', async () => {
    await render(<InVetrina prodotti={(await pieni()).prodotti} />);
    expect(screen.getAllByText(/140.€\/l/).length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByTestId('home-prodotto-p0'));
    expect(router.push).toHaveBeenCalledWith('/vetrina');
  });

  it('una sezione vuota non c’è', async () => {
    await render(
      <>
        <NostriLavori lavori={[]} fuso={null} />
        <InVetrina prodotti={[]} />
      </>,
    );
    expect(screen.toJSON()).toBeNull();
  });

  it.each([
    ['media', 3],
    ['larga', 4],
  ] as const)('su schermo %s una riga ferma di %i', async (fascia, quante) => {
    mockFascia.mockReturnValue(fascia);
    await render(<NostriLavori lavori={(await pieni()).lavori} fuso={null} />);
    expect(screen.getAllByTestId(/^home-lavoro-/)).toHaveLength(quante);
  });
});
