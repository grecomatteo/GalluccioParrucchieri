import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import IlMioAccount, { nomeRuolo } from '@/app/(gestionale)/salone/account';
import { eliminaAccount } from '@/lib/accesso/azioni';
import { messaggioErrore } from '@/lib/accesso/errori';
import { vociSalone } from '@/lib/navigazione/voci-salone';
import { chiudiAvvisoHome, useAvvisoHome } from '@/lib/profilo/avviso-home';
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
  useProfilo: () => ({ data: { nome: 'Dario', cognome: 'Esposito' }, isError: false }),
}));
jest.mock('@/lib/ruolo', () => ({ ...jest.requireActual('@/lib/ruolo'), useRuolo: jest.fn() }));
jest.mock('@/lib/accesso/azioni', () => ({ eliminaAccount: jest.fn() }));
jest.mock('@/lib/profilo/scarica', () => ({
  scaricaMieiDati: jest.fn(async () => ({ ok: true })),
}));

const luigi = { proprietario: true, barbiereId: 'b-luigi' };
const dario = { proprietario: false, barbiereId: 'b-dario' };

function ruolo(r: typeof luigi) {
  jest.mocked(useRuolo).mockReturnValue({ stato: 'staff', ruolo: r } as StatoRuolo);
}

describe('righe di Salone', () => {
  it('il proprietario le vede tutte, con il suo account in fondo', () => {
    const gruppi = vociSalone(luigi);
    const tutte = gruppi.flat().map((v) => v.chiave);
    expect(tutte).toEqual(
      expect.arrayContaining(['servizi', 'barbieri', 'orari', 'contatti', 'regole', 'accessi']),
    );
    expect(gruppi.at(-1)?.map((v) => v.chiave)).toEqual(['account']);
  });

  it('il barbiere vede solo gli orari e il suo account', () => {
    expect(
      vociSalone(dario)
        .flat()
        .map((v) => v.chiave),
    ).toEqual(['orari', 'account']);
  });

  it('le righe senza schermata sono spente: arrivano con le prossime PR', () => {
    const accese = vociSalone(luigi)
      .flat()
      .filter((v) => v.rotta);
    expect(accese.map((v) => v.chiave)).toEqual([
      'servizi',
      'barbieri',
      'orari',
      'regole',
      'contatti',
      'accessi',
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
