// Chiusure e assenze dal gestionale (PR 18) con il router e il database finti: elenco per
// proprietario e barbiere, festività (anche già chiuse e chiuse a metà), nuova chiusura con
// l'anteprima (nessun appuntamento, clienti senza app, email oltre il budget), alcune ore, doppio
// tocco su "Chiudi", stallo `40P01` ripetuto una volta in silenzio, errori del database, riepilogo
// con Chiama e riapertura (in corso, futura, finita), chiusura sparita, senza rete, barbiere deviato.
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Linking } from 'react-native';

import { clientFinto, type Esito, type Richiesta } from '@/aiuti-test/client-supabase-finto';
import RiepilogoRotta from '@/app/(gestionale)/salone/chiusure/[id]';
import ElencoRotta from '@/app/(gestionale)/salone/chiusure/index';
import NuovaRotta from '@/app/(gestionale)/salone/chiusure/nuova';
import { creaClientDati } from '@/lib/dati/client';
import { azzeraStatoRete, segnaEsitoLettura } from '@/lib/gestionale';
import { useRuolo, type StatoRuolo } from '@/lib/ruolo';
import { supabase } from '@/lib/supabase';

const mockParametri: Record<string, string | undefined> = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  Redirect: ({ href }: { href: string }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text>{`deviato a ${href}`}</Text>;
  },
  useNavigation: () => ({ isFocused: () => true }),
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
jest.mock('@/lib/salone', () => ({
  ...jest.requireActual('@/lib/salone'),
  useSalone: () => ({ data: { fuso: 'Europe/Rome' } }),
}));

// Lunedì 14 dicembre 2026, 11:00 a Roma.
const adesso = new Date('2026-12-14T10:00:00Z');

const righeBarbieri = [
  { id: 'b1', nome: 'Luigi G.', foto_percorso: null, attivo: true, ordine: 1 },
  { id: 'b2', nome: 'Marco', foto_percorso: null, attivo: true, ordine: 2 },
  { id: 'b3', nome: 'Dario', foto_percorso: null, attivo: false, ordine: 3 },
];

const chiusure = [
  // Giovedì 17 e venerdì 18, Luigi.
  {
    id: 'c1',
    barbiere_id: 'b1',
    inizio: '2026-12-16T23:00:00Z',
    fine: '2026-12-18T23:00:00Z',
    motivo: 'Ferie',
  },
  // Natale, tutto il salone.
  {
    id: 'c2',
    barbiere_id: null,
    inizio: '2026-12-24T23:00:00Z',
    fine: '2026-12-25T23:00:00Z',
    motivo: null,
  },
  // Passata: lunedì 30 novembre.
  {
    id: 'c0',
    barbiere_id: 'b2',
    inizio: '2026-11-29T23:00:00Z',
    fine: '2026-11-30T23:00:00Z',
    motivo: null,
  },
];

const riepilogo = {
  id: 'c1',
  barbiere_id: 'b1',
  inizio: '2026-12-16T23:00:00Z',
  fine: '2026-12-18T23:00:00Z',
  motivo: 'Ferie',
  creata_il: '2026-12-14T09:00:00Z',
  conteggi: { avvisati: 1, riprenotato: 1, da_chiamare: 1, anonimi: 0 },
  appuntamenti: [
    {
      appuntamento_id: 'a1',
      inizio: '2026-12-17T08:30:00Z',
      barbiere: 'Luigi G.',
      servizio: 'Sfumatura',
      nome: 'Luca Bianchi',
      telefono: '+393331234567',
      con_app: true,
      stato: 'riprenotato',
    },
    {
      appuntamento_id: 'a2',
      inizio: '2026-12-17T09:15:00Z',
      barbiere: 'Luigi G.',
      servizio: 'Taglio',
      nome: 'Andrea Pini',
      telefono: '+393337654321',
      con_app: false,
      stato: 'da_chiamare',
    },
    {
      appuntamento_id: 'a3',
      inizio: '2026-12-18T08:00:00Z',
      barbiere: 'Luigi G.',
      servizio: 'Barba',
      nome: 'Paolo G.',
      telefono: '+393330000000',
      con_app: true,
      stato: 'avvisato',
    },
  ],
};

const anteprimaVuota = {
  appuntamenti: [],
  totale: 0,
  con_app: 0,
  senza_app: 0,
  email: 0,
  email_oggi: 0,
  email_domani: 0,
};

const anteprimaPiena = {
  appuntamenti: [
    {
      id: 'a1',
      barbiere_id: 'b1',
      barbiere: 'Luigi',
      inizio: '2026-12-14T16:30:00Z',
      fine: '2026-12-14T17:00:00Z',
      servizio: 'Taglio',
      cliente: 'Anna R.',
      con_app: true,
    },
    {
      id: 'a2',
      barbiere_id: 'b1',
      barbiere: 'Luigi',
      inizio: '2026-12-14T17:00:00Z',
      fine: '2026-12-14T17:30:00Z',
      servizio: 'Barba',
      cliente: 'Bruno S.',
      con_app: false,
    },
    {
      id: 'a3',
      barbiere_id: 'b1',
      barbiere: 'Luigi',
      inizio: '2026-12-14T17:30:00Z',
      fine: '2026-12-14T18:00:00Z',
      servizio: 'Taglio',
      cliente: 'Carlo T.',
      con_app: true,
    },
  ],
  totale: 3,
  con_app: 2,
  senza_app: 1,
  email: 2,
  email_oggi: 0,
  email_domani: 2,
};

type Risposte = Partial<{
  chiusure: jest.Mock;
  riepilogo: jest.Mock;
  anteprima: jest.Mock;
  chiudi: jest.Mock;
  riapri: jest.Mock;
  festivita: jest.Mock;
}>;

const ok = (data: unknown): Esito => ({ data, error: null });
const rifiuto = (hint: string, code = 'P0001'): Esito => ({
  data: null,
  error: { code, hint, message: hint },
});

function backend(r: Risposte = {}) {
  const finto = clientFinto({
    servizi: ok([]),
    barbieri: ok(righeBarbieri),
    'rpc:chiusure_salone': (q: Richiesta) => (r.chiusure?.(q.valori) as Esito) ?? ok(chiusure),
    'rpc:riepilogo_chiusura': (q: Richiesta) => (r.riepilogo?.(q.valori) as Esito) ?? ok(riepilogo),
    'rpc:anteprima_chiusura': (q: Richiesta) =>
      (r.anteprima?.(q.valori) as Esito) ?? ok(anteprimaVuota),
    'rpc:chiudi_e_annulla': (q: Richiesta) => (r.chiudi?.(q.valori) as Esito) ?? ok('c9'),
    'rpc:riapri_chiusura': (q: Richiesta) => (r.riapri?.(q.valori) as Esito) ?? ok('cancellata'),
    'rpc:festivita_proposte': (q: Richiesta) =>
      (r.festivita?.(q.valori) as Esito) ??
      ok([
        { giorno: '2027-01-01', nome: 'Capodanno' },
        { giorno: '2027-01-06', nome: 'Epifania' },
      ]),
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
  return finto;
}

function ruolo(proprietario: boolean) {
  jest.mocked(useRuolo).mockReturnValue({
    stato: 'staff',
    ruolo: { proprietario, barbiereId: proprietario ? null : 'b2' },
  } as StatoRuolo);
}

async function apri(schermata: ReactNode) {
  const client = creaClientDati();
  const predefinite = client.getDefaultOptions();
  client.setDefaultOptions({ ...predefinite, queries: { ...predefinite.queries, retry: false } });
  await render(<QueryClientProvider client={client}>{schermata}</QueryClientProvider>);
  return client;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: adesso, advanceTimers: true });
  azzeraStatoRete();
  ruolo(true);
  for (const k of Object.keys(mockParametri)) delete mockParametri[k];
});

afterEach(() => {
  jest.useRealTimers();
});

describe('elenco delle chiusure', () => {
  it('proprietario: prossime con motivo e conteggi, tocco verso il riepilogo, aggiungi', async () => {
    backend();
    await apri(<ElencoRotta />);
    const riga = await screen.findByTestId('chiusura-c1');
    expect(screen.getByText('Gio 17 – ven 18 dicembre')).toBeOnTheScreen();
    expect(
      await screen.findByText('Luigi G. assente · Ferie · 3 clienti avvisati, 1 da chiamare'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Venerdì 25 dicembre')).toBeOnTheScreen();
    await fireEvent.press(riga);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/salone/chiusure/[id]',
      params: { id: 'c1' },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Aggiungi chiusura o assenza' }));
    expect(router.push).toHaveBeenCalledWith('/salone/chiusure/nuova');
  });

  it('le passate stanno chiuse sotto e non leggono il riepilogo', async () => {
    const finto = backend();
    await apri(<ElencoRotta />);
    await screen.findByTestId('chiusura-c1');
    expect(screen.queryByTestId('chiusura-c0')).toBeNull();
    await fireEvent.press(screen.getByTestId('mostra-passate'));
    expect(screen.getByTestId('chiusura-c0')).toBeOnTheScreen();
    expect(screen.getByText('Marco assente')).toBeOnTheScreen();
    const riepiloghi = finto.chiamate
      .filter((c) => c.tabella === 'rpc:riepilogo_chiusura')
      .map((c) => (c.argomenti[0] as { chiusura_id: string }).chiusura_id);
    expect(riepiloghi).not.toContain('c0');
  });

  it('barbiere: tutte in sola lettura, senza motivi, senza riepiloghi né festività', async () => {
    ruolo(false);
    const finto = backend({
      chiusure: jest.fn(() => ok(chiusure.map((c) => ({ ...c, motivo: null })))),
    });
    await apri(<ElencoRotta />);
    await screen.findByTestId('chiusura-c1');
    expect(screen.getByText('Luigi G. assente')).toBeOnTheScreen();
    expect(screen.queryByText(/Ferie/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Aggiungi chiusura o assenza' })).toBeNull();
    expect(screen.queryByTestId('festivita')).toBeNull();
    await fireEvent.press(screen.getByTestId('chiusura-c1'));
    expect(router.push).not.toHaveBeenCalled();
    expect(finto.chiamate.some((c) => c.tabella === 'rpc:riepilogo_chiusura')).toBe(false);
    expect(finto.chiamate.some((c) => c.tabella === 'rpc:festivita_proposte')).toBe(false);
  });

  it('skeleton finché la lettura non risponde', async () => {
    backend({ chiusure: jest.fn(() => new Promise<Esito>(() => undefined)) });
    await apri(<ElencoRotta />);
    expect(await screen.findByTestId('attesa-chiusure')).toBeOnTheScreen();
  });

  it('nessuna chiusura e "Riprova"', async () => {
    let risposta: Esito = rifiuto('imprevisto');
    backend({ chiusure: jest.fn(() => risposta) });
    await apri(<ElencoRotta />);
    expect(await screen.findByTestId('errore-chiusure')).toBeOnTheScreen();
    risposta = ok([]);
    await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));
    expect(await screen.findByTestId('chiusure-vuoto')).toBeOnTheScreen();
  });

  it('festività: già spuntate, se ne toglie una e si chiudono le altre', async () => {
    const chiudi = jest.fn(() => ok('cx'));
    backend({ chiudi });
    await apri(<ElencoRotta />);
    expect(await screen.findByText('Festività del 2027')).toBeOnTheScreen();
    await fireEvent.press(await screen.findByTestId('festa-2027-01-06'));
    await fireEvent.press(
      screen.getByRole('button', { name: 'Chiudi il salone in 1 giorno di festa' }),
    );
    await fireEvent.press(await screen.findByTestId('conferma-festivita'));
    await waitFor(() => expect(chiudi).toHaveBeenCalledTimes(1));
    expect(chiudi).toHaveBeenCalledWith({
      barbiere_id: null,
      inizio: '2026-12-31T23:00:00.000Z',
      fine: '2027-01-01T23:00:00.000Z',
      motivo: '',
    });
  });

  it('festività già chiuse: la sezione non c’è', async () => {
    backend({ festivita: jest.fn(() => ok([])) });
    await apri(<ElencoRotta />);
    await screen.findByTestId('chiusura-c1');
    await waitFor(() => expect(screen.queryByTestId('festivita')).toBeNull());
  });

  it('festività chiuse a metà: dice quante sono andate', async () => {
    let n = 0;
    const chiudi = jest.fn(() => (++n === 1 ? ok('cx') : rifiuto('riprova')));
    backend({ chiudi });
    await apri(<ElencoRotta />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Chiudi il salone in 2 giorni di festa' }),
    );
    await fireEvent.press(await screen.findByTestId('conferma-festivita'));
    expect(await screen.findByText(/Chiuse 1 festività su 2/)).toBeOnTheScreen();
    expect(chiudi).toHaveBeenCalledTimes(2);
  });
});

describe('nuova chiusura', () => {
  const chiudiPulsante = () => screen.getByTestId('chiudi');

  it('senza chi manca non parte niente; scelto, l’anteprima dice che non c’è nessuno', async () => {
    const anteprima = jest.fn(() => ok(anteprimaVuota));
    const chiudi = jest.fn(() => ok('c9'));
    backend({ anteprima, chiudi });
    await apri(<NuovaRotta />);
    expect(await screen.findByText('Scegli chi manca')).toBeOnTheScreen();
    expect(chiudiPulsante()).toBeDisabled();
    expect(anteprima).not.toHaveBeenCalled();
    // Il barbiere disattivato non c'è tra le pillole.
    expect(screen.queryByTestId('chi-b3')).toBeNull();

    await fireEvent.press(screen.getByTestId('chi-b1'));
    expect(await screen.findByText('Nessun appuntamento in quei giorni')).toBeOnTheScreen();
    expect(anteprima).toHaveBeenCalledTimes(1);
    expect(anteprima).toHaveBeenCalledWith({
      barbiere_id: 'b1',
      inizio: '2026-12-13T23:00:00.000Z',
      fine: '2026-12-14T23:00:00.000Z',
    });
    expect(screen.getByText('Chiudi 1 giorno')).toBeOnTheScreen();
    expect(screen.queryByTestId('messaggio-clienti')).toBeNull();

    await fireEvent.press(chiudiPulsante());
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(chiudi).toHaveBeenCalledWith({
      barbiere_id: 'b1',
      inizio: '2026-12-13T23:00:00.000Z',
      fine: '2026-12-14T23:00:00.000Z',
      motivo: '',
    });
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/salone/chiusure/[id]',
      params: { id: 'c9' },
    });
  });

  it('con clienti senza app e oltre il budget delle email: chi sono, cosa leggono, il conto', async () => {
    backend({ anteprima: jest.fn(() => ok(anteprimaPiena)) });
    mockParametri.barbiere = 'b1';
    await apri(<NuovaRotta />);
    expect(await screen.findByText('3 appuntamenti in quei giorni')).toBeOnTheScreen();
    expect(screen.getByText('Chiudi 1 giorno e avvisa 3 clienti')).toBeOnTheScreen();
    expect(
      screen.getByText(
        'Oggi Luigi non c’è: salta il tuo appuntamento delle 17:30 (Taglio). Riprenota dall’app o chiamaci.',
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('2 riceveranno la notifica subito e l’email domani mattina.'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('1 cliente non ha l’app: lo trovi da chiamare nel riepilogo.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Bruno S.')).toBeNull();
    await fireEvent.press(screen.getByTestId('vedi-chi'));
    expect(screen.getByText('Bruno S.')).toBeOnTheScreen();
    expect(screen.getByText('Barba · senza app')).toBeOnTheScreen();
  });

  it('il motivo non entra nel messaggio e parte tolto degli spazi', async () => {
    const chiudi = jest.fn(() => ok('c9'));
    backend({ anteprima: jest.fn(() => ok(anteprimaPiena)), chiudi });
    mockParametri.barbiere = 'b1';
    await apri(<NuovaRotta />);
    await screen.findByText('Chiudi 1 giorno e avvisa 3 clienti');
    await fireEvent.changeText(screen.getByTestId('motivo-chiusura'), '  Visita medica  ');
    expect(screen.queryByText(/Visita medica/)).toBeNull();
    await fireEvent.press(chiudiPulsante());
    await waitFor(() =>
      expect(chiudi).toHaveBeenCalledWith(expect.objectContaining({ motivo: 'Visita medica' })),
    );
  });

  it('doppio tocco su "Chiudi": una chiusura sola', async () => {
    let finisci: (e: Esito) => void = () => undefined;
    const chiudi = jest.fn(
      () =>
        new Promise<Esito>((fatto) => {
          finisci = fatto;
        }),
    );
    backend({ chiudi });
    mockParametri.barbiere = 'b1';
    await apri(<NuovaRotta />);
    await screen.findByText('Chiudi 1 giorno');
    await fireEvent.press(chiudiPulsante());
    await fireEvent.press(chiudiPulsante());
    await act(async () => finisci(ok('c9')));
    await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
    expect(chiudi).toHaveBeenCalledTimes(1);
  });

  it('stallo 40P01: si ripete una volta senza dire niente', async () => {
    let n = 0;
    const chiudi = jest.fn(() => (++n === 1 ? rifiuto('', '40P01') : ok('c9')));
    backend({ chiudi });
    mockParametri.barbiere = 'b1';
    await apri(<NuovaRotta />);
    await screen.findByText('Chiudi 1 giorno');
    await fireEvent.press(chiudiPulsante());
    await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
    expect(chiudi).toHaveBeenCalledTimes(2);
  });

  it('stallo due volte: lo dice, niente chiuso', async () => {
    const chiudi = jest.fn(() => rifiuto('', '40P01'));
    backend({ chiudi });
    mockParametri.barbiere = 'b1';
    await apri(<NuovaRotta />);
    await screen.findByText('Chiudi 1 giorno');
    await fireEvent.press(chiudiPulsante());
    await waitFor(() => expect(chiudi).toHaveBeenCalledTimes(2));
    expect(router.replace).not.toHaveBeenCalled();
    expect(chiudiPulsante()).toBeEnabled();
  });

  it('prenotazioni in arrivo (riprova) e date rifiutate: messaggi al posto giusto', async () => {
    let risposta = rifiuto('riprova');
    backend({ chiudi: jest.fn(() => risposta) });
    mockParametri.barbiere = 'b1';
    await apri(<NuovaRotta />);
    await screen.findByText('Chiudi 1 giorno');
    await fireEvent.press(chiudiPulsante());
    expect(await screen.findByText(/Stanno arrivando prenotazioni/)).toBeOnTheScreen();
    risposta = rifiuto('parametri_non_validi');
    await fireEvent.press(chiudiPulsante());
    expect(await screen.findByText(/Controlla le date/)).toBeOnTheScreen();
  });

  it('tutto il salone dall’indirizzo, con i giorni', async () => {
    const anteprima = jest.fn(() => ok(anteprimaVuota));
    backend({ anteprima });
    Object.assign(mockParametri, { barbiere: 'salone', dal: '2026-12-24', al: '2026-12-26' });
    await apri(<NuovaRotta />);
    expect(await screen.findByText('Chiusura.')).toBeOnTheScreen();
    expect(await screen.findByText('Chiudi 3 giorni')).toBeOnTheScreen();
    expect(anteprima).toHaveBeenCalledWith({
      barbiere_id: null,
      inizio: '2026-12-23T23:00:00.000Z',
      fine: '2026-12-26T23:00:00.000Z',
    });
  });

  it('un giorno nel passato dall’indirizzo parte da oggi', async () => {
    const anteprima = jest.fn(() => ok(anteprimaVuota));
    backend({ anteprima });
    Object.assign(mockParametri, { barbiere: 'b1', dal: '2026-12-01', al: 'non-una-data' });
    await apri(<NuovaRotta />);
    await screen.findByText('Chiudi 1 giorno');
    expect(anteprima).toHaveBeenCalledWith(
      expect.objectContaining({ inizio: '2026-12-13T23:00:00.000Z' }),
    );
  });

  it('solo alcune ore: il pomeriggio di oggi, nel fuso del salone', async () => {
    const anteprima = jest.fn(() => ok(anteprimaVuota));
    backend({ anteprima });
    mockParametri.barbiere = 'b1';
    await apri(<NuovaRotta />);
    await screen.findByText('Chiudi 1 giorno');
    await fireEvent.press(screen.getByTestId('alcune-ore'));
    expect(await screen.findByText('Chiudi quelle ore')).toBeOnTheScreen();
    await waitFor(() =>
      expect(anteprima).toHaveBeenLastCalledWith({
        barbiere_id: 'b1',
        inizio: '2026-12-14T14:00:00.000Z',
        fine: '2026-12-14T18:00:00.000Z',
      }),
    );
    expect(await screen.findByText('Nessun appuntamento in quelle ore')).toBeOnTheScreen();
  });

  it('senza rete: si guarda, "Chiudi" è spento', async () => {
    const chiudi = jest.fn(() => ok('c9'));
    backend({ chiudi });
    mockParametri.barbiere = 'b1';
    await apri(<NuovaRotta />);
    await screen.findByText('Chiudi 1 giorno');
    await act(async () => segnaEsitoLettura({ message: 'TypeError: Network request failed' }));
    expect(screen.getByText(/Senza rete: le chiusure si guardano/)).toBeOnTheScreen();
    expect(chiudiPulsante()).toBeDisabled();
  });

  it('barbiere: deviato', async () => {
    ruolo(false);
    backend();
    await apri(<NuovaRotta />);
    expect(screen.getByText(/deviato a/)).toBeOnTheScreen();
  });
});

describe('riepilogo di una chiusura', () => {
  it('tre numeri, righe con lo stato, Chiama solo per chi è da chiamare', async () => {
    const apriUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    backend();
    mockParametri.id = 'c1';
    await apri(<RiepilogoRotta />);
    expect(await screen.findByText('Avvisati.')).toBeOnTheScreen();
    expect(screen.getByLabelText('1 avvisati')).toBeOnTheScreen();
    expect(screen.getByLabelText('1 hanno riprenotato')).toBeOnTheScreen();
    expect(screen.getByLabelText('1 da chiamare')).toBeOnTheScreen();
    expect(screen.getByText('Motivo: Ferie')).toBeOnTheScreen();
    expect(screen.getByText('Ha riprenotato')).toBeOnTheScreen();
    expect(screen.getByText('Da chiamare')).toBeOnTheScreen();
    expect(screen.queryByText(/letto/)).toBeNull();
    expect(screen.queryByTestId('chiama-a1')).toBeNull();
    expect(screen.queryByTestId('chiama-a3')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Chiama Andrea Pini' }));
    expect(apriUrl).toHaveBeenCalledWith('tel:+393337654321');
  });

  it('futura: "Riapri i giorni di Luigi G." con il pannello, poi torna indietro', async () => {
    let finisci: (e: Esito) => void = () => undefined;
    const riapri = jest.fn(
      () =>
        new Promise<Esito>((fatto) => {
          finisci = fatto;
        }),
    );
    backend({ riapri });
    mockParametri.id = 'c1';
    await apri(<RiepilogoRotta />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Riapri i giorni di Luigi G.' }),
    );
    expect(await screen.findByText('Riaprire?')).toBeOnTheScreen();
    // Doppio tocco mentre la richiesta è in volo: una riapertura sola.
    const conferma = screen.getByTestId('conferma-riapri');
    await fireEvent.press(conferma);
    await fireEvent.press(conferma);
    await act(async () => finisci(ok('cancellata')));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(riapri).toHaveBeenCalledTimes(1);
    expect(riapri).toHaveBeenCalledWith({ chiusura_id: 'c1' });
  });

  it('in corso: si riapre da adesso; già finita intanto: lo dice e rilegge', async () => {
    const riapri = jest.fn(() => rifiuto('gia_finita'));
    const lettura = jest.fn(() =>
      ok({ ...riepilogo, barbiere_id: null, inizio: '2026-12-13T23:00:00Z' }),
    );
    backend({ riapri, riepilogo: lettura });
    mockParametri.id = 'c1';
    await apri(<RiepilogoRotta />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Riapri il salone' }));
    expect(await screen.findByText('Riaprire da adesso?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('conferma-riapri'));
    expect(await screen.findByText(/Questa chiusura è già finita/)).toBeOnTheScreen();
    // La rilettura dopo l'errore: una sola, quella di tutto il gestionale.
    await waitFor(() => expect(lettura).toHaveBeenCalledTimes(2));
  });

  it('finita: niente "Riapri"; senza appuntamenti lo dice', async () => {
    backend({
      riepilogo: jest.fn(() =>
        ok({
          ...riepilogo,
          inizio: '2026-11-29T23:00:00Z',
          fine: '2026-11-30T23:00:00Z',
          conteggi: { avvisati: 0, riprenotato: 0, da_chiamare: 0, anonimi: 0 },
          appuntamenti: [],
        }),
      ),
    });
    mockParametri.id = 'c1';
    await apri(<RiepilogoRotta />);
    expect(await screen.findByTestId('riepilogo-vuoto')).toBeOnTheScreen();
    expect(screen.queryByTestId('riapri')).toBeNull();
  });

  it('chiusura sparita: "Chiusura non trovata"', async () => {
    backend({ riepilogo: jest.fn(() => rifiuto('non_trovato')) });
    mockParametri.id = 'c1';
    await apri(<RiepilogoRotta />);
    expect(await screen.findByTestId('chiusura-non-trovata')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Vai alle chiusure' }));
    expect(router.replace).toHaveBeenCalledWith('/salone/chiusure');
  });

  it('senza rete: "Riapri" spento', async () => {
    backend();
    mockParametri.id = 'c1';
    await apri(<RiepilogoRotta />);
    await screen.findByText('Avvisati.');
    await act(async () => segnaEsitoLettura({ message: 'TypeError: Network request failed' }));
    expect(screen.getByTestId('riapri')).toBeDisabled();
  });
});
