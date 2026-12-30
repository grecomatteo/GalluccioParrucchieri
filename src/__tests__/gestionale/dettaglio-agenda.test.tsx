// Il dettaglio di un appuntamento dal gestionale (`agenda/[id]`, schermata 26) con il router vero:
// cliente dell'app, senza app senza telefono, anonimo, passato, annullato, non ancora iniziato,
// versione vecchia all'annullamento, id malformato o che non c'è, senza rete, chiusura.
import { Slot } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Linking } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import * as Dettaglio from '@/app/(gestionale)/agenda/[id]';
import * as LayoutAgenda from '@/app/(gestionale)/agenda/_layout';
import { daJsonDettaglio, rifiutoLocale, type DettaglioAppuntamento } from '@/lib/gestionale';

const id = '7d1f0a52-3c1e-4c55-9d0b-2f7a1e6b9c10';

type Opzioni = { onSuccess: () => void; onError: (e: unknown) => void };
const mockLetti: (string | null)[] = [];
let mockLettura: { data?: DettaglioAppuntamento; isError: boolean; error?: unknown } = {
  isError: false,
};
const mockAnnulla = jest.fn<void, [unknown, Opzioni]>();
const mockMancato = jest.fn<void, [unknown, Opzioni]>();
let mockSoloLettura = false;
// Il canale del tempo reale sta nel layout dell'agenda: qui non serve (ha i suoi test).
jest.mock('@/lib/gestionale/tempo-reale', () => ({
  ...jest.requireActual('@/lib/gestionale/tempo-reale'),
  useAgendaInTempoReale: () => undefined,
}));
jest.mock('@/lib/gestionale', () => ({
  ...jest.requireActual('@/lib/gestionale'),
  useDettaglioAppuntamento: (letto: string | null) => {
    mockLetti.push(letto);
    return { ...mockLettura, refetch: jest.fn() };
  },
  useAnnullaAppuntamentoSalone: () => ({ mutate: mockAnnulla, isPending: false }),
  useFermaSerie: () => ({ mutate: jest.fn(), isPending: false }),
  useSegnaMancatoSalone: () => ({ mutate: mockMancato, isPending: false }),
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

function json(campi: Record<string, unknown> = {}) {
  return {
    id,
    barbiere_id: 'b1',
    barbiere: 'Luigi',
    servizio_id: 's1',
    servizio: 'Sfumatura + barba',
    prezzo_centesimi: 2800,
    inizio: '2026-12-10T16:30:00+00:00',
    fine: '2026-12-10T17:30:00+00:00',
    stato: 'prenotato',
    motivo_annullamento: null,
    annullato_il: null,
    creato_il: '2026-12-02T17:04:00+00:00',
    aggiornato_il: '2026-12-02T17:04:05.123456+00:00',
    serie_id: null,
    serie: null,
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
    storico: [
      {
        quando: '2026-12-02T17:04:00+00:00',
        azione: 'creato',
        autore: 'cliente',
        dopo: { barbiere: 'Luigi', servizio: 'Sfumatura + barba', inizio: null, stato: null },
      },
    ],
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
  // Lo spostamento ha i suoi test (schermata-nuovo-appuntamento.test.tsx).
  '(gestionale)/agenda/nuovo': () => null,
};

async function apri(campi: Record<string, unknown> = {}, indirizzo = `/agenda/${id}`) {
  mockLettura = { data: daJsonDettaglio(json(campi)), isError: false };
  await renderRouter(rotte, { initialUrl: indirizzo });
}

beforeEach(() => {
  mockAdesso = '2026-12-10T10:40:00Z';
  mockSoloLettura = false;
  mockLetti.length = 0;
  mockAnnulla.mockReset();
  mockMancato.mockReset();
  mockLettura = { isError: false };
});

it('cliente dell’app: nome, conteggi, righe, contatti, sposta e storico', async () => {
  const apriLink = jest.spyOn(Linking, 'openURL').mockImplementation(() => Promise.resolve());
  await apri({ serie_id: 'serie1', serie: { ogni_settimane: 1, giorno_settimana: 4 } });
  expect(mockLetti).toContain(id);
  expect(screen.getByText('Marco Rossi')).toBeOnTheScreen();
  expect(screen.getByText('Cliente dal 2023, 14 tagli, mai mancato')).toBeOnTheScreen();
  expect(screen.getByLabelText('Quando: Oggi, 17:30 – 18:30')).toBeOnTheScreen();
  expect(screen.getByLabelText('Servizio: Sfumatura + barba · 28 €')).toBeOnTheScreen();
  expect(screen.getByLabelText('Barbiere: Luigi')).toBeOnTheScreen();
  expect(screen.getByLabelText('Fisso: Ogni giovedì')).toBeOnTheScreen();
  expect(screen.getByLabelText('Telefono: +39 333 123 4567')).toBeOnTheScreen();
  expect(screen.getByText('Prenotato dall’app · 2 dic 18:04')).toBeOnTheScreen();
  // Più di un'ora prima: niente "non venuto".
  expect(screen.queryByTestId('non-venuto')).toBeNull();
  expect(screen.getByRole('button', { name: 'Sposta l’appuntamento' })).toBeEnabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Chiama Marco Rossi' }));
  expect(apriLink).toHaveBeenCalledWith('tel:+393331234567');
  await fireEvent.press(screen.getByRole('button', { name: 'Scrivi a Marco Rossi su WhatsApp' }));
  expect(apriLink).toHaveBeenCalledWith('https://wa.me/393331234567');
});

it('annulla: la conferma dice che lo avvisiamo, e passa la versione letta', async () => {
  await apri();
  await fireEvent.press(screen.getByRole('button', { name: 'Annulla l’appuntamento' }));
  expect(
    screen.getByText('Oggi, 17:30 – 18:30 con Luigi. Avvisiamo Marco con una notifica e un’email.'),
  ).toBeOnTheScreen();
  // "No, lo tengo" torna al dettaglio senza chiamare niente.
  await fireEvent.press(screen.getByRole('button', { name: 'No, lo tengo' }));
  expect(mockAnnulla).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Annulla l’appuntamento' }));
  await fireEvent.press(screen.getByTestId('conferma-annullamento'));
  expect(mockAnnulla).toHaveBeenCalledWith(
    { id, versione: '2026-12-02T17:04:05.123456+00:00' },
    expect.anything(),
  );
});

it('versione vecchia all’annullamento: lo dice e torna al dettaglio (già riletto)', async () => {
  mockAnnulla.mockImplementation((_p, o) =>
    o.onError(rifiutoLocale('appuntamento_cambiato', 'Cambiato')),
  );
  await apri();
  await fireEvent.press(screen.getByRole('button', { name: 'Annulla l’appuntamento' }));
  await fireEvent.press(screen.getByTestId('conferma-annullamento'));
  expect(screen.getByText(/Qualcuno ha appena cambiato questo appuntamento/)).toBeOnTheScreen();
  expect(screen.getByTestId('dettaglio-agenda')).toBeOnTheScreen();
});

it('doppio tocco su "Sì, annulla": una sola richiesta', async () => {
  await apri();
  await fireEvent.press(screen.getByRole('button', { name: 'Annulla l’appuntamento' }));
  await fireEvent.press(screen.getByTestId('conferma-annullamento'));
  await fireEvent.press(screen.getByTestId('conferma-annullamento'));
  expect(mockAnnulla).toHaveBeenCalledTimes(1);
});

it('senza app senza telefono: niente contatti, e la conferma dice di chiamarlo', async () => {
  await apri({
    cliente: {
      tipo: 'senza_app',
      id: 'k1',
      nome: 'Antonio',
      cognome: null,
      telefono: null,
      tagli: 3,
      mancati: 0,
    },
  });
  expect(screen.getByText('Antonio')).toBeOnTheScreen();
  expect(screen.getByText('Senza app, 3 tagli')).toBeOnTheScreen();
  expect(screen.queryByTestId('chiama-cliente')).toBeNull();
  expect(screen.queryByTestId('whatsapp-cliente')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Annulla l’appuntamento' }));
  expect(screen.getByText(/Antonio non ha l’app: per avvisare, chiama tu\./)).toBeOnTheScreen();
});

it('anonimo: nessun dato del cliente', async () => {
  await apri({ cliente: { tipo: 'anonimo' } });
  expect(screen.getByText('Cliente')).toBeOnTheScreen();
  expect(screen.getByText('Dati del cliente non più disponibili')).toBeOnTheScreen();
  expect(screen.queryByTestId('chiama-cliente')).toBeNull();
});

it('da un’ora prima: "Segna come non venuto"; poi "Era venuto" torna indietro', async () => {
  mockAdesso = '2026-12-10T15:45:00Z';
  await apri();
  await fireEvent.press(screen.getByTestId('non-venuto'));
  expect(mockMancato).toHaveBeenCalledWith({ id, mancato: true }, expect.anything());

  mockLettura = { data: daJsonDettaglio(json({ stato: 'mancato' })), isError: false };
  await renderRouter(rotte, { initialUrl: `/agenda/${id}` });
  expect(screen.getByText('Non venuto')).toBeOnTheScreen();
  expect(screen.queryByTestId('annulla')).toBeNull();
  await fireEvent.press(screen.getByTestId('era-venuto'));
  expect(mockMancato).toHaveBeenLastCalledWith({ id, mancato: false }, expect.anything());
});

it('aperto prima, le azioni cambiano da sole all’ora giusta (anche con il React Compiler)', async () => {
  jest.useFakeTimers();
  try {
    // 16:29:30 a Roma: l'appuntamento è alle 17:30, "non venuto" si può segnare dalle 16:30.
    mockAdesso = '2026-12-10T15:29:30Z';
    await apri();
    expect(screen.queryByTestId('non-venuto')).toBeNull();
    expect(screen.getByTestId('annulla')).toBeOnTheScreen();

    mockAdesso = '2026-12-10T15:30:01Z';
    await act(async () => {
      jest.advanceTimersByTime(31_000);
    });
    expect(screen.getByTestId('non-venuto')).toBeOnTheScreen();

    // All'inizio "Annulla" sparisce.
    mockAdesso = '2026-12-10T16:30:01Z';
    await act(async () => {
      jest.advanceTimersByTime(60 * 60_000);
    });
    expect(screen.queryByTestId('annulla')).toBeNull();
  } finally {
    jest.useRealTimers();
  }
});

it('passato e fatto, o annullato: dati e storico, nessuna azione', async () => {
  await apri({ stato: 'svolto' });
  expect(screen.getByText('Fatto')).toBeOnTheScreen();
  for (const t of ['annulla', 'sposta', 'non-venuto', 'era-venuto', 'chiama-cliente']) {
    expect(screen.queryByTestId(t)).toBeNull();
  }
  await apri({ stato: 'annullato', motivo_annullamento: 'disdetta_cliente' });
  expect(screen.getByText('Disdetto dal cliente')).toBeOnTheScreen();
  expect(screen.getByTestId('storico')).toBeOnTheScreen();
  for (const t of ['annulla', 'sposta', 'non-venuto', 'era-venuto', 'chiama-cliente']) {
    expect(screen.queryByTestId(t)).toBeNull();
  }
});

it('senza rete: si guarda e basta', async () => {
  mockSoloLettura = true;
  mockAdesso = '2026-12-10T15:45:00Z';
  await apri();
  expect(screen.getByText('Senza rete il dettaglio si può solo guardare.')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Annulla l’appuntamento' })).toBeDisabled();
  expect(screen.getByTestId('non-venuto')).toBeDisabled();
});

it('id malformato: "Appuntamento non trovato" senza chiedere niente al server', async () => {
  await renderRouter(rotte, { initialUrl: '/agenda/non-un-id' });
  expect(screen.getByText('Appuntamento non trovato')).toBeOnTheScreen();
  expect(mockLetti.every((x) => x === null)).toBe(true);
});

it('un id che non c’è (o di nessuno): "Appuntamento non trovato"; un altro errore: Riprova', async () => {
  mockLettura = { isError: true, error: rifiutoLocale('non_trovato', 'Non trovato') };
  await renderRouter(rotte, { initialUrl: `/agenda/${id}` });
  expect(screen.getByTestId('dettaglio-non-trovato')).toBeOnTheScreen();

  mockLettura = { isError: true, error: { code: 'PGRST000', message: 'giù' } };
  await renderRouter(rotte, { initialUrl: `/agenda/${id}` });
  expect(screen.getByTestId('dettaglio-errore')).toBeOnTheScreen();
});

it('in caricamento: lo skeleton, mai un pannello vuoto', async () => {
  await renderRouter(rotte, { initialUrl: `/agenda/${id}` });
  expect(screen.getByLabelText('Caricamento dell’appuntamento')).toBeOnTheScreen();
});

it('"Sposta" chiude il pannello e poi apre lo spostamento', async () => {
  jest.useFakeTimers();
  try {
    await apri();
    await fireEvent.press(screen.getByTestId('sposta'));
    await act(async () => {
      jest.runAllTimers();
    });
    expect(screen).toHavePathname('/agenda/nuovo');
    // `id` del dettaglio resta nell'indirizzo (lo tiene il router): la schermata lo ignora.
    expect(screen).toHaveSearchParams({ id, sposta: id });
  } finally {
    jest.useRealTimers();
  }
});

it('chiuso il pannello, torna all’agenda', async () => {
  jest.useFakeTimers();
  try {
    await apri({}, `/agenda/${id}`);
    await fireEvent.press(screen.getByTestId('pannello-velo', { includeHiddenElements: true }));
    await act(async () => {
      jest.runAllTimers();
    });
    expect(screen).toHavePathname('/agenda');
  } finally {
    jest.useRealTimers();
  }
});
