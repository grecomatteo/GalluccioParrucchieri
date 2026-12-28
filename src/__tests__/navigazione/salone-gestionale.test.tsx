import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render as rendi, renderHook, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Platform } from 'react-native';
import { router } from 'expo-router';

import IlMioAccount, { nomeRuolo } from '@/app/(gestionale)/salone/account';
import { eliminaAccount } from '@/lib/accesso/azioni';
import { messaggioErrore } from '@/lib/accesso/errori';
import { vociSalone } from '@/lib/navigazione/voci-salone';
import { chiudiAvvisoHome, useAvvisoHome } from '@/lib/profilo/avviso-home';
import { creaClientDati } from '@/lib/dati/client';
import { cambiaPromemoria } from '@/lib/profilo/azioni';
import { useRuolo, type StatoRuolo } from '@/lib/ruolo';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  Stack: { Screen: () => null },
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({
    sessione: { user: { id: 'u1', email: 'dario@example.com' } },
    caricamento: false,
    configurato: true,
  }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/profilo', () => ({
  useProfilo: () => ({
    data: {
      nome: 'Dario',
      cognome: 'Esposito',
      avvisiStaffPrenotazioni: true,
      avvisiStaffModifiche: false,
      avvisiStaffFineGiornata: true,
    },
    isError: false,
  }),
  chiaviProfilo: { profilo: (id: string) => ['profilo', id] },
}));
jest.mock('@/lib/profilo/azioni', () => ({
  ...jest.requireActual('@/lib/profilo/azioni'),
  cambiaPromemoria: jest.fn(),
}));
jest.mock('@/lib/ruolo', () => ({ ...jest.requireActual('@/lib/ruolo'), useRuolo: jest.fn() }));
jest.mock('@/lib/accesso/azioni', () => ({ eliminaAccount: jest.fn() }));
jest.mock('@/lib/profilo/scarica', () => ({
  scaricaMieiDati: jest.fn(async () => ({ ok: true })),
}));

const clienti: ReturnType<typeof creaClientDati>[] = [];
afterEach(() => {
  for (const c of clienti.splice(0)) c.clear();
});

/** Con la cache dei dati, come nell'app. */
function render(ui: ReactElement) {
  const client = creaClientDati();
  clienti.push(client);
  return rendi(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const luigi = { proprietario: true, barbiereId: 'b-luigi' };
const dario = { proprietario: false, barbiereId: 'b-dario' };

function ruolo(r: typeof luigi) {
  jest.mocked(useRuolo).mockReturnValue({ stato: 'staff', ruolo: r } as StatoRuolo);
}

describe('righe di Salone', () => {
  it('il proprietario le vede tutte, con il suo account in fondo', () => {
    const gruppi = vociSalone(luigi);
    const tutte = gruppi.flatMap((g) => g.voci).map((v) => v.chiave);
    expect(tutte).toEqual(
      expect.arrayContaining(['servizi', 'barbieri', 'orari', 'contatti', 'regole', 'accessi']),
    );
    expect(gruppi.at(-1)?.voci.map((v) => v.chiave)).toEqual(['account']);
    expect(gruppi.map((g) => g.nome)).toEqual([
      'Servizi e orari',
      'Quello che vedono i clienti',
      'Gestione',
      null,
    ]);
  });

  it('il barbiere vede solo gli orari e il suo account', () => {
    expect(
      vociSalone(dario)
        .flatMap((g) => g.voci)
        .map((v) => v.chiave),
    ).toEqual(['orari', 'calendari', 'account']);
  });

  it('le righe senza schermata sono spente: arrivano con le prossime PR', () => {
    const accese = vociSalone(luigi)
      .flatMap((g) => g.voci)
      .filter((v) => v.rotta);
    expect(accese.map((v) => v.chiave)).toEqual([
      'servizi',
      'barbieri',
      'orari',
      'regole',
      'contatti',
      'carta',
      'foto',
      'vetrina',
      'numeri',
      'accessi',
      'calendari',
      'avvisi-telegram',
      'account',
    ]);
  });
});

describe('Il mio account dello staff', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    chiudiAvvisoHome();
  });

  it('dice il ruolo, anche quando è tutte e due le cose', async () => {
    expect(nomeRuolo(luigi)).toBe('Proprietario e barbiere');
    expect(nomeRuolo({ proprietario: true, barbiereId: null })).toBe('Proprietario');
    expect(nomeRuolo(dario)).toBe('Barbiere');
    ruolo(dario);
    await render(<IlMioAccount />);
    expect(screen.getByText('Barbiere')).toBeOnTheScreen();
    expect(screen.getByText('Dario Esposito')).toBeOnTheScreen();
  });

  it("l'ultimo proprietario non si elimina: l'app dice cosa fare e la Home non mostra l'avviso", async () => {
    ruolo(luigi);
    jest.mocked(eliminaAccount).mockResolvedValue({
      ok: false,
      messaggio: messaggioErrore({ code: 'P0001', hint: 'ultimo_proprietario' }),
    });
    await render(<IlMioAccount />);
    await fireEvent.press(screen.getByRole('button', { name: "Elimina l'account" }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sì, elimina il mio account' }));

    expect(await screen.findByText(/prima dai il ruolo a un'altra persona/)).toBeOnTheScreen();
    const { result } = await renderHook(() => useAvvisoHome());
    expect(result.current).toBeNull();
  });

  it('un barbiere si elimina: la Home dirà che l’accesso al gestionale è tolto', async () => {
    ruolo(dario);
    jest.mocked(eliminaAccount).mockResolvedValue({ ok: true });
    await render(<IlMioAccount />);
    await fireEvent.press(screen.getByRole('button', { name: "Elimina l'account" }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sì, elimina il mio account' }));
    expect(eliminaAccount).toHaveBeenCalledTimes(1);
    const { result } = await renderHook(() => useAvvisoHome());
    expect(result.current).toMatch(/tolto il tuo accesso al gestionale/);
  });

  it('un doppio tocco su "Sì, elimina" chiama il database una volta', async () => {
    ruolo(dario);
    let finisci: (v: { ok: true }) => void = () => undefined;
    jest.mocked(eliminaAccount).mockReturnValue(new Promise((r) => (finisci = r)));
    await render(<IlMioAccount />);
    await fireEvent.press(screen.getByRole('button', { name: "Elimina l'account" }));
    const si = screen.getByRole('button', { name: 'Sì, elimina il mio account' });
    await fireEvent.press(si);
    await fireEvent.press(si);
    expect(eliminaAccount).toHaveBeenCalledTimes(1);
    await act(async () => finisci({ ok: true }));
  });

  it('informativa e termini si aprono', async () => {
    ruolo(dario);
    await render(<IlMioAccount />);
    await fireEvent.press(screen.getByRole('button', { name: 'Informativa privacy' }));
    expect(router.push).toHaveBeenCalledWith('/informativa');
  });
});

describe('Il mio account: avvisi dello staff', () => {
  beforeEach(() => jest.clearAllMocks());

  it('un barbiere vede i due avvisi con i valori salvati', async () => {
    ruolo(dario);
    await render(<IlMioAccount />);
    expect(screen.getByText('Notifiche')).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: /Nuove prenotazioni/ })).toBeChecked();
    expect(screen.getByRole('switch', { name: /Spostamenti e disdette/ })).not.toBeChecked();
  });

  it('il proprietario senza colonna in agenda vede solo il promemoria di fine giornata', async () => {
    ruolo({ proprietario: true, barbiereId: null } as never);
    await render(<IlMioAccount />);
    expect(screen.queryByRole('switch', { name: /Nuove prenotazioni/ })).toBeNull();
    expect(screen.getByRole('switch', { name: /Promemoria di fine giornata/ })).toBeChecked();
  });

  it('il promemoria di fine giornata c è solo per il proprietario, e si spegne', async () => {
    ruolo(dario);
    const barbiere = await render(<IlMioAccount />);
    expect(screen.queryByTestId('avvisi-fine-giornata')).toBeNull();
    await barbiere.unmount();
    ruolo(luigi);
    jest.mocked(cambiaPromemoria).mockResolvedValue({ ok: true, acceso: false });
    await render(<IlMioAccount />);
    expect(screen.getAllByRole('switch')).toHaveLength(3);
    await fireEvent.press(screen.getByTestId('avvisi-fine-giornata'));
    expect(jest.mocked(cambiaPromemoria).mock.calls[0]?.slice(1)).toEqual([
      'u1',
      'avvisi_staff_fine_giornata',
      false,
    ]);
  });

  it('cambia un avviso una volta anche con il doppio tocco', async () => {
    ruolo(dario);
    let finisci: (v: unknown) => void = () => undefined;
    jest.mocked(cambiaPromemoria).mockReturnValue(new Promise((r) => (finisci = r)) as never);
    await render(<IlMioAccount />);
    const interruttore = screen.getByRole('switch', { name: /Spostamenti e disdette/ });
    await fireEvent.press(interruttore);
    await fireEvent.press(interruttore);
    expect(cambiaPromemoria).toHaveBeenCalledTimes(1);
    expect(jest.mocked(cambiaPromemoria).mock.calls[0]?.slice(1)).toEqual([
      'u1',
      'avvisi_staff_modifiche',
      true,
    ]);
    await act(async () => finisci({ ok: true, acceso: true }));
  });

  it('se il salvataggio non va lo dice', async () => {
    ruolo(dario);
    jest.mocked(cambiaPromemoria).mockResolvedValue({ ok: false, messaggio: 'Niente rete.' });
    await render(<IlMioAccount />);
    await fireEvent.press(screen.getByRole('switch', { name: /Nuove prenotazioni/ }));
    expect(await screen.findByText('Niente rete.')).toBeOnTheScreen();
  });

  it('sul sito una nota dice che gli avvisi arrivano sull app', async () => {
    const originale = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      ruolo(dario);
      await render(<IlMioAccount />);
      expect(screen.getByText(/Sul sito non arrivano notifiche/)).toBeOnTheScreen();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originale, configurable: true });
    }
  });
});
