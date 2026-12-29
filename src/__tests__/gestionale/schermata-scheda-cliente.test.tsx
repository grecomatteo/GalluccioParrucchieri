// La scheda di un cliente (schermata 31) e le sue porte: il dettaglio di un appuntamento e "Prenota
// per…". Router, schede del menu e cache veri, database finto.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router, Slot } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { Linking, Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import * as Dettaglio from '@/app/(gestionale)/agenda/[id]';
import * as LayoutAgenda from '@/app/(gestionale)/agenda/_layout';
import * as Scheda from '@/app/(gestionale)/clienti/[id]';
import * as LayoutClienti from '@/app/(gestionale)/clienti/_layout';
import * as Prenota from '@/app/(gestionale)/clienti/prenota';
import { azzeraStatoRete, chiaviGestionale, segnaEsitoLettura } from '@/lib/gestionale';

type Json = Record<string, unknown>;
type Risposta = { data: unknown; error: unknown };

const mockRpc = jest.fn<Promise<Risposta>, [string, Json | undefined]>();
jest.mock('@/lib/supabase', () => ({
  ...jest.requireActual('@/lib/supabase'),
  supabase: () => ({ rpc: (nome: string, p?: Json) => mockRpc(nome, p) }),
}));
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: { user: { id: 'u1' } }, caricamento: false, configurato: true }),
}));
let mockId = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `uuid-${++mockId}` }));
// Giovedì 10 dicembre 2026, 11:00 a Roma.
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: () => new Date('2026-12-10T10:00:00Z'),
}));
jest.mock('@/lib/salone', () => ({
  ...jest.requireActual('@/lib/salone'),
  useSalone: () => ({ data: { fuso: 'Europe/Rome' }, isError: false, refetch: jest.fn() }),
}));
jest.mock('@/lib/carta', () => ({
  ...jest.requireActual('@/lib/carta'),
  useRegoleCarta: () => ({ data: { totale: 10, sconto: { sconto: 20, testo: 'su un prodotto' } } }),
}));
const mockLuigi = '1b6c3f8e-6a5e-4c3a-9a4e-2f1d0c9b8a71';
jest.mock('@/lib/ruolo', () => ({
  ...jest.requireActual('@/lib/ruolo'),
  useRuolo: () => ({ stato: 'staff', ruolo: { proprietario: true, barbiereId: mockLuigi } }),
}));
jest.mock('@/lib/gestionale/tempo-reale', () => ({
  ...jest.requireActual('@/lib/gestionale/tempo-reale'),
  useAgendaInTempoReale: () => undefined,
}));
// Catalogo e orari hanno i loro test: qui un servizio, un barbiere, un orario.
jest.mock('@/lib/gestionale', () => ({
  ...jest.requireActual('@/lib/gestionale'),
  useServiziDelSalone: () => ({
    data: {
      servizi: [
        {
          id: 'taglio',
          nome: 'Taglio',
          descrizione: '',
          durataMinuti: 30,
          prezzoCentesimi: 1800,
          attivo: true,
          barbieri: [{ id: mockLuigi, durataMinuti: null }],
        },
      ],
      barbieri: [{ id: mockLuigi, nome: 'Luigi', fotoPercorso: null, attivo: true, ordine: 1 }],
    },
    isError: false,
  }),
  useOrariLiberiSalone: () => ({
    data: [{ barbiereId: mockLuigi, inizio: new Date('2026-12-17T16:30:00Z'), lasciaBuco: false }],
    isError: false,
  }),
}));

const marco = '7d1f0a52-3c1e-4c55-9d0b-2f7a1e6b9c10';
const visita = '3a1f0a52-3c1e-4c55-9d0b-2f7a1e6b9c11';
const carta: Json = { numero: '482', timbri: 8, timbri_totali: 10, premi_pronti: [] };
const premio: Json = {
  id: 'premio1',
  sconto_percento: 20,
  testo: 'su un prodotto a scelta',
  pronto_il: '2026-12-01T10:00:00+00:00',
};
const taglio = (id: string, quando: string, campi: Json = {}): Json => ({
  tipo: 'appuntamento',
  id,
  quando,
  barbiere: 'Dario',
  servizio: 'Taglio',
  stato: 'svolto',
  confermato: true,
  timbro: 'dato',
  versione: quando,
  ...campi,
});

let scheda: Json;
let rottaScheda: Json | null;
let pagine: (p: Json) => Risposta;
let appuntamento: Json;
let risposte: Record<string, (p: Json) => Risposta | Promise<Risposta>>;
const ok = (data: unknown): Risposta => ({ data, error: null });
const rifiuto = (hint: string): Json => ({ code: 'P0001', hint, message: hint });
const chiamate = (nome: string) => mockRpc.mock.calls.filter(([n]) => n === nome).map(([, p]) => p);

beforeEach(() => {
  azzeraStatoRete();
  rottaScheda = null;
  risposte = {};
  scheda = {
    id: marco,
    tipo: 'app',
    nome: 'Marco',
    cognome: 'Rossi',
    telefono: '+393331234567',
    telefono_finale: '567',
    cliente_dal: '2023-05-01T10:00:00+00:00',
    tagli: 14,
    mancati: 1,
    prossimo: {
      id: 'a9',
      inizio: '2026-12-17T16:30:00+00:00',
      barbiere: 'Luigi',
      servizio: 'Taglio',
    },
    carta,
    candidati: null,
  };
  pagine = () => ok({ righe: [taglio('a1', '2026-11-19T10:00:00+00:00')], prima_di: null });
  appuntamento = {
    id: visita,
    barbiere_id: mockLuigi,
    barbiere: 'Luigi',
    servizio_id: 'taglio',
    servizio: 'Taglio',
    prezzo_centesimi: 1800,
    inizio: '2026-12-10T08:30:00+00:00',
    fine: '2026-12-10T09:00:00+00:00',
    stato: 'svolto',
    creato_il: '2026-12-02T17:04:00+00:00',
    aggiornato_il: '2026-12-10T09:30:05.123456+00:00',
    confermato_il: '2026-12-10T09:30:05.123456+00:00',
    cliente: { tipo: 'app', id: marco, nome: 'Marco', cognome: 'Rossi', tagli: 14, mancati: 0 },
    carta,
    storico: [],
  };
  mockRpc.mockReset().mockImplementation(async (nome, p) => {
    if (nome === 'scheda_cliente') {
      return rottaScheda ? { data: null, error: rottaScheda } : ok(scheda);
    }
    if (nome === 'storico_cliente') return pagine(p as Json);
    if (nome === 'appuntamento_salone') return ok(appuntamento);
    if (nome === 'salone_correggi_presenza') {
      if (risposte[nome]) return risposte[nome](p as Json);
      return ok({ timbro: 'tolto', versione: '2026-12-10T10:00:00+00:00' });
    }
    if (nome === 'salone_nuovo_appuntamento') return ok('nuovo1');
    if (nome in risposte) return risposte[nome]!(p as Json);
    return { data: null, error: new Error(`funzione ${nome} non prevista`) };
  });
});

let client: QueryClient;
async function apri(initialUrl: string) {
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  await renderRouter(
    {
      _layout: () => (
        <GestureHandlerRootView style={{ flex: 1 }}>
          <Slot />
        </GestureHandlerRootView>
      ),
      '(gestionale)/_layout': () => (
        <Tabs screenOptions={{ headerShown: false }}>
          <Tabs.Screen name="agenda" />
          <Tabs.Screen name="clienti" />
        </Tabs>
      ),
      '(gestionale)/agenda/_layout': LayoutAgenda,
      '(gestionale)/agenda/index': () => <Text>il giorno</Text>,
      '(gestionale)/agenda/[id]': Dettaglio,
      '(gestionale)/clienti/_layout': LayoutClienti,
      '(gestionale)/clienti/index': () => <Text>elenco dei clienti</Text>,
      '(gestionale)/clienti/[id]': Scheda,
      '(gestionale)/clienti/prenota': Prenota,
    },
    { initialUrl, wrapper },
  );
}
afterEach(() => client?.clear());

describe('la scheda', () => {
  it('dice chi è, cosa ha in programma, la carta e lo storico', async () => {
    const apriLink = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await apri(`/clienti/${marco}`);
    expect(await screen.findByText('Marco Rossi')).toBeOnTheScreen();
    expect(screen.getByTestId('scheda-riga')).toHaveTextContent('Cliente dal 2023, 14 tagli');
    expect(screen.getByTestId('riquadro-prossimo')).toHaveTextContent(
      /Gio 17 dic, 17:30.*Taglio con Luigi/,
    );
    expect(screen.getByTestId('riquadro-mancati')).toHaveTextContent(/1 volta/);
    expect(screen.getByLabelText(/Carta fedeltà, 8 timbri su 10/)).toBeOnTheScreen();
    expect(await screen.findByText('Gio 19 nov, 11:00 · Dario')).toBeOnTheScreen();
    expect(screen.getByText('+1 timbro')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('chiama-cliente'));
    await fireEvent.press(screen.getByTestId('whatsapp-cliente'));
    expect(apriLink.mock.calls.map(([u]) => u)).toEqual([
      'tel:+393331234567',
      'https://wa.me/393331234567',
    ]);
    apriLink.mockRestore();
  });

  it('carta piena: dice il premio e che i tagli non danno timbri', async () => {
    scheda = { ...scheda, carta: { ...carta, timbri: 0, premi_pronti: [premio] } };
    await apri(`/clienti/${marco}`);
    expect(await screen.findByTestId('premio-pronto')).toHaveTextContent(
      'Sconto pronto: 20% di sconto su un prodotto a scelta. Finché non lo usa, i tagli non danno timbri.',
    );
    // Quanti timbri sono lo dice già la carta: niente riquadro "10 di 10".
    expect(screen.queryByTestId('riquadro-timbri')).toBeNull();
  });

  it('chi non può vedere il numero ha le ultime tre cifre e niente Chiama', async () => {
    scheda = { ...scheda, telefono: null, prossimo: null, mancati: 0 };
    await apri(`/clienti/${marco}`);
    expect(await screen.findByTestId('scheda-telefono')).toHaveTextContent(
      'Telefono che finisce con 567',
    );
    expect(screen.queryByTestId('chiama-cliente')).toBeNull();
    expect(screen.getByTestId('riquadro-prossimo')).toHaveTextContent(/Nessuno/);
  });

  it('senza app, senza telefono e senza storia', async () => {
    scheda = {
      ...scheda,
      tipo: 'senza_app',
      cognome: null,
      telefono: null,
      telefono_finale: null,
      tagli: 0,
    };
    pagine = () => ok({ righe: [], prima_di: null });
    await apri(`/clienti/${marco}`);
    expect(await screen.findByTestId('scheda-riga')).toHaveTextContent('Senza app, nessun taglio');
    expect(screen.getByTestId('scheda-telefono')).toHaveTextContent('Senza telefono');
    expect(await screen.findByText('Ancora nessun appuntamento.')).toBeOnTheScreen();
  });

  it('un id falso non chiede niente al server', async () => {
    await apri('/clienti/1%27%20or%201=1');
    expect(await screen.findByTestId('cliente-non-trovato')).toBeOnTheScreen();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('il cliente sparisce mentre la scheda è aperta: i suoi dati escono dallo schermo', async () => {
    await apri(`/clienti/${marco}`);
    await screen.findByText('Marco Rossi');
    rottaScheda = rifiuto('non_trovato');
    await act(async () => {
      await client.invalidateQueries({ queryKey: chiaviGestionale.schede('u1') });
    });
    expect(await screen.findByTestId('cliente-non-trovato')).toBeOnTheScreen();
    expect(screen.queryByText('Marco Rossi')).toBeNull();
    expect(screen.queryByTestId('prenota-per')).toBeNull();
  });

  it('una carta illeggibile è un errore, mai numeri inventati', async () => {
    scheda = { ...scheda, carta: { ...carta, timbri: null } };
    await apri(`/clienti/${marco}`);
    expect(await screen.findByTestId('scheda-errore', {}, { timeout: 15000 })).toBeOnTheScreen();
  }, 20000);
});

it('lo storico va avanti a pagine; una riga arrivata due volte vale una; un errore si riprova', async () => {
  let rotta = true;
  pagine = (p) => {
    if (!p.prima_di) {
      return ok({
        righe: [taglio('a1', '2026-11-19T10:00:00+00:00')],
        prima_di: '2026-11-19T10:00:00+00:00',
      });
    }
    if (rotta) return { data: null, error: rifiuto('parametri_non_validi') };
    return ok({
      righe: [
        taglio('a1', '2026-11-19T10:00:00+00:00'),
        taglio('a2', '2025-10-01T09:00:00+00:00', { stato: 'mancato', timbro: 'no' }),
      ],
      prima_di: null,
    });
  };
  await apri(`/clienti/${marco}`);
  await fireEvent.press(await screen.findByTestId('storia-altri'));
  const errore = await screen.findByTestId('storia-altri-errore');
  expect(screen.getAllByText('+1 timbro')).toHaveLength(1);
  rotta = false;
  await fireEvent.press(within(errore).getByText('Riprova'));
  expect(await screen.findByText('Mer 1 ott 2025, 11:00 · Dario')).toBeOnTheScreen();
  // Il riquadro dei conteggi e la riga dello storico.
  expect(screen.getAllByText('Non venuto')).toHaveLength(2);
  expect(screen.getAllByText('+1 timbro')).toHaveLength(1);
  expect(screen.queryByTestId('storia-altri')).toBeNull();
});

it('"Prenota per Marco": cliente già scelto, si salva e si torna alla sua scheda riletta', async () => {
  await apri(`/clienti/${marco}`);
  await fireEvent.press(await screen.findByText('Prenota per Marco'));
  expect(await screen.findByTestId('salva-appuntamento')).toBeOnTheScreen();
  expect(screen).toHavePathname('/clienti/prenota');
  await fireEvent.press(screen.getByTestId('riga-servizio'));
  await fireEvent.press(screen.getByTestId('servizio-taglio'));
  await fireEvent.press(screen.getByTestId('riga-quando'));
  await fireEvent.press(screen.getByTestId('orario-17:30'));
  const prima = chiamate('scheda_cliente').length;
  await fireEvent.press(screen.getByTestId('salva-appuntamento'));
  await waitFor(() => expect(screen).toHavePathname(`/clienti/${marco}`));
  expect(chiamate('salone_nuovo_appuntamento')).toHaveLength(1);
  expect(JSON.stringify(chiamate('salone_nuovo_appuntamento')[0])).toContain(marco);
  expect(chiamate('scheda_cliente').length).toBeGreaterThan(prima);
});

describe('dal dettaglio di un appuntamento', () => {
  it('"Carta fedeltà" apre la scheda; indietro c’è l’elenco e l’agenda è rimasta pulita', async () => {
    await apri(`/agenda/${visita}`);
    const riga = await screen.findByTestId('riga-carta');
    expect(riga).toHaveTextContent(/8 di 10/);
    await fireEvent.press(riga);
    await waitFor(() => expect(screen).toHavePathname(`/clienti/${marco}`));
    expect(await screen.findByTestId('scheda-riga')).toBeOnTheScreen();
    await act(async () => router.back());
    expect(screen).toHavePathname('/clienti');
    await act(async () => router.navigate('/agenda'));
    expect(screen).toHavePathname('/agenda');
    expect(screen.queryByTestId('dettaglio-agenda')).toBeNull();
  });

  it('confermato: "Correggi" al posto di "non venuto", e dice che fine fa il timbro', async () => {
    await apri(`/agenda/${visita}`);
    await fireEvent.press(await screen.findByTestId('correggi'));
    expect(screen.queryByTestId('non-venuto')).toBeNull();
    await fireEvent.press(screen.getByTestId('correzione-conferma'));
    expect(
      await screen.findByText('Marco Rossi: segnato come non venuto, timbro tolto.'),
    ).toBeOnTheScreen();
    expect(chiamate('salone_correggi_presenza')).toEqual([
      expect.objectContaining({ venuto: false }),
    ]);
    expect(JSON.stringify(chiamate('salone_correggi_presenza')[0])).toContain('05.123456');
  });

  it('senza cliente la riga della carta non c’è', async () => {
    appuntamento = { ...appuntamento, cliente: null, carta: null };
    await apri(`/agenda/${visita}`);
    expect(await screen.findByTestId('dettaglio-agenda')).toBeOnTheScreen();
    expect(screen.queryByTestId('riga-carta')).toBeNull();
  });
});

describe('chi non ha l’app e non vuole la carta', () => {
  const senzaApp = (campi: Json = {}) => ({
    ...scheda,
    tipo: 'senza_app',
    candidati: [],
    ...campi,
  });
  const tolta = { carta: null, senza_carta_dal: '2026-12-10T09:00:00+00:00' };

  it('dice cosa si cancella, la toglie una volta sola e la scheda resta', async () => {
    scheda = senzaApp();
    risposte.salone_carta_senza_app = () => {
      scheda = { ...scheda, ...tolta };
      return ok({ carta: null, senza_carta_dal: tolta.senza_carta_dal });
    };
    await apri(`/clienti/${marco}`);
    await fireEvent.press(await screen.findByText('Non vuole la carta'));
    expect(screen.getByTestId('anteprima-senza-carta')).toHaveTextContent(
      'Gli 8 timbri si cancellano e i prossimi tagli non danno timbri. Gli appuntamenti restano. Se cambia idea, la carta riparte da zero.',
    );
    const conferma = screen.getByTestId('conferma-senza-carta');
    await fireEvent.press(conferma);
    await fireEvent.press(conferma);
    expect(await screen.findByText('Carta tolta, con i suoi timbri.')).toBeOnTheScreen();
    expect(chiamate('salone_carta_senza_app')).toEqual([{ cliente: marco, con_carta: false }]);
    expect(await screen.findByTestId('senza-carta')).toHaveTextContent(
      'Non vuole la carta (gio 10 dic): i suoi tagli non danno timbri.',
    );
    expect(screen.queryByTestId('muovi-timbri')).toBeNull();
    expect(screen.getByTestId('scheda-storia')).toBeOnTheScreen();
  });

  it('cambia idea: la carta torna da zero', async () => {
    scheda = senzaApp(tolta);
    risposte.salone_carta_senza_app = () => {
      scheda = { ...scheda, carta: { ...carta, timbri: 0 }, senza_carta_dal: null };
      return ok({});
    };
    await apri(`/clienti/${marco}`);
    await fireEvent.press(await screen.findByText('Ridai la carta'));
    expect(screen.getByTestId('anteprima-senza-carta')).toHaveTextContent(/riparte da zero/);
    await fireEvent.press(screen.getByTestId('conferma-senza-carta'));
    expect(await screen.findByText('Ha di nuovo la carta, da zero timbri.')).toBeOnTheScreen();
    expect(chiamate('salone_carta_senza_app')).toEqual([{ cliente: marco, con_carta: true }]);
    expect(await screen.findByTestId('muovi-timbri')).toBeOnTheScreen();
  });

  it('risposta persa: la domanda non si capovolge e si può ripetere', async () => {
    scheda = senzaApp();
    let persa = true;
    risposte.salone_carta_senza_app = () => {
      scheda = { ...scheda, ...tolta };
      return persa ? { data: null, error: new TypeError('Failed to fetch') } : ok({});
    };
    await apri(`/clienti/${marco}`);
    await fireEvent.press(await screen.findByText('Non vuole la carta'));
    await fireEvent.press(screen.getByTestId('conferma-senza-carta'));
    expect(await screen.findByText(/Non sappiamo se è arrivato/)).toBeOnTheScreen();
    expect(screen.getByText('Sì, togli la carta')).toBeOnTheScreen();
    persa = false;
    await fireEvent.press(screen.getByTestId('conferma-senza-carta'));
    expect(await screen.findByText('Carta tolta, con i suoi timbri.')).toBeOnTheScreen();
    expect(chiamate('salone_carta_senza_app')).toEqual([
      { cliente: marco, con_carta: false },
      { cliente: marco, con_carta: false },
    ]);
  });

  it('la scheda sparita nel frattempo: lo dice; senza rete non parte', async () => {
    scheda = senzaApp();
    risposte.salone_carta_senza_app = () => ({ data: null, error: rifiuto('non_trovato') });
    await apri(`/clienti/${marco}`);
    await fireEvent.press(await screen.findByText('Non vuole la carta'));
    await act(async () => segnaEsitoLettura(new TypeError('Failed to fetch')));
    expect(screen.getByText('Senza rete la carta non si può cambiare.')).toBeOnTheScreen();
    expect(screen.getByTestId('conferma-senza-carta')).toBeDisabled();
    await act(async () => segnaEsitoLettura(null));
    await fireEvent.press(screen.getByTestId('conferma-senza-carta'));
    expect(await screen.findByText(/Questo cliente non c’è più/)).toBeOnTheScreen();
  });

  it('chi ha l’app non ha il pulsante', async () => {
    await apri(`/clienti/${marco}`);
    await screen.findByTestId('muovi-timbri');
    expect(screen.queryByTestId('cambia-senza-carta')).toBeNull();
  });
});

describe('timbri e premi a mano', () => {
  const rete = { data: null, error: new TypeError('Failed to fetch') };
  const piena = () => ({ ...carta, timbri: 0, premi_pronti: [premio] });
  const apriTimbri = async () => {
    await apri(`/clienti/${marco}`);
    await fireEvent.press(await screen.findByTestId('muovi-timbri'));
  };

  it('dice cosa succederà, poi com’è andata; un doppio tocco manda una richiesta', async () => {
    let arriva = (_: Risposta) => {};
    risposte.salone_muovi_timbri = () => new Promise((fatto) => (arriva = fatto));
    await apriTimbri();
    expect(screen.getByTestId('anteprima-timbri')).toHaveTextContent(
      'La carta passa da 8 a 9 su 10.',
    );
    await fireEvent.press(screen.getByTestId('passo-piu'));
    expect(screen.getByTestId('anteprima-timbri')).toHaveTextContent(/si riempie/);
    const conferma = screen.getByTestId('conferma-timbri');
    await fireEvent.press(conferma);
    await fireEvent.press(conferma);
    const letture = chiamate('scheda_cliente').length;
    await act(async () => arriva(ok({ timbri: 0, premi_pronti: 1, persi: 0 })));
    expect(
      await screen.findByText('2 timbri aggiunti. La carta è piena e lo sconto è pronto.'),
    ).toBeOnTheScreen();
    expect(chiamate('salone_muovi_timbri')).toEqual([
      { cliente: marco, quanti: 2, richiesta: expect.stringMatching(/^uuid-/) },
    ]);
    expect(chiamate('scheda_cliente').length).toBeGreaterThan(letture);
    expect(screen.queryByTestId('pannello-timbri')).toBeNull();
  });

  it('risposta persa: si ripete solo uguale, con lo stesso id; riaprendo l’id è nuovo', async () => {
    let persa = true;
    risposte.salone_muovi_timbri = () =>
      persa ? rete : ok({ timbri: 7, premi_pronti: 0, persi: 0 });
    await apriTimbri();
    await fireEvent.press(screen.getByText('Togli'));
    await fireEvent.press(screen.getByTestId('conferma-timbri'));
    expect(await screen.findByText(/Non sappiamo se è arrivato/)).toBeOnTheScreen();
    expect(screen.queryByTestId('quanti-timbri')).toBeNull();
    persa = false;
    await fireEvent.press(screen.getByTestId('conferma-timbri'));
    expect(await screen.findByText('1 timbro tolto. La carta è a 7 su 10.')).toBeOnTheScreen();
    const [prima, seconda] = chiamate('salone_muovi_timbri');
    expect(seconda).toEqual(prima);
    expect(prima).toMatchObject({ quanti: -1 });
    await fireEvent.press(screen.getByTestId('muovi-timbri'));
    await fireEvent.press(screen.getByTestId('conferma-timbri'));
    expect(chiamate('salone_muovi_timbri')[2]!.richiesta).not.toBe(prima!.richiesta);
  });

  it('chi esce senza sapere com’è andata legge di controllare', async () => {
    risposte.salone_muovi_timbri = () => rete;
    await apriTimbri();
    await fireEvent.press(screen.getByTestId('conferma-timbri'));
    await screen.findByText(/Non sappiamo se è arrivato/);
    await fireEvent.press(screen.getByText('Lascia com’è'));
    expect(await screen.findByText(/Prima di riprovare guarda la carta/)).toBeOnTheScreen();
  });

  it('la rete cade con un pannello aperto: il pulsante spento dice perché', async () => {
    scheda = { ...scheda, carta: piena() };
    await apri(`/clienti/${marco}`);
    await fireEvent.press(await screen.findByTestId('muovi-timbri'));
    await act(async () => segnaEsitoLettura(new TypeError('Failed to fetch')));
    expect(screen.getByText('Senza rete i timbri non si possono cambiare.')).toBeOnTheScreen();
    expect(screen.getByTestId('conferma-timbri')).toBeDisabled();
    await act(async () => segnaEsitoLettura(null));
    expect(screen.queryByText('Senza rete i timbri non si possono cambiare.')).toBeNull();
    await fireEvent.press(screen.getByText('Lascia com’è'));
    await fireEvent.press(screen.getByTestId('usa-premio'));
    await act(async () => segnaEsitoLettura(new TypeError('Failed to fetch')));
    expect(screen.getByText('Senza rete lo sconto non si può usare.')).toBeOnTheScreen();
    expect(screen.getByTestId('conferma-premio')).toBeDisabled();
  });

  it('a carta piena si può solo togliere; un rifiuto si legge e si può cambiare numero', async () => {
    scheda = { ...scheda, carta: piena() };
    risposte.salone_muovi_timbri = () => ({ data: null, error: rifiuto('nessun_timbro') });
    await apriTimbri();
    expect(screen.queryByText('Aggiungi')).toBeNull();
    await fireEvent.press(screen.getByTestId('conferma-timbri'));
    expect(await screen.findByText(/non ci sono abbastanza timbri/)).toBeOnTheScreen();
    expect(screen.getByTestId('quanti-timbri')).toBeOnTheScreen();
  });

  it('la carta si riempie con il pannello aperto: resta solo "Togli"', async () => {
    await apriTimbri();
    expect(screen.getByText('Aggiungi 1 timbro')).toBeOnTheScreen();
    scheda = { ...scheda, carta: piena() };
    await act(async () => {
      await client.invalidateQueries({ queryKey: chiaviGestionale.schede('u1') });
    });
    expect(await screen.findByText('Togli 1 timbro')).toBeOnTheScreen();
  });

  it('"Usa il premio senza QR": chiede, usa quel premio e lo dice', async () => {
    scheda = { ...scheda, carta: piena() };
    risposte.salone_usa_premio = () => ok({ usato_il: 'x', ripetuta: false });
    await apri(`/clienti/${marco}`);
    await fireEvent.press(await screen.findByTestId('usa-premio'));
    expect(screen.getByText('20% di sconto su un prodotto a scelta.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('conferma-premio'));
    expect(
      await screen.findByText('Segnato come usato: applica lo sconto a Marco.'),
    ).toBeOnTheScreen();
    expect(chiamate('salone_usa_premio')).toEqual([{ premio_id: 'premio1' }]);
  });

  it('dallo storico: "Rimetti il premio" dice cosa si perde, "Correggi" cambia l’appuntamento', async () => {
    pagine = () =>
      ok({
        righe: [
          {
            tipo: 'premio_usato',
            premio_id: 'premio9',
            quando: '2026-12-01T10:00:00+00:00',
            sconto_percento: 20,
            testo: 'x',
            modo: 'qr',
            chi: 'Dario R.',
          },
          // Un uso di prima, già rimesso: si legge, ma non si tocca (rimetterebbe quello sopra).
          {
            tipo: 'premio_usato',
            premio_id: 'premio9',
            quando: '2026-11-30T10:00:00+00:00',
            sconto_percento: 20,
            testo: 'x',
            modo: 'a_mano',
            chi: 'Dario R.',
            rimesso: true,
          },
          taglio('a1', '2026-11-19T10:00:00+00:00'),
          taglio('a2', '2026-11-12T10:00:00+00:00', { stato: 'annullato', confermato: false }),
          taglio('a3', '2026-11-05T10:00:00+00:00', { versione: null }),
        ],
        prima_di: null,
      });
    risposte.salone_rimetti_premio = () => ({ data: null, error: rifiuto('oltre_limite') });
    await apri(`/clienti/${marco}`);
    expect(await screen.findByText(/poi rimesso/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /Sconto usato.*Rimetti/ }));
    expect(screen.getByTestId('anteprima-rimetti')).toHaveTextContent(/Gli 8 timbri presi dopo/);
    await fireEvent.press(screen.getByTestId('conferma-premio'));
    expect(await screen.findByText(/può rimetterlo solo il proprietario/)).toBeOnTheScreen();
    expect(chiamate('salone_rimetti_premio')).toEqual([{ premio_id: 'premio9' }]);

    const correggibili = screen.getAllByRole('button', { name: /Correggi$/ });
    expect(correggibili).toHaveLength(1);
    await fireEvent.press(correggibili[0]!);
    await fireEvent.press(screen.getByTestId('correzione-conferma'));
    expect(
      await screen.findByText('Marco: segnato come non venuto, timbro tolto.'),
    ).toBeOnTheScreen();
  });

  it('"Correggi" su un appuntamento di un altro barbiere: dice chi può farlo', async () => {
    risposte.salone_correggi_presenza = () => ({ data: null, error: rifiuto('non_tuo') });
    await apri(`/clienti/${marco}`);
    await fireEvent.press(await screen.findByRole('button', { name: /Correggi$/ }));
    await fireEvent.press(screen.getByTestId('correzione-conferma'));
    expect(await screen.findByText(/^È di un altro barbiere/)).toBeOnTheScreen();
  });
});
