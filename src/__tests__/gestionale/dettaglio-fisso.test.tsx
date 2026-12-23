// Il dettaglio di un appuntamento fisso (PR 17) con il router vero: riga "Fisso" per ogni stato
// della serie, "Sposta" che chiede "Solo questo" o "Questo e i successivi", "Ferma" con la
// conferma, il doppio tocco e il rifiuto, il rinnovo dieci giorni prima dell'ultima data, la
// serie fermata o cambiata (niente azioni), l'account eliminato, senza rete.
import { Slot } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import * as Dettaglio from '@/app/(gestionale)/agenda/[id]';
import * as LayoutAgenda from '@/app/(gestionale)/agenda/_layout';
import { daJsonDettaglio, rifiutoLocale, type DettaglioAppuntamento } from '@/lib/gestionale';

const id = '7d1f0a52-3c1e-4c55-9d0b-2f7a1e6b9c10';
const serieId = '2b6f5c3e-8a7d-4e1f-9c0b-1a2b3c4d5e6f';

type Opzioni = { onSuccess: () => void; onError: (e: unknown) => void };
let mockLettura: { data?: DettaglioAppuntamento; isError: boolean } = { isError: false };
const mockFerma = jest.fn<void, [unknown, Opzioni]>();
let mockSoloLettura = false;
jest.mock('@/lib/gestionale/tempo-reale', () => ({
  ...jest.requireActual('@/lib/gestionale/tempo-reale'),
  useAgendaInTempoReale: () => undefined,
}));
jest.mock('@/lib/gestionale', () => ({
  ...jest.requireActual('@/lib/gestionale'),
  useDettaglioAppuntamento: () => ({ ...mockLettura, refetch: jest.fn() }),
  useAnnullaAppuntamentoSalone: () => ({ mutate: jest.fn(), isPending: false }),
  useSegnaMancatoSalone: () => ({ mutate: jest.fn(), isPending: false }),
  useFermaSerie: () => ({ mutate: mockFerma, isPending: false }),
  useSoloLettura: () => mockSoloLettura,
}));
// Giovedì 10 dicembre 2026, 11:40 a Roma.
let mockAdesso = '2026-12-10T10:40:00Z';
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: () => new Date(mockAdesso),
}));
jest.mock('@/lib/salone', () => ({
  ...jest.requireActual('@/lib/salone'),
  useSalone: () => ({ data: { fuso: 'Europe/Rome' }, isError: false, refetch: jest.fn() }),
}));

function serie(campi: Record<string, unknown> = {}) {
  return {
    id: serieId,
    giorno_settimana: 4,
    ora: '17:30',
    ogni_settimane: 2,
    dal: '2026-11-26',
    fino_al: '2027-05-27',
    fermata_il: null,
    sostituita_da: null,
    prossimi: 13,
    ultimo: '2027-05-27T15:30:00+00:00',
    ...campi,
  };
}

function json(campi: Record<string, unknown> = {}) {
  return {
    id,
    barbiere_id: 'b1',
    barbiere: 'Luigi',
    servizio_id: 's1',
    servizio: 'Taglio',
    prezzo_centesimi: 1800,
    inizio: '2026-12-10T16:30:00+00:00',
    fine: '2026-12-10T17:00:00+00:00',
    stato: 'prenotato',
    motivo_annullamento: null,
    annullato_il: null,
    creato_il: '2026-11-20T17:04:00+00:00',
    aggiornato_il: '2026-11-20T17:04:05.123456+00:00',
    serie_id: serieId,
    serie: serie(),
    fuori_orario: false,
    fuori_orario_ok: false,
    cliente: {
      tipo: 'app',
      id: 'c1',
      nome: 'Marco',
      cognome: 'Rossi',
      telefono: '+393331234567',
      cliente_dal: '2023-05-01T10:00:00+00:00',
      tagli: 14,
      mancati: 0,
    },
    storico: [],
    ...campi,
  };
}

function Radice() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Slot />
    </GestureHandlerRootView>
  );
}

const rotte = {
  _layout: Radice,
  '(gestionale)/agenda/_layout': LayoutAgenda,
  '(gestionale)/agenda/index': () => null,
  '(gestionale)/agenda/[id]': Dettaglio,
  '(gestionale)/agenda/nuovo': () => null,
};

async function apri(campi: Record<string, unknown> = {}) {
  mockLettura = { data: daJsonDettaglio(json(campi)), isError: false };
  await renderRouter(rotte, { initialUrl: `/agenda/${id}` });
}

/** Tocca e lascia finire la chiusura del pannello. */
async function toccaEAspetta(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await act(async () => {
    jest.runAllTimers();
  });
}

beforeEach(() => {
  mockAdesso = '2026-12-10T10:40:00Z';
  mockSoloLettura = false;
  mockFerma.mockReset();
});

it('riga "Fisso" con cadenza e fine, "Ferma" e niente rinnovo a sei mesi dalla fine', async () => {
  await apri();
  expect(
    screen.getByLabelText('Fisso: Ogni 2 settimane, il giovedì · fino al Gio 27 mag 2027'),
  ).toBeOnTheScreen();
  expect(screen.getByTestId('ferma-serie')).toBeOnTheScreen();
  expect(screen.queryByTestId('rinnova')).toBeNull();
});

it.each([
  ['fermata', { fermata_il: '2026-12-01T10:00:00+00:00', prossimi: 0 }, '· fermato'],
  ['cambiata', { sostituita_da: 'a1b2c3d4-0000-4000-8000-000000000001' }, '· cambiato'],
])('serie %s: solo la riga, niente azioni sulla serie', async (_nome, campi, coda) => {
  await apri({ serie: serie(campi) });
  expect(screen.getByLabelText(`Fisso: Ogni 2 settimane, il giovedì ${coda}`)).toBeOnTheScreen();
  expect(screen.queryByTestId('ferma-serie')).toBeNull();
  expect(screen.queryByTestId('rinnova')).toBeNull();
  // "Sposta" sposta solo questo, senza domanda.
  jest.useFakeTimers();
  try {
    await toccaEAspetta('sposta');
    expect(screen).toHaveSearchParams({ id, sposta: id });
  } finally {
    jest.useRealTimers();
  }
});

it('"Sposta" chiede: "Solo questo" apre lo spostamento', async () => {
  jest.useFakeTimers();
  try {
    await apri();
    await fireEvent.press(screen.getByTestId('sposta'));
    expect(screen.getByText('Cosa sposti?')).toBeOnTheScreen();
    expect(screen.getByText('Ogni 2 settimane, il giovedì, con Luigi.')).toBeOnTheScreen();
    await toccaEAspetta('solo-questo');
    expect(screen).toHavePathname('/agenda/nuovo');
    expect(screen).toHaveSearchParams({ id, sposta: id });
  } finally {
    jest.useRealTimers();
  }
});

it('"Questo e i successivi" apre il modulo del fisso; "Indietro" torna al dettaglio', async () => {
  jest.useFakeTimers();
  try {
    await apri();
    await fireEvent.press(screen.getByTestId('sposta'));
    await fireEvent.press(screen.getByTestId('quale-indietro'));
    expect(screen.getByTestId('dettaglio-agenda')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('sposta'));
    await toccaEAspetta('questo-e-successivi');
    expect(screen).toHavePathname('/agenda/nuovo');
    expect(screen).toHaveSearchParams({ id, fisso: id, modo: 'cambia' });
  } finally {
    jest.useRealTimers();
  }
});

it('"Annulla" di un fisso: annulla solo questo e lo dice', async () => {
  await apri();
  await fireEvent.press(screen.getByRole('button', { name: 'Annulla l’appuntamento' }));
  expect(screen.getByText(/Gli altri appuntamenti fissi restano\./)).toBeOnTheScreen();
});

it('"Ferma": conferma con il numero e chi viene avvisato, poi una richiesta sola', async () => {
  mockFerma.mockImplementation((_p, o) => o.onSuccess());
  jest.useFakeTimers();
  try {
    await apri();
    await fireEvent.press(screen.getByTestId('ferma-serie'));
    expect(
      screen.getByText(
        'Ogni 2 settimane, il giovedì. Annullo i 13 appuntamenti che restano da fare. Quelli passati restano nello storico. Avvisiamo Marco con un messaggio solo.',
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'No, lo tengo' }));
    expect(mockFerma).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('ferma-serie'));
    await toccaEAspetta('conferma-ferma-serie');
    expect(mockFerma).toHaveBeenCalledWith({ serieId, appuntamentoId: id }, expect.anything());
    expect(screen).toHavePathname('/agenda');
  } finally {
    jest.useRealTimers();
  }
});

it('"Ferma" con un doppio tocco parte una volta; un rifiuto torna al dettaglio e lo dice', async () => {
  mockFerma.mockImplementation(() => undefined);
  await apri();
  await fireEvent.press(screen.getByTestId('ferma-serie'));
  await fireEvent.press(screen.getByTestId('conferma-ferma-serie'));
  await fireEvent.press(screen.getByTestId('conferma-ferma-serie'));
  expect(mockFerma).toHaveBeenCalledTimes(1);
  const [, opzioni] = mockFerma.mock.calls[0] as [unknown, Opzioni];
  await act(async () => {
    opzioni.onError(rifiutoLocale('serie_sostituita', 'Cambiata'));
  });
  expect(screen.getByTestId('dettaglio-agenda')).toBeOnTheScreen();
  expect(screen.getByText(/cambiato/i)).toBeOnTheScreen();
});

it('senza app: la conferma dice di chiamarlo; un appuntamento solo al singolare', async () => {
  await apri({
    serie: serie({ prossimi: 1 }),
    cliente: { tipo: 'senza_app', id: 'k1', nome: 'Antonio', telefono: null },
  });
  await fireEvent.press(screen.getByTestId('ferma-serie'));
  expect(
    screen.getByText(
      'Ogni 2 settimane, il giovedì. Annullo l’appuntamento che resta da fare. Quelli passati restano nello storico. Antonio non ha l’app: per avvisare, chiama tu.',
    ),
  ).toBeOnTheScreen();
});

const ultimoMaggio = { inizio: '2027-05-27T15:30:00+00:00', fine: '2027-05-27T16:00:00+00:00' };

it('niente rinnovo undici giorni prima dell’ultima data', async () => {
  // L'ultima data è giovedì 27 maggio 2027.
  mockAdesso = '2027-05-16T08:00:00Z';
  await apri(ultimoMaggio);
  expect(screen.queryByTestId('rinnova')).toBeNull();
});

it('rinnovo dieci giorni prima dell’ultima data: apre il modulo del fisso', async () => {
  mockAdesso = '2027-05-17T08:00:00Z';
  jest.useFakeTimers();
  try {
    await apri(ultimoMaggio);
    expect(screen.getByText('Finisce il 27 maggio.')).toBeOnTheScreen();
    await toccaEAspetta('rinnova-serie');
    expect(screen).toHavePathname('/agenda/nuovo');
    expect(screen).toHaveSearchParams({ id, fisso: id, modo: 'rinnova' });
  } finally {
    jest.useRealTimers();
  }
});

it('rinnovo anche dopo l’ultima data, se non è stata fermata', async () => {
  mockAdesso = '2027-06-01T08:00:00Z';
  await apri({
    inizio: '2027-05-27T15:30:00+00:00',
    fine: '2027-05-27T16:00:00+00:00',
    stato: 'svolto',
    serie: serie({ prossimi: 0 }),
  });
  expect(screen.getByLabelText('Fisso: Ogni 2 settimane, il giovedì · finito')).toBeOnTheScreen();
  expect(screen.getByText('È finito il 27 maggio.')).toBeOnTheScreen();
  // Finita: non c'è più niente da fermare.
  expect(screen.queryByTestId('ferma-serie')).toBeNull();
});

it('già rinnovato: la riga lo dice e il rinnovo non si offre più', async () => {
  mockAdesso = '2027-05-20T08:00:00Z';
  await apri({
    ...ultimoMaggio,
    serie: serie({ prossimi: 1, rinnovata_da: 'a1b2c3d4-0000-4000-8000-000000000009' }),
  });
  expect(
    screen.getByLabelText('Fisso: Ogni 2 settimane, il giovedì · rinnovato'),
  ).toBeOnTheScreen();
  expect(screen.queryByTestId('rinnova-serie')).toBeNull();
  // Fermare resta possibile: ferma anche il rinnovo.
  expect(screen.getByTestId('ferma-serie')).toBeOnTheScreen();
});

it('account eliminato: si può fermare, ma non cambiare né rinnovare', async () => {
  mockAdesso = '2027-05-20T08:00:00Z';
  await apri({
    inizio: '2027-05-27T15:30:00+00:00',
    fine: '2027-05-27T16:00:00+00:00',
    cliente: null,
  });
  expect(screen.getByTestId('ferma-serie')).toBeOnTheScreen();
  expect(screen.queryByTestId('rinnova')).toBeNull();
  jest.useFakeTimers();
  try {
    await toccaEAspetta('sposta');
    expect(screen).toHaveSearchParams({ id, sposta: id });
  } finally {
    jest.useRealTimers();
  }
});

it('senza rete: "Ferma" e "Rinnova" spenti', async () => {
  mockSoloLettura = true;
  mockAdesso = '2027-05-20T08:00:00Z';
  await apri(ultimoMaggio);
  expect(screen.getByTestId('ferma-serie')).toBeDisabled();
  expect(screen.getByTestId('rinnova-serie')).toBeDisabled();
});

it('risposta rovinata (senza id della serie): solo la cadenza, nessuna azione', async () => {
  await apri({ serie: { ogni_settimane: 1, giorno_settimana: 4, prossimi: 'tanti' } });
  expect(screen.getByLabelText('Fisso: Ogni giovedì')).toBeOnTheScreen();
  expect(screen.queryByTestId('ferma-serie')).toBeNull();
});

it('barbiere col punto finale: niente doppio punto nella domanda', async () => {
  await apri({ barbiere: 'Luigi G.' });
  await fireEvent.press(screen.getByTestId('sposta'));
  expect(screen.getByText('Ogni 2 settimane, il giovedì, con Luigi G.')).toBeOnTheScreen();
});
