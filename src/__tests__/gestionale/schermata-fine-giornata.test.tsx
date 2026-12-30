// "Chi è venuto?" con il router vero, la cache vera e il database finto: cosa si vede, cosa parte e
// cosa resta dopo una conferma, una rilettura, un errore.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router, Slot, useLocalSearchParams } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import type { ReactNode } from 'react';

import * as Pagina from '@/app/(gestionale)/agenda/fine-giornata';
import { AvvisoGiornate, CardFineGiornata } from '@/components/fine-giornata';
import { azzeraStatoRete } from '@/lib/gestionale';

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
// Giovedì 10 dicembre 2026, 20:00 a Roma.
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: () => new Date('2026-12-10T19:00:00Z'),
}));
jest.mock('@/lib/salone', () => ({
  ...jest.requireActual('@/lib/salone'),
  useSalone: () => ({ data: { fuso: 'Europe/Rome' }, isError: false, refetch: jest.fn() }),
}));
let mockProprietario = true;
jest.mock('@/lib/ruolo', () => ({
  ...jest.requireActual('@/lib/ruolo'),
  useRuolo: () => ({
    stato: 'staff',
    ruolo: { proprietario: mockProprietario, barbiereId: 'b1' },
  }),
}));

const oggi = '2026-12-10';
const riga = (id: string, campi: Json = {}): Json => ({
  id,
  inizio: '2026-12-10T14:00:00+00:00',
  fine: '2026-12-10T14:30:00+00:00',
  barbiere_id: 'b1',
  barbiere: 'Luigi',
  cliente_id: `c-${id}`,
  cliente: `Cliente ${id}`,
  servizio: 'Taglio',
  stato: 'prenotato',
  confermato: false,
  prende_timbro: true,
  carta_piena: false,
  versione: '2026-12-01T10:00:00.123456+00:00',
  ...campi,
});
const esitoVuoto = {
  venuti: 0,
  non_venuti: 0,
  timbri: 0,
  premi: 0,
  carta_piena: 0,
  restano: 0,
  saltati: [],
};

/** Il database finto: i giorni, le righe di ognuno e cosa rispondono le scritture. */
let giornate: Json[];
let oltre: Json[];
let righe: Record<string, Json[]>;
let campiGiorno: Json;
let conferma: (p: Json) => Risposta | Promise<Risposta>;
let correggi: (p: Json) => Risposta;
let letturaRotta: boolean;

const ok = (data: unknown): Risposta => ({ data, error: null });
const chiamate = (nome: string) => mockRpc.mock.calls.filter(([n]) => n === nome).map(([, p]) => p);

beforeEach(() => {
  azzeraStatoRete();
  mockProprietario = true;
  giornate = [{ giorno: oggi, da_confermare: 2, giorni_rimasti: 7 }];
  oltre = [];
  righe = { [oggi]: [riga('1'), riga('2', { barbiere_id: 'b2', barbiere: 'Dario' })] };
  campiGiorno = {};
  conferma = () => ok(esitoVuoto);
  correggi = () => ok({ timbro: 'nessuno', versione: '2026-12-10T19:00:00+00:00' });
  letturaRotta = false;
  mockRpc.mockReset().mockImplementation(async (nome, p) => {
    if (nome === 'giornate_da_confermare') return ok({ giornate, oltre_limite: oltre });
    if (nome === 'fine_giornata') {
      if (letturaRotta) return { data: null, error: { code: 'P0001', hint: 'boh' } };
      const giorno = String(p?.giorno);
      return ok({
        giorno,
        si_puo: true,
        giorni_rimasti: 7,
        non_iniziati: 0,
        appuntamenti: righe[giorno] ?? [],
        ...campiGiorno,
      });
    }
    if (nome === 'conferma_giornata') return conferma(p as Json);
    if (nome === 'salone_correggi_presenza') return correggi(p as Json);
    return { data: null, error: new Error(`funzione ${nome} non prevista`) };
  });
});

function AgendaFinta() {
  const { giorno } = useLocalSearchParams<{ giorno?: string }>();
  return (
    <>
      <AvvisoGiornate attiva scelto={giorno ?? null} />
      <CardFineGiornata />
    </>
  );
}

let client: QueryClient;
async function apri(indirizzo = `/agenda/fine-giornata?giorno=${oggi}`) {
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  await renderRouter(
    {
      _layout: () => <Slot />,
      'agenda/index': AgendaFinta,
      clienti: CardFineGiornata,
      'agenda/fine-giornata': Pagina,
    },
    { initialUrl: indirizzo, wrapper },
  );
}
afterEach(() => client?.clear());

const conto = () => screen.getByTestId('fine-giornata-conto');
type Elemento = Parameters<typeof fireEvent>[0];
/** Nei test nessuno misura la pagina: l'elenco finisce a `finoA` punti, il piede è alto 90. */
async function misura(finoA = 200) {
  const alto = (y: number, height: number) => ({ nativeEvent: { layout: { y, height } } });
  const elenco = screen.queryByTestId('fine-giornata-righe');
  if (elenco) await fireEvent(elenco, 'layout', alto(finoA, 0));
  const fisso = screen.queryByTestId('modulo-piede')?.children[0] as unknown as Elemento;
  await fireEvent(fisso ?? screen.getByTestId('modulo-piede-scorre'), 'layout', alto(0, 90));
}
const premiConferma = () => fireEvent.press(screen.getByTestId('fine-giornata-conferma'));
async function confermaTutto() {
  await misura();
  await premiConferma();
}

describe('chi è venuto', () => {
  it('tutti venuti, se ne toglie uno, si conferma: parte una lista sola e si vede l esito', async () => {
    let rispondi = (_: Risposta) => {};
    conferma = () => new Promise((fatto) => (rispondi = fatto));
    await apri();
    await screen.findByText('Cliente 1');
    expect(conto()).toHaveTextContent('2 timbri');
    await fireEvent.press(screen.getByTestId('scelta-2-nonVenuto'));
    expect(conto()).toHaveTextContent('1 timbro, 1 non venuto');
    await confermaTutto();
    await confermaTutto(); // doppio tocco
    await act(async () =>
      rispondi(ok({ ...esitoVuoto, venuti: 1, non_venuti: 1, timbri: 1, premi: 1 })),
    );
    const esito = await screen.findByTestId('fine-giornata-esito');
    expect(esito).toHaveTextContent(/Giornata confermata\..*1 sconto pronto, 1 non venuto/);
    expect(chiamate('conferma_giornata')).toEqual([
      { giorno: oggi, venuti: ['1'], non_venuti: ['2'] },
    ]);
  });

  it('se il primo cliente finirebbe sotto il pulsante, il pulsante sta in fondo alla lista', async () => {
    await apri();
    await screen.findByText('Cliente 1');
    // Finché il suo posto non si conosce il pulsante non si vede e non si tocca.
    await premiConferma();
    expect(chiamate('conferma_giornata')).toHaveLength(0);
    await misura(5000);
    expect(screen.queryByTestId('modulo-piede')).toBeNull();
    expect(screen.getByTestId('modulo-piede-scorre')).toBeOnTheScreen();
    await premiConferma();
    await screen.findByTestId('fine-giornata-esito');
    expect(chiamate('conferma_giornata')).toHaveLength(1);
  });

  it('la carta piena è scritta sulla riga e non entra nei timbri', async () => {
    righe[oggi] = [riga('1'), riga('2', { prende_timbro: false, carta_piena: true })];
    await apri();
    await screen.findByText('Cliente 1');
    expect(screen.getByText('Carta piena')).toBeOnTheScreen();
    expect(conto()).toHaveTextContent('1 timbro, 1 carta piena');
  });

  it('sessanta righe: ci sono tutte e partono tutte', async () => {
    righe[oggi] = Array.from({ length: 60 }, (_, i) => riga(`r${i}`));
    await apri();
    await screen.findByText('Cliente r59');
    expect(conto()).toHaveTextContent('60 timbri');
    await confermaTutto();
    await screen.findByTestId('fine-giornata-esito');
    expect((chiamate('conferma_giornata')[0]?.venuti as string[]).length).toBe(60);
  });

  it('con un barbiere scelto il pulsante lo dice e manda solo i suoi', async () => {
    conferma = () => ok({ ...esitoVuoto, venuti: 1, timbri: 1, restano: 1 });
    await apri();
    // Il nome e basta: quanti ne ha fatti ognuno non si conta (art. 4 dello Statuto dei lavoratori).
    await fireEvent.press(await screen.findByRole('radio', { name: 'Luigi' }));
    expect(screen.queryByText('Cliente 2')).toBeNull();
    await misura();
    await fireEvent.press(screen.getByText('Conferma Luigi'));
    const esito = await screen.findByTestId('fine-giornata-esito');
    expect(chiamate('conferma_giornata')).toEqual([
      { giorno: oggi, venuti: ['1'], non_venuti: [] },
    ]);
    expect(esito).toHaveTextContent(/Resta 1 appuntamento da confermare/);
    await fireEvent.press(screen.getByText('Rivedi'));
    expect(screen.getByText('Cliente 2')).toBeOnTheScreen();
  });

  it('una riga arrivata a metà è segnata nuova e le scelte fatte restano', async () => {
    await apri();
    await screen.findByText('Cliente 1');
    await fireEvent.press(screen.getByTestId('scelta-1-nonVenuto'));
    righe[oggi] = [...(righe[oggi] ?? []), riga('3')];
    await act(() => client.invalidateQueries());
    await screen.findByText('Cliente 3');
    expect(within(screen.getByTestId('presenza-3')).getByText('Nuovo')).toBeOnTheScreen();
    expect(within(screen.getByTestId('presenza-1')).queryByText(/Nuovo/)).toBeNull();
    expect(conto()).toHaveTextContent('2 timbri, 1 non venuto');
  });

  it('chi è stato saltato si vede con il motivo', async () => {
    conferma = () =>
      ok({ ...esitoVuoto, venuti: 1, timbri: 1, saltati: [{ id: '2', motivo: 'annullato' }] });
    await apri();
    await screen.findByText('Cliente 1');
    await confermaTutto();
    expect(await screen.findByText('Cliente 2: annullato nel frattempo')).toBeOnTheScreen();
  });

  it('risposta persa: lo dice, le scelte restano, e ripetere va bene', async () => {
    const persa = { data: null, error: { message: 'Network request failed' } };
    conferma = () => persa;
    await apri();
    await screen.findByText('Cliente 1');
    await fireEvent.press(screen.getByTestId('scelta-1-nonVenuto'));
    await confermaTutto();
    expect(await screen.findByText(/se la conferma era già arrivata/)).toBeOnTheScreen();
    expect(conto()).toHaveTextContent('1 timbro, 1 non venuto');
    conferma = () =>
      ok({
        ...esitoVuoto,
        saltati: [
          { id: '1', motivo: 'gia_confermato' },
          { id: '2', motivo: 'gia_confermato' },
        ],
      });
    await waitFor(() => expect(screen.getByTestId('fine-giornata-conferma')).toBeEnabled());
    await confermaTutto();
    expect(await screen.findByText('2 erano già confermati')).toBeOnTheScreen();
  });

  it('dopo la conferma le righe restano con Correggi, e la correzione usa la versione letta', async () => {
    righe[oggi] = [riga('1', { stato: 'svolto', confermato: true })];
    giornate = [];
    correggi = () => ok({ timbro: 'tolto', versione: '2026-12-10T19:00:00+00:00' });
    await apri();
    await fireEvent.press(await screen.findByTestId('correggi-1'));
    await fireEvent.press(await screen.findByTestId('correzione-conferma'));
    expect(
      await screen.findByText('Cliente 1: segnato come non venuto, timbro tolto.'),
    ).toBeOnTheScreen();
    expect(chiamate('salone_correggi_presenza')).toEqual([
      { appuntamento_id: '1', venuto: false, versione: '2026-12-01T10:00:00.123456+00:00' },
    ]);
  });
});

describe('giorni', () => {
  it('nessun appuntamento: lo dice e non c è niente da confermare', async () => {
    righe[oggi] = [];
    mockProprietario = false;
    await apri();
    await screen.findByText('Nessun appuntamento in questo giorno.');
    expect(screen.queryByTestId('fine-giornata-conferma')).toBeNull();
  });

  it('un giorno falso nell indirizzo apre il più vecchio da confermare', async () => {
    giornate = [
      { giorno: '2026-12-08', da_confermare: 1, giorni_rimasti: 5 },
      { giorno: oggi, da_confermare: 2, giorni_rimasti: 7 },
    ];
    righe['2026-12-08'] = [riga('v')];
    await apri('/agenda/fine-giornata?giorno=2026-02-31');
    expect(await screen.findByText('Martedì 8 dicembre')).toBeOnTheScreen();
    await screen.findByText('Cliente v');
    // Le frecce passano tra i giorni da confermare.
    await fireEvent.press(screen.getByTestId('fine-giornata-avanti'));
    expect(await screen.findByText('Oggi, giovedì 10 dicembre')).toBeOnTheScreen();
    await screen.findByText('Cliente 1');
    expect(chiamate('fine_giornata')).toEqual([{ giorno: '2026-12-08' }, { giorno: oggi }]);
  });

  it('futuro: si guarda e basta', async () => {
    campiGiorno = { si_puo: false, non_iniziati: 4 };
    await apri('/agenda/fine-giornata?giorno=2026-12-12');
    await screen.findByText('Questo giorno deve ancora venire.');
    expect(screen.queryByTestId('fine-giornata-conferma')).toBeNull();
  });

  it('oltre il limite il barbiere legge, il proprietario segna uno alla volta', async () => {
    campiGiorno = { si_puo: false, giorni_rimasti: -2 };
    mockProprietario = false;
    await apri();
    await screen.findByText(/chiedi al proprietario/);
    expect(screen.queryByTestId('correggi-1')).toBeNull();
    expect(screen.queryByTestId('scelta-1')).toBeNull();
    await screen.unmount();

    mockProprietario = true;
    correggi = () => ok({ timbro: 'dato', versione: '2026-12-10T19:00:00+00:00' });
    await apri();
    await fireEvent.press(await screen.findByTestId('correggi-1'));
    await fireEvent.press(await screen.findByTestId('correzione-venuto'));
    expect(
      await screen.findByText('Cliente 1: segnato come venuto, timbro dato.'),
    ).toBeOnTheScreen();
    expect(chiamate('conferma_giornata')).toEqual([]);
  });

  it('senza cliente la domanda non promette il timbro e l’esito dice che non c’è stato', async () => {
    righe[oggi] = [
      riga('1', { cliente: null, cliente_id: null, stato: 'mancato', confermato: true }),
    ];
    correggi = () => ok({ timbro: 'nessuno', versione: '2026-12-10T19:00:00+00:00' });
    await apri();
    await fireEvent.press(await screen.findByTestId('correggi-1'));
    expect(await screen.findByTestId('domanda-presenza')).toHaveTextContent(
      /Qui non c’è più il cliente: la carta non cambia\./,
    );
    expect(screen.queryByText(/prende il timbro/)).toBeNull();
    await fireEvent.press(screen.getByTestId('correzione-conferma'));
    expect(await screen.findByText(/quindi niente timbro/)).toBeOnTheScreen();
  });

  it('gli appuntamenti oltre il limite portano al loro giorno', async () => {
    oltre = [
      { appuntamento_id: 'x', inizio: '2026-11-20T09:00:00Z', cliente: 'Ivo T.', cliente_id: 'c' },
    ];
    await apri();
    await fireEvent.press(await screen.findByText('Ivo T.'));
    expect(await screen.findByText('Venerdì 20 novembre')).toBeOnTheScreen();
  });

  it('lettura fallita: Riprova', async () => {
    letturaRotta = true;
    await apri();
    await screen.findByTestId('fine-giornata-errore');
    letturaRotta = false;
    await fireEvent.press(screen.getByText('Riprova'));
    await screen.findByText('Cliente 1');
  });
});

describe('avviso in agenda e nella barra laterale', () => {
  it('porta al giorno più vecchio', async () => {
    giornate = [{ giorno: '2026-12-09', da_confermare: 2, giorni_rimasti: 1 }];
    righe['2026-12-09'] = [riga('v')];
    await apri('/agenda');
    const avviso = await screen.findByTestId('avviso-giornate');
    expect(avviso).toHaveTextContent(/Mercoledì 9: 2 da confermare/);
    expect(screen.getByTestId('card-fine-giornata')).toHaveTextContent(/Resta 1 giorno/);
    await fireEvent.press(within(avviso).getByText('Apri'));
    await screen.findByText('Cliente v');
    expect(router.canGoBack()).toBe(true);
  });

  describe('con più giorni da confermare', () => {
    beforeEach(() => {
      giornate = [
        { giorno: '2026-12-08', da_confermare: 1, giorni_rimasti: 5 },
        { giorno: '2026-12-09', da_confermare: 1, giorni_rimasti: 6 },
      ];
      righe['2026-12-08'] = [riga('martedi')];
      righe['2026-12-09'] = [riga('mercoledi')];
    });

    it.each([
      ['avviso, giorno scelto', '/agenda?giorno=2026-12-09', 'avviso', 'mercoledi'],
      ['avviso, nessun giorno scelto', '/agenda', 'avviso', 'martedi'],
      ['avviso, scelto uno già a posto', '/agenda?giorno=2026-12-05', 'avviso', 'martedi'],
      ['card, giorno scelto', '/agenda?giorno=2026-12-09', 'card', 'mercoledi'],
      ['card, da un altra pagina', '/clienti?giorno=2026-12-09', 'card', 'martedi'],
    ])('%s', async (_, indirizzo, da, cliente) => {
      await apri(indirizzo);
      if (da === 'avviso') {
        const giorno = cliente === 'martedi' ? 'martedì 8' : 'mercoledì 9';
        await fireEvent.press(
          await screen.findByRole('button', { name: `Apri ${giorno}. 2 giorni da confermare` }),
        );
      } else {
        await waitFor(() =>
          expect(screen.getByTestId('card-fine-giornata')).toHaveTextContent(/2 giorni/),
        );
        await fireEvent.press(screen.getByTestId('card-fine-giornata'));
      }
      expect(await screen.findByText(`Cliente ${cliente}`)).toBeOnTheScreen();
    });
  });

  it('oggi non finito: nessun avviso, la card resta', async () => {
    campiGiorno = { non_iniziati: 2 };
    await apri('/agenda');
    await waitFor(() => expect(chiamate('fine_giornata')).toHaveLength(1));
    expect(screen.queryByTestId('avviso-giornate')).toBeNull();
    expect(screen.getByText('Niente da confermare adesso.')).toBeOnTheScreen();
  });
});
