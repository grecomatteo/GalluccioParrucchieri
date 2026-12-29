// Servizi e prezzi (schermate 36 e 37) con il router e il database finti: elenco, ordine, modulo,
// conferme, eliminazione, senza rete, doppi tocchi, barbiere deviato.
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { clientFinto, type Esito, type Richiesta } from '@/aiuti-test/client-supabase-finto';
import ServizioDelSalone from '@/app/(gestionale)/salone/servizi/[id]';
import ServiziSalone from '@/app/(gestionale)/salone/servizi/index';
import NuovoServizio from '@/app/(gestionale)/salone/servizi/nuovo';
import { creaClientDati } from '@/lib/dati/client';
import { azzeraStatoRete, segnaEsitoLettura } from '@/lib/gestionale';
import { vociSalone } from '@/lib/navigazione/voci-salone';
import { useRuolo, type StatoRuolo } from '@/lib/ruolo';
import { supabase } from '@/lib/supabase';

const mockNavigazione = { isFocused: jest.fn(() => true) };
const mockParametri = { id: 's1' };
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

const riga = (id: string, nome: string, p: Record<string, unknown> = {}) => ({
  id,
  nome,
  descrizione: '',
  durata_minuti: 30,
  prezzo_centesimi: 1800,
  attivo: true,
  barbieri_servizi: [
    { barbiere_id: 'b1', durata_minuti: null },
    { barbiere_id: 'b2', durata_minuti: 45 },
  ],
  ...p,
});

const righeServizi = [
  riga('s1', 'Taglio', { descrizione: 'Con shampoo' }),
  riga('s2', 'Barba', { durata_minuti: 20, prezzo_centesimi: 1200, barbieri_servizi: [] }),
  riga('s3', 'Trattamento', { attivo: false }),
];
const righeBarbieri = [
  { id: 'b1', nome: 'Luigi', foto_percorso: null, attivo: true },
  { id: 'b2', nome: 'Marco', foto_percorso: null, attivo: true },
  { id: 'b3', nome: 'Dario', foto_percorso: null, attivo: false },
];

type Funzioni = Partial<
  Record<'salva_servizio' | 'riordina_servizi' | 'elimina_servizio', jest.Mock>
>;

function backend(funzioni: Funzioni = {}, servizi: unknown = righeServizi) {
  const finto = clientFinto({
    servizi: () => ({ data: servizi, error: null }),
    barbieri: { data: righeBarbieri, error: null },
    'rpc:salva_servizio': (r: Richiesta) =>
      (funzioni.salva_servizio?.(r.valori) as Esito) ?? { data: 's1', error: null },
    'rpc:riordina_servizi': (r: Richiesta) =>
      (funzioni.riordina_servizi?.(r.valori) as Esito) ?? { data: null, error: null },
    'rpc:elimina_servizio': (r: Richiesta) =>
      (funzioni.elimina_servizio?.(r.valori) as Esito) ?? { data: null, error: null },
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

const nomiInOrdine = () =>
  screen.getAllByTestId(/^servizio-s\d$/).map((r) => r.props.testID as string);

beforeEach(() => {
  jest.clearAllMocks();
  azzeraStatoRete();
  proprietario();
  mockParametri.id = 's1';
});

describe('la riga di Salone', () => {
  it('Servizi e prezzi porta all’elenco, solo per il proprietario', () => {
    const voce = vociSalone({ proprietario: true, barbiereId: null })
      .flatMap((g) => g.voci)
      .find((v) => v.chiave === 'servizi');
    expect(voce?.rotta).toBe('/salone/servizi');
    expect(
      vociSalone({ proprietario: false, barbiereId: 'b2' })
        .flatMap((g) => g.voci)
        .some((v) => v.chiave === 'servizi'),
    ).toBe(false);
  });
});

describe('elenco dei servizi', () => {
  it('nome, durata, prezzo e chi lo fa; i nascosti dicono perché', async () => {
    backend();
    await apri(<ServiziSalone />);
    // Taglio e Trattamento (nascosto) hanno gli stessi dettagli.
    expect(await screen.findAllByText('30 min – 45 min, 18 €, Tutti')).toHaveLength(2);
    expect(screen.getByText('20 min, 12 €, Nessun barbiere')).toBeOnTheScreen();
    expect(screen.getByText('Nessuno lo fa: i clienti non lo vedono')).toBeOnTheScreen();
    expect(screen.getByText('Nascosto ai clienti')).toBeOnTheScreen();
    expect(nomiInOrdine()).toEqual(['servizio-s1', 'servizio-s2', 'servizio-s3']);
  });

  it('un tocco apre il servizio, "Aggiungi servizio" il modulo vuoto', async () => {
    backend();
    await apri(<ServiziSalone />);
    await fireEvent.press(await screen.findByTestId('servizio-s2'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/salone/servizi/[id]',
      params: { id: 's2' },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Aggiungi servizio' }));
    expect(router.push).toHaveBeenCalledWith('/salone/servizi/nuovo');
  });

  it('il nuovo ordine si vede subito e si salva', async () => {
    let finisci: () => void = () => undefined;
    const riordina = jest.fn(
      () =>
        new Promise<Esito>((ok) => {
          finisci = () => ok({ data: null, error: null });
        }),
    );
    const finto = backend({ riordina_servizi: riordina });
    await apri(<ServiziSalone />);
    await screen.findByTestId('servizio-s1');
    await fireEvent(screen.getByLabelText('Sposta Taglio'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    // Prima che il database risponda.
    expect(nomiInOrdine()).toEqual(['servizio-s2', 'servizio-s1', 'servizio-s3']);
    expect(riordina).toHaveBeenCalledWith({ servizi: ['s2', 's1', 's3'] });
    const letture = finto.chiamate.filter((c) => c.tabella === 'servizi').length;
    await act(async () => finisci());
    // Dopo il salvataggio si rilegge.
    await waitFor(() =>
      expect(finto.chiamate.filter((c) => c.tabella === 'servizi').length).toBeGreaterThan(letture),
    );
  });

  it('spostamenti rapidi: una richiesta alla volta, l’ultimo ordine parte per ultimo', async () => {
    const finisci: (() => void)[] = [];
    const riordina = jest.fn(
      () =>
        new Promise<Esito>((ok) => {
          finisci.push(() => ok({ data: null, error: null }));
        }),
    );
    backend({ riordina_servizi: riordina });
    await apri(<ServiziSalone />);
    await screen.findByTestId('servizio-s1');
    const giu = async () =>
      fireEvent(screen.getByLabelText('Sposta Taglio'), 'accessibilityAction', {
        nativeEvent: { actionName: 'increment' },
      });
    await giu();
    await giu();
    // Il secondo ordine aspetta che il primo finisca.
    expect(riordina).toHaveBeenCalledTimes(1);
    expect(nomiInOrdine()).toEqual(['servizio-s2', 'servizio-s3', 'servizio-s1']);
    await act(async () => finisci[0]?.());
    await waitFor(() => expect(riordina).toHaveBeenCalledTimes(2));
    expect(riordina).toHaveBeenLastCalledWith({ servizi: ['s2', 's3', 's1'] });
    await act(async () => finisci[1]?.());
  });

  it('ordine rifiutato (elenco cambiato): torna quello vero e lo dice', async () => {
    backend({ riordina_servizi: jest.fn(() => rifiuto('elenco_cambiato')) });
    await apri(<ServiziSalone />);
    await screen.findByTestId('servizio-s1');
    await fireEvent(screen.getByLabelText('Sposta Taglio'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    expect(await screen.findByText(/L’elenco è cambiato intanto/)).toBeOnTheScreen();
    await waitFor(() =>
      expect(nomiInOrdine()).toEqual(['servizio-s1', 'servizio-s2', 'servizio-s3']),
    );
  });

  it('senza rete: si guarda, l’ordine non si cambia', async () => {
    const riordina = jest.fn();
    backend({ riordina_servizi: riordina });
    await apri(<ServiziSalone />);
    await screen.findByTestId('servizio-s1');
    await act(async () => segnaEsitoLettura({ message: 'TypeError: Network request failed' }));
    expect(screen.getByText(/Senza rete i servizi si possono solo guardare/)).toBeOnTheScreen();
    await fireEvent(screen.getByLabelText('Sposta Taglio'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    expect(riordina).not.toHaveBeenCalled();
    expect(nomiInOrdine()).toEqual(['servizio-s1', 'servizio-s2', 'servizio-s3']);
  });

  it('nessun servizio: lo dice e invita ad aggiungerne uno', async () => {
    backend({}, []);
    await apri(<ServiziSalone />);
    expect(await screen.findByTestId('servizi-vuoto')).toBeOnTheScreen();
  });

  it('skeleton mentre legge, "Riprova" se non legge', async () => {
    const finto = clientFinto({
      servizi: { data: null, error: { message: 'non disponibile' } },
      barbieri: { data: righeBarbieri, error: null },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    await apri(<ServiziSalone />);
    expect(screen.getByTestId('attesa-servizi')).toBeOnTheScreen();
    // Due tentativi automatici (riprovaSeServe), poi "Riprova".
    const riprova = await screen.findByRole('button', { name: 'Riprova' }, { timeout: 8000 });
    backend();
    await fireEvent.press(riprova);
    expect(await screen.findByTestId('servizio-s1')).toBeOnTheScreen();
  });

  it('il barbiere che arriva dall’indirizzo torna a Salone', async () => {
    proprietario(false);
    backend();
    await apri(<ServiziSalone />);
    expect(screen.getByText('deviato a /salone')).toBeOnTheScreen();
  });
});

describe('modulo del servizio', () => {
  it('mostra il servizio, con la durata di ogni barbiere; i disattivati non ci sono', async () => {
    backend();
    await apri(<ServizioDelSalone />);
    expect(await screen.findByDisplayValue('Taglio')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Con shampoo')).toBeOnTheScreen();
    expect(screen.getByLabelText('Durata di Luigi').props.value).toBe('30 min');
    expect(screen.getByLabelText('Durata di Marco').props.value).toBe('45 min');
    expect(screen.queryByText('Dario')).toBeNull();
  });

  it('cambia la durata: chi non ha la sua la segue; salva e torna all’elenco', async () => {
    const salva = jest.fn(() => ({ data: 's1', error: null }));
    backend({ salva_servizio: salva });
    await apri(<ServizioDelSalone />);
    await screen.findByDisplayValue('Taglio');
    await fireEvent.press(screen.getByLabelText('Più 5 minuti, Durata'));
    expect(screen.getByLabelText('Durata di Luigi').props.value).toBe('35 min');
    expect(screen.getByLabelText('Durata di Marco').props.value).toBe('45 min');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(salva).toHaveBeenCalledWith({
      servizio: 's1',
      nome: 'Taglio',
      descrizione: 'Con shampoo',
      durata_minuti: 35,
      prezzo_centesimi: 1800,
      attivo: true,
      barbieri: [
        { id: 'b1', durata_minuti: null },
        { id: 'b2', durata_minuti: 45 },
      ],
      conferma: false,
    });
  });

  it('una durata scritta a mano parte anche toccando Salva senza uscire dal campo', async () => {
    // Su iPhone e Android "Salva" sopra la tastiera non toglie il fuoco al campo: niente blur.
    const salva = jest.fn(() => ({ data: 's1', error: null }));
    backend({ salva_servizio: salva });
    await apri(<ServizioDelSalone />);
    await screen.findByDisplayValue('Taglio');
    await fireEvent.changeText(screen.getByLabelText('Durata'), '45');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(salva).toHaveBeenCalledTimes(1));
    expect(salva).toHaveBeenCalledWith(expect.objectContaining({ durata_minuti: 45 }));
  });

  it('la durata di un barbiere riportata uguale a quella del servizio si salva vuota', async () => {
    const salva = jest.fn(() => ({ data: 's1', error: null }));
    backend({ salva_servizio: salva });
    await apri(<ServizioDelSalone />);
    await screen.findByDisplayValue('Taglio');
    for (let i = 0; i < 3; i += 1) {
      await fireEvent.press(screen.getByLabelText('Meno 5 minuti, Durata di Marco'));
    }
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(salva).toHaveBeenCalled());
    expect(salva.mock.calls[0]).toMatchObject([
      {
        barbieri: [
          { id: 'b1', durata_minuti: null },
          { id: 'b2', durata_minuti: null },
        ],
      },
    ]);
  });

  it('nuovo: campi mancanti sotto il campo, niente parte', async () => {
    const salva = jest.fn();
    backend({ salva_servizio: salva });
    await apri(<NuovoServizio />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Aggiungi servizio' }));
    expect(screen.getByText('Scrivi il nome del servizio.')).toBeOnTheScreen();
    expect(screen.getByText('Scrivi il prezzo, come 18 o 22,50.')).toBeOnTheScreen();
    expect(salva).not.toHaveBeenCalled();
  });

  it('nuovo: fatto da tutti gli attivi, si toglie un barbiere, si salva', async () => {
    const salva = jest.fn(() => ({ data: 'nuovo', error: null }));
    backend({ salva_servizio: salva });
    await apri(<NuovoServizio />);
    await fireEvent.changeText(await screen.findByLabelText('Nome'), '  Barba   lunga ');
    await fireEvent.changeText(screen.getByLabelText('Prezzo'), '12,5');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Marco' }));
    expect(screen.queryByLabelText('Durata di Marco')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Aggiungi servizio' }));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(salva).toHaveBeenCalledWith(
      expect.objectContaining({
        servizio: null,
        nome: 'Barba lunga',
        prezzo_centesimi: 1250,
        durata_minuti: 30,
        barbieri: [{ id: 'b1', durata_minuti: null }],
      }),
    );
  });

  it('senza barbieri e visibile: avvisa che i clienti non lo vedranno', async () => {
    backend();
    await apri(<ServizioDelSalone />);
    await screen.findByDisplayValue('Taglio');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Luigi' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Marco' }));
    expect(screen.getByText(/Senza barbieri i clienti non lo vedono/)).toBeOnTheScreen();
  });

  it('tocca appuntamenti futuri: chiede conferma con il numero, poi salva', async () => {
    const salva = jest.fn((a: { conferma: boolean }) =>
      a.conferma ? { data: 's1', error: null } : rifiuto('tocca_appuntamenti', '3'),
    );
    backend({ salva_servizio: salva });
    await apri(<ServizioDelSalone />);
    await screen.findByDisplayValue('Taglio');
    await fireEvent.press(screen.getByRole('switch', { name: /Visibile ai clienti/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText('Tocca 3 appuntamenti futuri')).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Salva lo stesso' }));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(salva).toHaveBeenLastCalledWith(
      expect.objectContaining({ attivo: false, conferma: true }),
    );
  });

  it('nome già usato: errore sotto il nome', async () => {
    backend({ salva_servizio: jest.fn(() => rifiuto('nome_doppio')) });
    await apri(<ServizioDelSalone />);
    await screen.findByDisplayValue('Taglio');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText(/C’è già un servizio con questo nome/)).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('un doppio tocco su Salva scrive una volta', async () => {
    let finisci: () => void = () => undefined;
    const salva = jest.fn(
      () =>
        new Promise<Esito>((ok) => {
          finisci = () => ok({ data: 's1', error: null });
        }),
    );
    backend({ salva_servizio: salva });
    await apri(<ServizioDelSalone />);
    await screen.findByDisplayValue('Taglio');
    const pulsante = screen.getByRole('button', { name: 'Salva' });
    await fireEvent.press(pulsante);
    await fireEvent.press(pulsante);
    await act(async () => finisci());
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(salva).toHaveBeenCalledTimes(1);
  });

  it('senza rete: Salva è spento e niente parte', async () => {
    const salva = jest.fn();
    backend({ salva_servizio: salva });
    await apri(<ServizioDelSalone />);
    await screen.findByDisplayValue('Taglio');
    await act(async () => segnaEsitoLettura({ message: 'TypeError: Network request failed' }));
    expect(screen.getByRole('button', { name: 'Salva' })).toBeDisabled();
    expect(screen.getByText(/Senza rete i servizi/)).toBeOnTheScreen();
    expect(salva).not.toHaveBeenCalled();
  });

  it('elimina: chiede conferma, elimina e torna all’elenco', async () => {
    const elimina = jest.fn(() => ({ data: null, error: null }));
    backend({ elimina_servizio: elimina });
    await apri(<ServizioDelSalone />);
    await screen.findByDisplayValue('Taglio');
    await fireEvent.press(screen.getByRole('button', { name: 'Elimina il servizio' }));
    expect(await screen.findByText('Eliminare Taglio?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Sì, elimina' }));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(elimina).toHaveBeenCalledWith({ servizio: 's1' });
  });

  it('con appuntamenti non si elimina: propone di nasconderlo e lo salva nascosto', async () => {
    const salva = jest.fn(() => ({ data: 's1', error: null }));
    backend({ elimina_servizio: jest.fn(() => rifiuto('ha_appuntamenti')), salva_servizio: salva });
    await apri(<ServizioDelSalone />);
    await screen.findByDisplayValue('Taglio');
    await fireEvent.press(screen.getByRole('button', { name: 'Elimina il servizio' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Sì, elimina' }));
    expect(await screen.findByText('Ha già degli appuntamenti')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Nascondi ai clienti' }));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(salva).toHaveBeenCalledWith(expect.objectContaining({ attivo: false, conferma: false }));
  });

  it('un servizio che non c’è più: lo dice e riporta all’elenco', async () => {
    mockParametri.id = 'sparito';
    backend();
    await apri(<ServizioDelSalone />);
    expect(await screen.findByTestId('servizio-non-trovato')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Torna ai servizi' }));
    expect(router.replace).toHaveBeenCalledWith('/salone/servizi');
  });
});
