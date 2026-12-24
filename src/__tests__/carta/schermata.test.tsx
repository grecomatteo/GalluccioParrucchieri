import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { clientFinto, type Risposta } from '@/aiuti-test/client-supabase-finto';
import Carta from '@/app/(cliente)/carta';
import type { PropsCartaViva } from '@/components/carta-fedelta/carta-viva';
import { battutaFinita } from '@/lib/carta';
import { ricordaTimbriVisti, timbriVisti } from '@/lib/carta/memoria';
import { creaClientDati } from '@/lib/dati/client';
import { supabase } from '@/lib/supabase';

// "In vista" cambia come nell'app: chi lo legge si ridisegna da solo. Con il React Compiler un nuovo
// disegno del genitore non basterebbe.
let mockInVista = true;
const mockAscolta = new Set<() => void>();
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn() },
  useIsFocused: () =>
    jest.requireActual<typeof import('react')>('react').useSyncExternalStore(
      (avvisa) => {
        mockAscolta.add(avvisa);
        return () => mockAscolta.delete(avvisa);
      },
      () => mockInVista,
    ),
  useRouter: () => jest.requireMock('expo-router').router,
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: { user: { id: 'u1' } }, caricamento: false, configurato: true }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: () => new Date('2026-12-09T10:00:00Z'),
}));
const mockArchivio = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (k: string) => mockArchivio.get(k) ?? null,
    setItemSync: (k: string, v: string) => void mockArchivio.set(k, v),
    removeItemSync: (k: string) => mockArchivio.delete(k),
  },
}));
// La carta viva ha i suoi test: qui interessa che cosa riceve.
const mockCarta = jest.fn();
const mockMontata = jest.fn();
let mockFascia = 'compatta';
jest.mock('@/theme', () => ({
  ...jest.requireActual('@/theme'),
  useLarghezza: () => {
    jest.requireMock('expo-router').useIsFocused();
    return mockFascia;
  },
}));
jest.mock('@/components/carta-fedelta/carta-viva', () => ({
  CartaViva: (props: PropsCartaViva) => {
    mockCarta(props);
    jest.requireActual<typeof import('react')>('react').useEffect(() => mockMontata(), []);
    return null;
  },
}));
const inVista = (si: boolean) =>
  act(async () => {
    mockInVista = si;
    mockAscolta.forEach((avvisa) => avvisa());
  });
const cartaVista = () => mockCarta.mock.lastCall?.[0] as PropsCartaViva;

const testo = 'su un prodotto a scelta tra quelli in salone';
const mia = (p: Record<string, unknown> = {}) => ({
  numero: 482,
  timbri: 8,
  timbri_totali: 10,
  sconto_percento: 20,
  premio_testo: testo,
  premi_pronti: [],
  ultimo_uso: null,
  timbri_ricevuti: 28,
  adesso: '2026-12-09T10:00:00Z',
  ...p,
});
const pronto = (id: string) => ({ id, sconto_percento: 20, testo, pronto_il: '2026-12-01' });

const SFUMATURA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const LUIGI = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const taglio = (id: string, giorno: string, p: Record<string, unknown> = {}) => ({
  id,
  inizio: `${giorno}T09:00:00+00:00`,
  fine: `${giorno}T09:40:00+00:00`,
  stato: 'svolto',
  motivo_annullamento: null,
  sostituisce_id: null,
  prezzo_centesimi: 2200,
  servizio_id: SFUMATURA,
  servizio_nome: 'Sfumatura',
  servizio_attivo: true,
  barbiere_id: LUIGI,
  barbiere_nome: 'Luigi',
  barbiere_attivo: true,
  modificabile_fino: null,
  ...p,
});

const rete = { data: null, error: { message: 'TypeError: Network request failed' } };
const ok = (data: unknown) => ({ data, error: null });
let client: QueryClient;

function prepara(sovrascrivi: Record<string, Risposta> = {}) {
  const finto = clientFinto({
    'rpc:mia_carta': ok(mia()),
    'rpc:miei_appuntamenti': ok([taglio('t1', '2026-11-03'), taglio('t2', '2026-11-19')]),
    'rpc:orari_salone': ok([]),
    impostazioni_salone: ok({ fuso_orario: 'Europe/Rome' }),
    profili: ok({ nome: 'Marco', cognome: 'Rossi' }),
    ...sovrascrivi,
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
  client = creaClientDati();
  const vere = client.getDefaultOptions();
  client.setDefaultOptions({ queries: { ...vere.queries, retryDelay: 0 } });
  const Contenitore = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { ...finto, Contenitore };
}
async function apri(sovrascrivi?: Record<string, Risposta>) {
  const { Contenitore, ...resto } = prepara(sovrascrivi);
  const vista = await render(<Carta />, { wrapper: Contenitore });
  await waitFor(() => expect(screen.queryByLabelText(/^Caricamento/)).toBeNull());
  return { ...resto, vista };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockArchivio.clear();
  mockInVista = true;
  mockFascia = 'compatta';
});
afterEach(() => client.clear());

describe('la carta', () => {
  it('ha nome, numero, timbri e sconto del cliente, e dice quanto manca', async () => {
    await apri();
    expect(cartaVista()).toMatchObject({
      nome: 'Marco Rossi',
      numero: 482,
      timbri: 8,
      totale: 10,
      premio: { sconto: 20, testo },
      lato: 'fronte',
      nuovi: 0,
    });
    expect(screen.getByRole('header', { name: 'La tua carta.' })).toBeTruthy();
    expect(screen.getByText(`Ancora 2 timbri e hai il 20% di sconto ${testo}.`)).toBeTruthy();
    expect(screen.queryByTestId('carta-piena')).toBeNull();
    await act(async () => cartaVista().onGira('retro'));
    expect(cartaVista().lato).toBe('retro');
  });

  it('a un taglio dallo sconto parla al singolare; vuota dice tutti i timbri', async () => {
    const { vista } = await apri({ 'rpc:mia_carta': ok(mia({ timbri: 9 })) });
    expect(screen.getByText(/^Ancora 1 timbro e hai/)).toBeTruthy();
    await vista.unmount();
    await apri({ 'rpc:mia_carta': ok(mia({ timbri: 0, timbri_ricevuti: 0 })) });
    expect(screen.getByText(/^Ancora 10 timbri e hai/)).toBeTruthy();
    expect(cartaVista().timbri).toBe(0);
  });

  it('piena: tutti i timbri e la riga che dice cosa succede ai prossimi tagli', async () => {
    await apri({ 'rpc:mia_carta': ok(mia({ timbri: 0, premi_pronti: [pronto('p1')] })) });
    expect(cartaVista().timbri).toBe(10);
    expect(screen.getByText(/i nuovi tagli non danno timbri/)).toBeTruthy();
  });

  it('due sconti pronti si dicono', async () => {
    const premi = [pronto('p1'), pronto('p2')];
    await apri({ 'rpc:mia_carta': ok(mia({ timbri: 0, premi_pronti: premi })) });
    expect(screen.getByText(/^Hai 2 sconti pronti/)).toBeTruthy();
  });

  it('se non si legge c’è "Riprova", e lo storico resta', async () => {
    let rotta = true;
    await apri({ 'rpc:mia_carta': () => (rotta ? ok({ numero: 'x' }) : ok(mia())) });
    expect(screen.getByTestId('errore-carta')).toBeTruthy();
    expect(screen.getByTestId('taglio-t1')).toBeTruthy();
    rotta = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));
    expect(await screen.findByTestId('carta-frase')).toBeTruthy();
  });

  it('senza profilo la carta c’è lo stesso, senza nome', async () => {
    await apri({ profili: rete });
    expect(cartaVista()).toMatchObject({ nome: '', numero: 482 });
    // Una rilettura del profilo non la toglie di mezzo.
    await act(async () => void (await client.refetchQueries({ queryKey: ['profilo'] })));
    expect(mockMontata).toHaveBeenCalledTimes(1);
  });

  it('se la rilettura fallisce resta l’ultima carta, con l’avviso', async () => {
    let giu = false;
    await apri({ 'rpc:mia_carta': () => (giu ? rete : ok(mia())) });
    giu = true;
    await act(async () => void (await client.refetchQueries({ queryKey: ['carta'] })));
    expect(await screen.findByText(/Dati non aggiornati/)).toBeTruthy();
    expect(screen.getByTestId('carta-frase')).toBeTruthy();
  });
});

describe('timbri nuovi', () => {
  it('battono quelli arrivati dall’ultima visita, anche se la carta si è riempita', async () => {
    ricordaTimbriVisti('u1', 28);
    const piena = mia({ timbri: 0, timbri_ricevuti: 30, premi_pronti: [pronto('p1')] });
    await apri({ 'rpc:mia_carta': ok(piena) });
    expect(cartaVista()).toMatchObject({ timbri: 10, nuovi: 2 });
    expect(timbriVisti('u1')).toBe(30);
  });

  it('girando il tablet la carta si rimonta, ma resta girata e i timbri non ribattono', async () => {
    ricordaTimbriVisti('u1', 27);
    await apri();
    expect(cartaVista().nuovi).toBe(1);
    await act(async () => cartaVista().onGira('retro'));
    await waitFor(() => expect(cartaVista().nuovi).toBe(0), { timeout: battutaFinita + 1000 });
    mockFascia = 'larga';
    await inVista(false);
    await inVista(true);
    expect(mockMontata).toHaveBeenCalledTimes(2);
    expect(cartaVista()).toMatchObject({ larghezza: 420, lato: 'retro', nuovi: 0 });
  });

  it('finché la carta non si vede il numero non si segna, e il timbro batte dopo', async () => {
    ricordaTimbriVisti('u1', 27);
    const profilo = Promise.withResolvers<{ data: unknown; error: null }>();
    const { Contenitore, client: finto } = prepara();
    const daTabella = finto.from.bind(finto);
    finto.from = ((tabella: string) => {
      const vera = daTabella(tabella as never) as unknown as Record<string, unknown>;
      if (tabella === 'profili') vera.maybeSingle = () => profilo.promise;
      return vera;
    }) as never;
    await render(<Carta />, { wrapper: Contenitore });
    expect(await screen.findByTestId('taglio-t1')).toBeTruthy();
    expect(mockCarta).not.toHaveBeenCalled();
    expect(timbriVisti('u1')).toBe(27);
    await act(async () => profilo.resolve(ok({ nome: 'Marco', cognome: 'Rossi' }) as never));
    await waitFor(() => expect(cartaVista()?.nuovi).toBe(1));
    expect(timbriVisti('u1')).toBe(28);
  });

  it('arrivati con la scheda nascosta, battono quando il cliente torna', async () => {
    let ricevuti = 28;
    await apri({
      'rpc:mia_carta': () => ok(mia({ timbri: ricevuti - 20, timbri_ricevuti: ricevuti })),
    });
    ricevuti = 29;
    await inVista(false);
    await act(async () => void (await client.refetchQueries({ queryKey: ['carta'] })));
    expect(cartaVista()).toMatchObject({ timbri: 8, nuovi: 0 });
    expect(timbriVisti('u1')).toBe(28);
    await inVista(true);
    await waitFor(() => expect(cartaVista()).toMatchObject({ timbri: 9, nuovi: 1 }));
    expect(timbriVisti('u1')).toBe(29);
  });

  it('tornando sulla scheda carta e tagli si rileggono', async () => {
    const { chiamate } = await apri();
    const quante = (nome: string) => chiamate.filter((c) => c.tabella === `rpc:${nome}`).length;
    await inVista(false);
    expect(quante('mia_carta')).toBe(1);
    await inVista(true);
    await waitFor(() => expect(quante('mia_carta')).toBe(2));
    expect(quante('miei_appuntamenti')).toBe(2);
  });
});

describe('i tuoi tagli', () => {
  it('solo i fatti, dal più recente, con barbiere, giorno e prezzo', async () => {
    await apri({
      'rpc:miei_appuntamenti': ok([
        taglio('t1', '2026-11-03'),
        taglio('t2', '2026-11-19'),
        taglio('no1', '2026-11-20', { stato: 'mancato' }),
        taglio('no2', '2026-11-21', { stato: 'annullato', motivo_annullamento: 'salone' }),
        taglio('rotto', 'ieri'),
      ]),
    });
    expect(screen.getAllByTestId(/^taglio-/).map((r) => r.props.testID)).toEqual([
      'taglio-t2',
      'taglio-t1',
    ]);
    expect(screen.getByText('con Luigi · Gio 19 nov')).toBeTruthy();
    expect(screen.getAllByText('22 €')).toHaveLength(2);
  });

  it('"Riprenota" apre il passo 2 con lo stesso servizio e barbiere', async () => {
    await apri();
    await fireEvent.press(
      screen.getByRole('button', {
        name: 'Riprenota Sfumatura con Luigi, taglio di giovedì 19 novembre',
      }),
    );
    expect(router.navigate).toHaveBeenCalledWith({
      pathname: '/prenota/orario',
      params: { servizio: SFUMATURA, barbiere: LUIGI },
    });
  });

  it.each([
    ['disattivato', [taglio('t1', '2026-11-03', { servizio_attivo: false })]],
    [
      'già in programma',
      [taglio('t1', '2026-11-03'), taglio('f', '2026-12-20', { stato: 'prenotato' })],
    ],
  ])('con il servizio %s "Riprenota" parte dal passo 1', async (_, righe) => {
    await apri({ 'rpc:miei_appuntamenti': ok(righe) });
    await fireEvent.press(screen.getByTestId('riprenota-t1'));
    expect(router.navigate).toHaveBeenCalledWith('/prenota');
  });

  it('senza tagli lo dice; se non si leggono c’è "Riprova" e la carta resta', async () => {
    const { vista } = await apri({ 'rpc:miei_appuntamenti': ok([]) });
    expect(screen.getByTestId('nessun-taglio')).toBeTruthy();
    await vista.unmount();
    await apri({ 'rpc:miei_appuntamenti': rete });
    expect(screen.getByTestId('errore-tagli')).toBeTruthy();
    expect(screen.getByTestId('carta-frase')).toBeTruthy();
  });

  it('con centinaia di tagli disegna solo le prime righe', async () => {
    const molti = Array.from({ length: 400 }, (_, i) => taglio(`t${i}`, '2026-11-03'));
    await apri({ 'rpc:miei_appuntamenti': ok(molti) });
    expect(screen.getAllByTestId(/^taglio-/).length).toBeLessThan(30);
  });
});
