// Chiusure e assenze (schermate 38, 41, 42): periodi e testi (giornate intere, ore, 24:00, cambio
// dell'ora), messaggio uguale a quello del postino, elenco del proprietario (conteggi, festività
// già chiuse o da chiudere, a metà) e del barbiere (sola lettura, nessuna festività), nuova
// chiusura (senza appuntamenti, clienti senza app, oltre il tetto delle email, doppio tocco,
// stallo 40P01 ripetuto una volta in silenzio, prenotazioni in arrivo), riepilogo (Chiama solo
// per chi è da chiamare, riapertura in corso e futura, chiusura sparita).
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Linking } from 'react-native';

import { clientFinto, type Esito } from '@/aiuti-test/client-supabase-finto';
import RiepilogoChiusuraPagina from '@/app/(gestionale)/salone/chiusure/[id]';
import Chiusure from '@/app/(gestionale)/salone/chiusure/index';
import NuovaChiusuraPagina from '@/app/(gestionale)/salone/chiusure/nuova';
import { creaClientDati } from '@/lib/dati/client';
import {
  azzeraStatoRete,
  chiudiEAnnulla,
  dividiChiusure,
  erroreDelSalone,
  festivitaDaProporre,
  messaggioChiusura,
  periodoChiusura,
  segnaEsitoLettura,
  testoPeriodoChiusura,
  testoRigaChiusura,
  titoloChiudi,
  type Chiusura,
} from '@/lib/gestionale';
import { useRuolo, type StatoRuolo } from '@/lib/ruolo';
import { supabase, type ClientSupabase } from '@/lib/supabase';
import { tema } from '@/theme';

const mockNavigazione = { isFocused: jest.fn(() => true) };
const mockParametri: Record<string, string | undefined> = {};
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

const fuso = 'Europe/Rome';

// ---------------------------------------------------------------------------------------------
// Funzioni pure

describe('periodi e testi', () => {
  it('giornate intere: dalla mezzanotte del primo giorno a quella dopo l’ultimo', () => {
    const p = periodoChiusura({ dal: '2026-12-10', al: '2026-12-11', ore: null }, fuso);
    expect(p?.inizio.toISOString()).toBe('2026-12-09T23:00:00.000Z');
    expect(p?.fine.toISOString()).toBe('2026-12-11T23:00:00.000Z');
  });

  it('con le ore: dalle del primo giorno, alle dell’ultimo; 24:00 è la mezzanotte dopo', () => {
    const p = periodoChiusura(
      { dal: '2026-12-10', al: '2026-12-10', ore: { dalle: 15 * 60, alle: 19 * 60 + 30 } },
      fuso,
    );
    expect(p?.inizio.toISOString()).toBe('2026-12-10T14:00:00.000Z');
    expect(p?.fine.toISOString()).toBe('2026-12-10T18:30:00.000Z');
    const mezzanotte = periodoChiusura(
      { dal: '2026-12-10', al: '2026-12-10', ore: { dalle: 20 * 60, alle: 24 * 60 } },
      fuso,
    );
    expect(mezzanotte?.fine.toISOString()).toBe('2026-12-10T23:00:00.000Z');
  });

  it('fine prima dell’inizio, o un’ora che non esiste (ora legale): niente periodo', () => {
    expect(
      periodoChiusura(
        { dal: '2026-12-10', al: '2026-12-10', ore: { dalle: 600, alle: 540 } },
        fuso,
      ),
    ).toBeNull();
    // Domenica 28 marzo 2027 alle 2:30 a Roma non esiste.
    expect(
      periodoChiusura(
        { dal: '2027-03-28', al: '2027-03-28', ore: { dalle: 150, alle: 600 } },
        fuso,
      ),
    ).toBeNull();
    // Il giorno del cambio dura 23 ore: le giornate intere vanno lo stesso.
    const p = periodoChiusura({ dal: '2027-03-28', al: '2027-03-28', ore: null }, fuso);
    expect((p!.fine.getTime() - p!.inizio.getTime()) / 3_600_000).toBe(23);
  });

  it('testi del periodo, con l’anno solo se non è questo', () => {
    const d = (s: string) => new Date(s);
    expect(
      testoPeriodoChiusura(
        d('2026-12-09T23:00:00Z'),
        d('2026-12-11T23:00:00Z'),
        fuso,
        '2026-12-09',
      ),
    ).toBe('Gio 10 – ven 11 dicembre');
    expect(
      testoPeriodoChiusura(
        d('2026-12-24T23:00:00Z'),
        d('2026-12-25T23:00:00Z'),
        fuso,
        '2026-12-09',
      ),
    ).toBe('Ven 25 dicembre');
    expect(
      testoPeriodoChiusura(
        d('2026-12-30T23:00:00Z'),
        d('2027-01-02T23:00:00Z'),
        fuso,
        '2026-12-09',
      ),
    ).toBe('Gio 31 dicembre – sab 2 gennaio 2027');
    expect(
      testoPeriodoChiusura(
        d('2026-12-10T14:00:00Z'),
        d('2026-12-10T18:30:00Z'),
        fuso,
        '2026-12-09',
      ),
    ).toBe('Gio 10 dicembre, 15:00 – 19:30');
  });

  it('il pulsante dice giorni e clienti', () => {
    const due = { dal: '2026-12-10', al: '2026-12-11', ore: null };
    expect(titoloChiudi(due, 9)).toBe('Chiudi 2 giorni e avvisa 9 clienti');
    expect(titoloChiudi(due, 0)).toBe('Chiudi 2 giorni');
    expect(titoloChiudi({ ...due, al: '2026-12-10' }, 1)).toBe(
      'Chiudi 1 giorno e avvisa 1 cliente',
    );
    expect(titoloChiudi({ ...due, ore: { dalle: 0, alle: 60 } }, 2)).toBe(
      'Chiudi quelle ore e avvisa 2 clienti',
    );
  });

  it('riga dell’elenco: conteggi e motivo per il proprietario, niente per il barbiere', () => {
    const base: Chiusura = {
      id: 'c',
      barbiereId: 'b',
      inizio: new Date(),
      fine: new Date(),
      motivo: '',
      conteggi: { avvisati: 6, riprenotato: 3, daChiamare: 2, anonimi: 0 },
    };
    expect(testoRigaChiusura(base, 'Luigi')).toBe(
      'Luigi assente: 9 clienti avvisati, 2 da chiamare',
    );
    expect(
      testoRigaChiusura(
        {
          ...base,
          barbiereId: null,
          motivo: 'Natale',
          conteggi: { ...base.conteggi!, avvisati: 0, riprenotato: 0, daChiamare: 0 },
        },
        null,
      ),
    ).toBe('Salone chiuso: Natale, nessun appuntamento annullato');
    expect(testoRigaChiusura({ ...base, motivo: null, conteggi: null }, 'Luigi')).toBe(
      'Luigi assente',
    );
  });

  it('il messaggio è quello del postino, mai il motivo', () => {
    const adesso = new Date('2026-12-09T08:41:00Z');
    expect(
      messaggioChiusura(
        { inizio: new Date('2026-12-10T16:30:00Z'), barbiere: 'Luigi', servizio: 'Taglio' },
        fuso,
        adesso,
      ),
    ).toEqual({
      titolo: 'Appuntamento annullato',
      corpo:
        'Domani Luigi non c’è: salta il tuo appuntamento delle 17:30 (Taglio). Riprenota dall’app o chiamaci.',
    });
    expect(
      messaggioChiusura(
        { inizio: new Date('2027-01-04T00:30:00Z'), barbiere: 'Luigi', servizio: 'Barba' },
        fuso,
        adesso,
      ).corpo,
    ).toBe(
      'Lunedì 4 gennaio 2027 Luigi non c’è: salta il tuo appuntamento dell’1:30 (Barba). Riprenota dall’app o chiamaci.',
    );
  });

  it('festività: a dicembre l’anno dopo; negli altri mesi prima quest’anno, poi l’anno dopo se non ha chiusure del salone', () => {
    const salone2027: Chiusura = {
      id: 'x',
      barbiereId: null,
      inizio: new Date('2027-01-01T00:00:00+01:00'),
      fine: new Date('2027-01-02T00:00:00+01:00'),
      motivo: null,
      conteggi: null,
    };
    const salone2026: Chiusura = {
      ...salone2027,
      id: 'y',
      inizio: new Date('2026-08-15T00:00:00+02:00'),
      fine: new Date('2026-08-16T00:00:00+02:00'),
    };
    expect(festivitaDaProporre('2026-12-14', [salone2027], fuso)).toBe(2027);
    expect(festivitaDaProporre('2026-12-14', [], fuso)).toBe(2027);
    // App usata per la prima volta a giugno: le feste che restano di quest'anno.
    expect(festivitaDaProporre('2026-06-14', [], fuso)).toBe(2026);
    expect(festivitaDaProporre('2026-06-14', [salone2027], fuso)).toBe(2026);
    expect(festivitaDaProporre('2026-06-14', [{ ...salone2026, barbiereId: 'b' }], fuso)).toBe(
      2026,
    );
    // Quest'anno già chiuso: l'anno dopo, finché non ha chiusure del salone.
    expect(festivitaDaProporre('2026-06-14', [salone2026], fuso)).toBe(2027);
    expect(festivitaDaProporre('2026-06-14', [salone2026, salone2027], fuso)).toBeNull();
    expect(
      festivitaDaProporre('2026-06-14', [salone2026, { ...salone2027, barbiereId: 'b' }], fuso),
    ).toBe(2027);
  });

  it('rete caduta mentre chiude: se la chiusura c’è già è fatta, niente doppione', async () => {
    const inizio = new Date('2026-12-09T23:00:00Z');
    const fine = new Date('2026-12-11T23:00:00Z');
    const rete = { data: null, error: { message: 'TypeError: Network request failed' } };
    const trovata = {
      data: [
        {
          id: 'altra',
          barbiere_id: 'b',
          inizio: inizio.toISOString(),
          fine: '2026-12-12T23:00:00Z',
        },
        { id: 'fatta', barbiere_id: 'b', inizio: inizio.toISOString(), fine: fine.toISOString() },
      ],
      error: null,
    };
    const rpc = jest.fn().mockResolvedValueOnce(rete).mockResolvedValueOnce(trovata);
    const c = { rpc } as unknown as ClientSupabase;
    await expect(chiudiEAnnulla(c, { barbiere: 'b', inizio, fine })).resolves.toBe('fatta');
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenLastCalledWith('chiusure_salone', {
      dal: '2026-12-08',
      al: '2026-12-12',
    });

    // Non c'è: resta l'errore di rete (niente è stato chiuso).
    rpc.mockReset().mockResolvedValueOnce(rete).mockResolvedValueOnce({ data: [], error: null });
    await expect(chiudiEAnnulla(c, { barbiere: null, inizio, fine })).rejects.toBe(rete.error);

    // Nemmeno la verifica riesce: non si sa, lo si dice.
    rpc.mockReset().mockResolvedValueOnce(rete).mockResolvedValueOnce(rete);
    const errore = await chiudiEAnnulla(c, { barbiere: 'b', inizio, fine }).catch((e) => e);
    expect(erroreDelSalone(errore)).toMatchObject({
      codice: 'esito_incerto',
      titolo: 'Non sappiamo se la chiusura è stata fatta',
    });

    // Un rifiuto del server non si verifica: è sicuro che non ha chiuso.
    rpc.mockReset().mockResolvedValueOnce({
      data: null,
      error: { code: 'P0001', hint: 'riprova', message: 'x' },
    });
    await expect(chiudiEAnnulla(c, { barbiere: 'b', inizio, fine })).rejects.toMatchObject({
      hint: 'riprova',
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('uno stallo (40P01) si ripete una volta in silenzio, il secondo no', async () => {
    const stallo = { data: null, error: { code: '40P01', message: 'deadlock' } };
    const rpc = jest
      .fn()
      .mockResolvedValueOnce(stallo)
      .mockResolvedValueOnce({ data: 'nuova', error: null });
    const c = { rpc } as unknown as ClientSupabase;
    const periodo = { barbiere: 'b', inizio: new Date(), fine: new Date() };
    await expect(chiudiEAnnulla(c, periodo)).resolves.toBe('nuova');
    expect(rpc).toHaveBeenCalledTimes(2);
    rpc.mockReset().mockResolvedValue(stallo);
    await expect(chiudiEAnnulla(c, periodo)).rejects.toMatchObject({ code: '40P01' });
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------------------------
// Schermate

function ruolo(proprietario: boolean, barbiereId: string | null = null) {
  jest.mocked(useRuolo).mockReturnValue({
    stato: 'staff',
    ruolo: { proprietario, barbiereId },
  } as StatoRuolo);
}

const luigi = 'b-luigi';
const chiusuraLuigi = {
  id: 'c-luigi',
  barbiere_id: luigi,
  inizio: '2026-12-09T23:00:00+00:00',
  fine: '2026-12-11T23:00:00+00:00',
  motivo: 'Visita',
  conteggi: { avvisati: 6, riprenotato: 1, da_chiamare: 2, anonimi: 0 },
};

type Rpc = (argomenti: Record<string, unknown>) => Esito | Promise<Esito>;

/** Il backend: le funzioni rispondono con `risposte[nome]`; le altre con un elenco vuoto. */
function backend(risposte: Record<string, Rpc> = {}) {
  const finto = clientFinto({
    barbieri: { data: [{ id: luigi, nome: 'Luigi', attivo: true }], error: null },
    orari_settimanali: {
      data: [
        {
          barbiere_id: luigi,
          periodo_id: null,
          giorno_settimana: 4,
          inizio: '15:00:00',
          fine: '19:30:00',
        },
      ],
      error: null,
    },
    periodi_orario: { data: [], error: null },
    impostazioni_salone: { data: { fuso_orario: fuso }, error: null },
  });
  const rpc = jest.fn((nome: string, argomenti?: Record<string, unknown>) => {
    const risposta = risposte[nome];
    const esito = Promise.resolve(risposta ? risposta(argomenti ?? {}) : { data: [], error: null });
    // Come il costruttore di supabase-js: la lettura si può annullare.
    return Object.assign(esito, { abortSignal: () => esito });
  });
  jest.mocked(supabase).mockReturnValue({ ...finto.client, rpc } as never);
  return rpc;
}

async function apri(schermata: ReactNode) {
  const client = creaClientDati();
  const predefinite = client.getDefaultOptions();
  client.setDefaultOptions({ ...predefinite, queries: { ...predefinite.queries, retry: false } });
  await render(<QueryClientProvider client={client}>{schermata}</QueryClientProvider>);
  return client;
}

const nessunaFesta: Rpc = () => ({ data: [], error: null });

beforeEach(() => {
  jest.clearAllMocks();
  azzeraStatoRete();
  ruolo(true);
  for (const k of Object.keys(mockParametri)) delete mockParametri[k];
  // Mercoledì 9 dicembre 2026, 9:41 a Roma.
  jest.useFakeTimers({ now: new Date('2026-12-09T08:41:00Z'), advanceTimers: true });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('elenco delle chiusure', () => {
  it('finita in questo minuto è già tra le passate, finisce tra un minuto no', () => {
    const adesso = new Date('2026-12-09T08:41:00Z');
    const fino = (id: string, fine: string) =>
      ({ id, inizio: new Date('2026-12-08T23:00:00Z'), fine: new Date(fine) }) as Chiusura;
    const { prossime, passate } = dividiChiusure(
      [
        fino('scorsa', '2026-12-09T08:41:00Z'),
        fino('accorciata', '2026-12-09T08:41:59.9Z'),
        fino('ancora', '2026-12-09T08:42:00Z'),
      ],
      adesso,
    );
    expect(prossime.map((c) => c.id)).toEqual(['ancora']);
    expect(passate.map((c) => c.id)).toEqual(['scorsa', 'accorciata']);
  });

  it('proprietario: conteggi, motivo, riepilogo al tocco e "Aggiungi"', async () => {
    backend({
      chiusure_salone: () => ({ data: [chiusuraLuigi], error: null }),
      festivita_proposte: nessunaFesta,
    });
    await apri(<Chiusure />);
    await screen.findByText('Gio 10 – ven 11 dicembre');
    expect(
      screen.getByText('Luigi assente: Visita, 7 clienti avvisati, 2 da chiamare'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('chiusura-c-luigi'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/salone/chiusure/[id]',
      params: { id: 'c-luigi' },
    });
    await fireEvent.press(screen.getByTestId('aggiungi-chiusura'));
    expect(router.push).toHaveBeenCalledWith('/salone/chiusure/nuova');
    // Festività già chiuse tutte: la sezione non c'è.
    expect(screen.queryByTestId('festivita')).toBeNull();
  });

  it('barbiere: sola lettura, senza motivi né conteggi, nessuna festività', async () => {
    ruolo(false, 'b-dario');
    const rpc = backend({
      chiusure_salone: () => ({
        data: [{ ...chiusuraLuigi, motivo: null, conteggi: null }],
        error: null,
      }),
    });
    await apri(<Chiusure />);
    await screen.findByText('Luigi assente');
    expect(screen.queryByTestId('aggiungi-chiusura')).toBeNull();
    expect(screen.queryByRole('button', { name: /Gio 10/ })).toBeNull();
    expect(rpc.mock.calls.some(([nome]) => nome === 'festivita_proposte')).toBe(false);
  });

  it('nessuna chiusura; le passate si leggono solo aperte', async () => {
    const rpc = backend({ festivita_proposte: nessunaFesta });
    await apri(<Chiusure />);
    await screen.findByText('Nessuna chiusura in programma.');
    const letture = () => rpc.mock.calls.filter(([nome]) => nome === 'chiusure_salone').length;
    expect(letture()).toBe(1);
    await fireEvent.press(screen.getByTestId('mostra-passate'));
    await screen.findByText('Nessuna chiusura nell’ultimo anno.');
    expect(letture()).toBe(2);
  });

  it('festività: tolta una, chiude le altre una per volta, con il nome', async () => {
    const feste = [
      { giorno: '2027-01-01', nome: 'Capodanno' },
      { giorno: '2027-01-06', nome: 'Epifania' },
      { giorno: '2027-04-25', nome: 'Festa della Liberazione' },
    ];
    let chiuse: typeof feste = [];
    const rpc = backend({
      festivita_proposte: () => ({
        data: feste.filter((f) => !chiuse.includes(f)),
        error: null,
      }),
      chiudi_e_annulla: (a) => {
        chiuse = [...chiuse, feste.find((f) => f.nome === a.motivo)!];
        return { data: `c-${String(a.motivo)}`, error: null };
      },
    });
    await apri(<Chiusure />);
    await screen.findByText('Festività del 2027');
    await fireEvent.press(screen.getByTestId('festa-2027-01-06'));
    const pulsante = screen.getByRole('button', { name: 'Chiudi 2 giorni di festa' });
    await fireEvent.press(pulsante);
    await fireEvent.press(pulsante);
    await screen.findByText('Fatto: 2 giorni di festa chiusi.');
    const chiamate = rpc.mock.calls.filter(([nome]) => nome === 'chiudi_e_annulla');
    expect(chiamate.map(([, a]) => a)).toEqual([
      expect.objectContaining({
        barbiere_id: null,
        motivo: 'Capodanno',
        inizio: '2026-12-31T23:00:00.000Z',
        fine: '2027-01-01T23:00:00.000Z',
      }),
      expect.objectContaining({ barbiere_id: null, motivo: 'Festa della Liberazione' }),
    ]);
  });

  it('festività: un errore a metà dice quante sono chiuse', async () => {
    let n = 0;
    backend({
      festivita_proposte: () => ({
        data: [
          { giorno: '2027-01-01', nome: 'Capodanno' },
          { giorno: '2027-01-06', nome: 'Epifania' },
        ],
        error: null,
      }),
      chiudi_e_annulla: () =>
        ++n === 1
          ? { data: 'c-1', error: null }
          : { data: null, error: { code: 'P0001', hint: 'riprova', message: 'riprova' } },
    });
    await apri(<Chiusure />);
    await fireEvent.press(await pulsanteAcceso('Chiudi 2 giorni di festa'));
    await screen.findByText(/Ne abbiamo chiusi 1: riprova per gli altri\./);
  });

  it('festività: senza rete il pulsante è spento e si legge perché', async () => {
    backend({
      festivita_proposte: () => ({
        data: [{ giorno: '2027-01-01', nome: 'Capodanno' }],
        error: null,
      }),
    });
    await apri(<Chiusure />);
    await pulsanteAcceso('Chiudi 1 giorno di festa');
    await act(async () => segnaEsitoLettura({ message: 'Network request failed' }));
    expect(screen.getByText('Senza rete non si chiude: si può solo guardare.')).toBeOnTheScreen();
    expect(screen.getByTestId('chiudi-festivita')).toBeDisabled();
  });
});

const anteprima = (righe: unknown[], extra: Record<string, number> = {}) => ({
  data: {
    appuntamenti: righe,
    totale: righe.length,
    con_app: 0,
    senza_app: 0,
    email: 0,
    email_oggi: 0,
    email_domani: 0,
    da_chiamare: 0,
    ...extra,
  },
  error: null,
});

const coinvolto = (id: string, avviso: string, conApp = true) => ({
  id,
  barbiere_id: luigi,
  barbiere: 'Luigi',
  inizio: '2026-12-10T16:30:00+00:00',
  fine: '2026-12-10T17:00:00+00:00',
  servizio: 'Taglio',
  cliente: 'Anna R.',
  con_app: conApp,
  avviso,
});

// Il pulsante c'è già, spento e con lo stesso titolo, mentre l'anteprima si legge: toccarlo in quel
// momento non fa niente, quindi si aspetta che sia acceso.
async function pulsanteAcceso(name: string) {
  await waitFor(() => expect(screen.getByRole('button', { name })).toBeEnabled());
  return screen.getByRole('button', { name });
}

describe('nuova chiusura', () => {
  beforeEach(() => {
    mockParametri.barbiere = luigi;
    mockParametri.dal = '2026-12-10';
    mockParametri.al = '2026-12-11';
  });

  it('senza appuntamenti: lo dice e chiude senza avvisare nessuno', async () => {
    const rpc = backend({
      anteprima_chiusura: () => anteprima([]),
      chiudi_e_annulla: () => ({ data: 'c-nuova', error: null }),
    });
    await apri(<NuovaChiusuraPagina />);
    await screen.findByText('Niente da annullare');
    const chiudi = screen.getByRole('button', { name: 'Chiudi 2 giorni' });
    await fireEvent.press(chiudi);
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/salone/chiusure/[id]',
        params: { id: 'c-nuova' },
      }),
    );
    expect(rpc).toHaveBeenCalledWith('chiudi_e_annulla', {
      barbiere_id: luigi,
      inizio: '2026-12-09T23:00:00.000Z',
      fine: '2026-12-11T23:00:00.000Z',
      motivo: '',
    });
  });

  it('con clienti senza app e oltre il tetto delle email: lo dice prima, con chi sono', async () => {
    backend({
      anteprima_chiusura: () =>
        anteprima(
          [
            coinvolto('a1', 'notifica'),
            coinvolto('a2', 'nessuno', false),
            coinvolto('a3', 'email_domani'),
          ],
          { email_domani: 1, da_chiamare: 1 },
        ),
    });
    await apri(<NuovaChiusuraPagina />);
    await screen.findByText('3 da annullare');
    expect(
      screen.getByRole('button', { name: 'Chiudi 2 giorni e avvisa 3 clienti' }),
    ).toBeOnTheScreen();
    expect(screen.getByText(/1 email parte domani mattina/)).toBeOnTheScreen();
    expect(screen.getByText(/1 cliente non riceve l’avviso in tempo/)).toBeOnTheScreen();
    expect(
      screen.getByText(/Domani Luigi non c’è: salta il tuo appuntamento delle 17:30/),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('vedi-chi-sono'));
    expect(screen.getByText(' · Da chiamare')).toBeOnTheScreen();
    expect(screen.getByText(' · Email domani mattina')).toBeOnTheScreen();
  });

  it('doppio tocco su "Chiudi": una chiusura sola', async () => {
    let finisci: (e: Esito) => void = () => undefined;
    const rpc = backend({
      anteprima_chiusura: () => anteprima([coinvolto('a1', 'notifica')]),
      chiudi_e_annulla: () => new Promise<Esito>((r) => (finisci = r)),
    });
    await apri(<NuovaChiusuraPagina />);
    const chiudi = await screen.findByRole('button', {
      name: 'Chiudi 2 giorni e avvisa 1 cliente',
    });
    await fireEvent.press(chiudi);
    await fireEvent.press(chiudi);
    finisci({ data: 'c-1', error: null });
    await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
    expect(rpc.mock.calls.filter(([nome]) => nome === 'chiudi_e_annulla')).toHaveLength(1);
  });

  it('stallo una volta: ripete in silenzio e chiude', async () => {
    let n = 0;
    backend({
      anteprima_chiusura: () => anteprima([]),
      chiudi_e_annulla: () =>
        ++n === 1
          ? { data: null, error: { code: '40P01', message: 'deadlock detected' } }
          : { data: 'c-2', error: null },
    });
    await apri(<NuovaChiusuraPagina />);
    await fireEvent.press(await pulsanteAcceso('Chiudi 2 giorni'));
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(screen.queryByText(/Non è andata a buon fine/)).toBeNull();
  });

  it('prenotazioni in arrivo proprio in quei giorni: lo dice, niente è chiuso', async () => {
    backend({
      anteprima_chiusura: () => anteprima([]),
      chiudi_e_annulla: () => ({
        data: null,
        error: { code: 'P0001', hint: 'riprova', message: 'riprova' },
      }),
    });
    await apri(<NuovaChiusuraPagina />);
    await fireEvent.press(await pulsanteAcceso('Chiudi 2 giorni'));
    await screen.findByText(/Stanno arrivando prenotazioni in quei giorni/);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('risposta persa: se la chiusura c’è già si va al riepilogo; se non si sa, lo dice', async () => {
    const rete = { data: null, error: { message: 'TempoScaduto: Tempo massimo superato' } };
    let elenco: Esito = { data: [], error: null };
    backend({
      anteprima_chiusura: () => anteprima([]),
      chiudi_e_annulla: () => rete,
      chiusure_salone: (a) => (a.dal === '2026-12-08' ? elenco : { data: [], error: null }),
    });
    elenco = rete;
    await apri(<NuovaChiusuraPagina />);
    await fireEvent.press(await pulsanteAcceso('Chiudi 2 giorni'));
    await screen.findByText(/Non sappiamo se la chiusura è stata fatta/);
    expect(screen.queryByText(/niente è stato chiuso/)).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();

    elenco = {
      data: [
        {
          id: 'fatta',
          barbiere_id: luigi,
          inizio: '2026-12-09T23:00:00.000Z',
          fine: '2026-12-11T23:00:00.000Z',
        },
      ],
      error: null,
    };
    await fireEvent.press(screen.getByRole('button', { name: 'Chiudi 2 giorni' }));
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/salone/chiusure/[id]',
        params: { id: 'fatta' },
      }),
    );
  });

  it('solo alcune ore: parte dall’ultima fascia di quel giorno; ore già passate rifiutate', async () => {
    mockParametri.dal = '2026-12-09';
    mockParametri.al = '2026-12-09';
    const rpc = backend({ anteprima_chiusura: () => anteprima([]) });
    await apri(<NuovaChiusuraPagina />);
    await screen.findByText('Nessun appuntamento in quel giorno: nessun cliente da avvisare.');
    await fireEvent.press(screen.getByTestId('solo-alcune-ore'));
    // Mercoledì Luigi non lavora: tutto il giorno, che non è ancora finito.
    await screen.findByText('Niente da annullare');
    const ultima = rpc.mock.calls.filter(([n]) => n === 'anteprima_chiusura').at(-1)?.[1];
    expect(ultima).toMatchObject({
      inizio: '2026-12-08T23:00:00.000Z',
      fine: '2026-12-09T23:00:00.000Z',
    });
  });
});

const riepilogo = (
  stati: string[],
  fine = '2026-12-11T23:00:00+00:00',
  inizio = '2026-12-09T23:00:00+00:00',
) => ({
  data: {
    id: 'c-luigi',
    barbiere_id: luigi,
    inizio,
    fine,
    motivo: '',
    creata_il: '2026-12-08T18:00:00+00:00',
    conteggi: {
      avvisati: stati.filter((s) => s === 'avvisato').length,
      riprenotato: stati.filter((s) => s === 'riprenotato').length,
      da_chiamare: stati.filter((s) => s === 'da_chiamare').length,
      anonimi: 0,
    },
    appuntamenti: stati.map((stato, i) => ({
      appuntamento_id: `a${i}`,
      inizio: '2026-12-10T16:30:00+00:00',
      barbiere: 'Luigi',
      servizio: 'Taglio',
      nome: `Cliente ${i}`,
      telefono: '+393331234567',
      con_app: i !== 1,
      stato,
    })),
  },
  error: null,
});

describe('riepilogo della chiusura', () => {
  beforeEach(() => {
    mockParametri.id = 'c-luigi';
  });

  it('tre numeri, stati, e "Chiama" solo per chi è da chiamare', async () => {
    const apriUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    backend({ riepilogo_chiusura: () => riepilogo(['riprenotato', 'da_chiamare', 'avvisato']) });
    await apri(<RiepilogoChiusuraPagina />);
    await screen.findByTestId('riepilogo-frase');
    expect(screen.getByLabelText('1 avvisato')).toBeOnTheScreen();
    expect(screen.getByLabelText('1 ha riprenotato')).toBeOnTheScreen();
    expect(screen.getByLabelText('1 da chiamare')).toBeOnTheScreen();
    expect(screen.queryByText(/l’ha letto/i)).toBeNull();
    expect(screen.queryByTestId('chiama-a0')).toBeNull();
    expect(screen.queryByTestId('chiama-a2')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Chiama Cliente 1' }));
    expect(apriUrl).toHaveBeenCalledWith('tel:+393331234567');
    // Il numero sotto il nome solo per chi è da chiamare (anteprima 42), e il riquadro col filo oro.
    expect(screen.getByTestId('recapito-a1')).toHaveTextContent('+39 333 123 4567');
    expect(screen.queryByTestId('recapito-a0')).toBeNull();
    expect(screen.queryByTestId('recapito-a2')).toBeNull();
    expect(screen.getByTestId('numero-da-chiamare')).toHaveStyle({
      borderColor: tema.colori.oro,
    });
    expect(screen.getByTestId('numero-avvisati')).toHaveStyle({ borderColor: tema.colori.bordo });
  });

  it('da chiamare senza telefono: lo dice, senza "Chiama"; ore sole: "in quelle ore"', async () => {
    const r = riepilogo(['da_chiamare'], '2026-12-10T18:30:00+00:00', '2026-12-10T14:00:00+00:00');
    r.data.appuntamenti[0]!.telefono = null as unknown as string;
    backend({ riepilogo_chiusura: () => r });
    await apri(<RiepilogoChiusuraPagina />);
    await screen.findByTestId('riepilogo-frase');
    expect(screen.getByTestId('recapito-a0')).toHaveTextContent('Nessun telefono');
    expect(screen.queryByTestId('chiama-a0')).toBeNull();
    expect(screen.getByTestId('riepilogo-frase')).toHaveTextContent(
      'Luigi assente: gio 10 dicembre, 15:00 – 19:30. In quelle ore non si prenota con Luigi.',
    );
    expect(screen.getByRole('button', { name: 'Riapri i giorni di Luigi' })).toBeOnTheScreen();
  });

  it('in corso da riaprire: si accorcia fino ad adesso e resta', async () => {
    const rpc = backend({
      riepilogo_chiusura: () =>
        riepilogo([], '2026-12-11T23:00:00+00:00', '2026-12-08T23:00:00+00:00'),
      riapri_chiusura: () => ({ data: 'accorciata', error: null }),
    });
    await apri(<RiepilogoChiusuraPagina />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Riapri i giorni di Luigi da adesso' }),
    );
    await screen.findByText(/Da adesso gli orari tornano prenotabili/);
    await fireEvent.press(screen.getByTestId('conferma-riapri'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('riapri_chiusura', { chiusura_id: 'c-luigi' }),
    );
    // Accorciata esiste ancora: il riepilogo si rilegge.
    const letture = () => rpc.mock.calls.map(([nome]) => nome);
    await waitFor(() =>
      expect(letture().slice(letture().indexOf('riapri_chiusura'))).toContain('riepilogo_chiusura'),
    );
    expect(router.back).not.toHaveBeenCalled();
  });

  it('riaperta a metà minuto: dice subito che è finita, senza aspettare lo scatto', async () => {
    // Le 9:41:20 a Roma: l'ora della pagina è 9:41:00, la nuova fine le 9:41:20.
    jest.setSystemTime(new Date('2026-12-09T08:41:20Z'));
    let fine = '2026-12-11T23:00:00+00:00';
    const rpc = backend({
      riepilogo_chiusura: () => riepilogo([], fine, '2026-12-08T23:00:00+00:00'),
      riapri_chiusura: () => {
        fine = '2026-12-09T08:41:20.35+00:00';
        return { data: 'accorciata', error: null };
      },
    });
    await apri(<RiepilogoChiusuraPagina />);
    await fireEvent.press(await screen.findByTestId('riapri'));
    const conferma = await screen.findByTestId('conferma-riapri');
    // Un secondo tocco nello stesso momento non manda un'altra richiesta.
    await act(async () => {
      fireEvent.press(conferma);
      fireEvent.press(conferma);
    });
    expect(await screen.findByTestId('riepilogo-finita')).toBeOnTheScreen();
    expect(screen.queryByTestId('riapri')).toBeNull();
    expect(new Date().getTime()).toBeLessThan(new Date('2026-12-09T08:42:00Z').getTime());
    expect(rpc.mock.calls.filter(([nome]) => nome === 'riapri_chiusura')).toHaveLength(1);
  });

  it('futura: riaperta si cancella e si torna indietro; finita: niente da riaprire', async () => {
    const rpc = backend({
      riepilogo_chiusura: () => riepilogo([]),
      riapri_chiusura: () => ({ data: 'cancellata', error: null }),
    });
    await apri(<RiepilogoChiusuraPagina />);
    await fireEvent.press(await screen.findByTestId('riapri'));
    await fireEvent.press(await screen.findByTestId('conferma-riapri'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    // Il riepilogo appena cancellato non si richiede: il server risponderebbe 400.
    const letture = rpc.mock.calls.map(([nome]) => nome);
    expect(letture.slice(letture.indexOf('riapri_chiusura'))).not.toContain('riepilogo_chiusura');
  });

  it('senza rete non si riapre, e si legge perché', async () => {
    backend({ riepilogo_chiusura: () => riepilogo([]) });
    await apri(<RiepilogoChiusuraPagina />);
    await screen.findByTestId('riapri');
    await act(async () => segnaEsitoLettura({ message: 'Network request failed' }));
    expect(screen.getByText('Senza rete non si riapre: si può solo guardare.')).toBeOnTheScreen();
    expect(screen.getByTestId('riapri')).toBeDisabled();
  });

  it('finita: niente "riapri"', async () => {
    backend({
      riepilogo_chiusura: () =>
        riepilogo([], '2026-12-05T23:00:00+00:00', '2026-12-04T23:00:00+00:00'),
    });
    await apri(<RiepilogoChiusuraPagina />);
    await screen.findByText('È finita: gli orari sono di nuovo prenotabili.');
    expect(screen.queryByTestId('riapri')).toBeNull();
  });

  it('una chiusura che non c’è più', async () => {
    backend({
      riepilogo_chiusura: () => ({
        data: null,
        error: { code: 'P0001', hint: 'non_trovato', message: 'non trovata' },
      }),
    });
    await apri(<RiepilogoChiusuraPagina />);
    await screen.findByText('Chiusura non trovata.');
  });

  it('un indirizzo rovinato (non è un uuid, 22P02): "non trovata", senza riprovare', async () => {
    let letture = 0;
    backend({
      riepilogo_chiusura: () => {
        letture += 1;
        return {
          data: null,
          error: { code: '22P02', message: 'invalid input syntax for type uuid: "ciao"' },
        };
      },
    });
    mockParametri.id = 'ciao';
    await apri(<RiepilogoChiusuraPagina />);
    await screen.findByText('Chiusura non trovata.');
    expect(letture).toBe(1);
  });
});
