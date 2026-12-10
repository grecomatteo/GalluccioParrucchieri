import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { clientFinto, type Esito } from '@/aiuti-test/client-supabase-finto';
import DatiPersonali from '@/app/(cliente)/profilo/dati';
import Profilo, { nomeCompleto } from '@/app/(cliente)/profilo/index';
import { eliminaAccount, type Esito as EsitoAzione } from '@/lib/accesso/azioni';
import { creaClientDati } from '@/lib/dati/client';
import { esciDalDispositivo } from '@/lib/profilo/azioni';
import { nonOraRicordato, ricordaNonOra } from '@/lib/profilo/memoria';
import { scaricaMieiDati } from '@/lib/profilo/scarica';
import { supabase } from '@/lib/supabase';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  useIsFocused: () => true,
  useCanGoBack: jest.fn(() => true),
  // Le opzioni dell'intestazione: qui si disegna solo la freccia, per poterla toccare.
  Stack: {
    Screen: ({ options }: { options?: { headerLeft?: () => unknown } }) =>
      options?.headerLeft ? options.headerLeft() : null,
  },
  useRouter: () => jest.requireMock('expo-router').router,
  Link: ({ children }: { children: unknown }) => children,
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({
    sessione: { user: { id: 'u1', email: 'marco@example.com' } },
    caricamento: false,
    configurato: true,
  }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/profilo/memoria', () => ({
  nonOraRicordato: jest.fn(async () => false),
  ricordaNonOra: jest.fn(async () => undefined),
}));
jest.mock('@/lib/accesso/azioni', () => ({ eliminaAccount: jest.fn(async () => ({ ok: true })) }));
jest.mock('@/lib/profilo/azioni', () => ({
  ...jest.requireActual('@/lib/profilo/azioni'),
  esciDalDispositivo: jest.fn(async () => ({ ok: true })),
}));
jest.mock('@/lib/profilo/scarica', () => ({
  scaricaMieiDati: jest.fn(async () => ({ ok: true })),
}));

const profilo = {
  nome: 'Marco',
  cognome: 'Rossi',
  data_nascita: null as string | null,
  telefono: null,
  consenso_promozioni: false,
  consenso_promozioni_il: null,
  creato_il: '2026-03-02T10:00:00Z',
};

function risposte(sovrascrivi: Record<string, Esito | (() => Esito)> = {}) {
  return {
    profili: { data: profilo, error: null },
    impostazioni_salone: {
      data: {
        fuso_orario: 'Europe/Rome',
        indirizzo: 'Via di Prova 1',
        citta: null,
        telefono: '+390000000000',
        whatsapp: null,
        instagram: null,
        latitudine: null,
        longitudine: null,
      },
      error: null,
    },
    orari_settimanali: { data: [], error: null },
    ...sovrascrivi,
  };
}

const clienti: ReturnType<typeof creaClientDati>[] = [];
async function mostra(schermata: React.ReactElement, r = risposte()) {
  const finto = clientFinto(r);
  jest.mocked(supabase).mockReturnValue(finto.client);
  const client = creaClientDati();
  client.setDefaultOptions({ queries: { retry: false } });
  clienti.push(client);
  await render(<QueryClientProvider client={client}>{schermata}</QueryClientProvider>);
  return finto;
}

beforeEach(() => jest.clearAllMocks());
afterEach(() => clienti.splice(0).forEach((c) => c.clear()));

describe('profilo', () => {
  it('mostra nome, email e i contatti del salone', async () => {
    await mostra(<Profilo />);
    expect(await screen.findByText('Marco Rossi')).toBeTruthy();
    expect(screen.getByText('marco@example.com')).toBeTruthy();
    expect(screen.getByText('Cliente dal 2026')).toBeTruthy();
    expect(await screen.findByText('Via di Prova 1')).toBeTruthy();
    expect(screen.getByText('Orari non disponibili.')).toBeTruthy();
  });

  it('chiede la data di nascita se manca, e "Non ora" la nasconde per sempre', async () => {
    await mostra(<Profilo />);
    expect(await screen.findByTestId('card-compleanno')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Non ora' }));
    expect(screen.queryByTestId('card-compleanno')).toBeNull();
    expect(ricordaNonOra).toHaveBeenCalledWith('u1');
  });

  it('non chiede la data se è stata rimandata su questo dispositivo o se c’è già', async () => {
    jest.mocked(nonOraRicordato).mockResolvedValueOnce(true);
    await mostra(<Profilo />);
    expect(await screen.findByText('Marco Rossi')).toBeTruthy();
    expect(screen.queryByTestId('card-compleanno')).toBeNull();
  });

  it('accende e spegne il consenso e rilegge il profilo (la data cambia nel database)', async () => {
    let letture = 0;
    let acceso = false;
    const finto = await mostra(
      <Profilo />,
      risposte({
        profili: () => {
          letture += 1;
          return { data: { ...profilo, consenso_promozioni: acceso }, error: null };
        },
      }),
    );
    const interruttore = await screen.findByTestId('consenso');
    acceso = true;
    await fireEvent.press(interruttore);
    await waitFor(() =>
      expect(finto.chiamate).toContainEqual({
        tabella: 'profili',
        metodo: 'update',
        argomenti: [{ consenso_promozioni: true }],
      }),
    );
    await waitFor(() => expect(letture).toBeGreaterThan(1));
    await waitFor(() =>
      expect(screen.getByTestId('consenso').props.accessibilityState).toMatchObject({
        checked: true,
      }),
    );
  });

  it('se il consenso non si salva lo dice e lascia l’interruttore com’era', async () => {
    let n = 0;
    await mostra(
      <Profilo />,
      risposte({
        profili: () => {
          n += 1;
          // La seconda chiamata è l'update: fallisce come senza rete.
          return n === 2
            ? { data: null, error: new TypeError('Network request failed') }
            : { data: profilo, error: null };
        },
      }),
    );
    await fireEvent.press(await screen.findByTestId('consenso'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByTestId('consenso').props.accessibilityState).toMatchObject({
      checked: false,
    });
  });

  it("chiede conferma prima di eliminare l'account", async () => {
    await mostra(<Profilo />);
    await fireEvent.press(await screen.findByRole('button', { name: "Elimina l'account" }));
    expect(eliminaAccount).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Sì, elimina il mio account' }));
    await waitFor(() => expect(eliminaAccount).toHaveBeenCalledTimes(1));
  });

  it("dice al cliente se l'eliminazione non riesce", async () => {
    jest
      .mocked(eliminaAccount)
      .mockResolvedValueOnce({ ok: false, messaggio: 'Riprova tra poco.' });
    await mostra(<Profilo />);
    await fireEvent.press(await screen.findByRole('button', { name: "Elimina l'account" }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sì, elimina il mio account' }));
    expect(await screen.findByText('Riprova tra poco.')).toBeTruthy();
  });

  it('esce anche senza rete', async () => {
    await mostra(<Profilo />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Esci' }));
    expect(esciDalDispositivo).toHaveBeenCalled();
  });

  it('scarica i miei dati: un tocco solo anche se si insiste', async () => {
    let finisci: (e: EsitoAzione) => void = () => {};
    (scaricaMieiDati as jest.Mock).mockImplementationOnce(
      () => new Promise<EsitoAzione>((r) => (finisci = r)),
    );
    await mostra(<Profilo />);
    const riga = await screen.findByTestId('scarica-dati');
    await fireEvent.press(riga);
    expect(await screen.findByText('Preparo il file…')).toBeTruthy();
    await fireEvent.press(riga);
    expect(scaricaMieiDati).toHaveBeenCalledTimes(1);
    await act(async () => finisci({ ok: true }));
    expect(screen.getByText('Un file con tutto ciò che sappiamo di te')).toBeTruthy();
  });

  it('se lo scarico non riesce lo dice sotto la riga', async () => {
    (scaricaMieiDati as jest.Mock).mockResolvedValueOnce({
      ok: false,
      messaggio: 'Non riesco a preparare il file. Riprova tra poco.',
    });
    await mostra(<Profilo />);
    await fireEvent.press(await screen.findByTestId('scarica-dati'));
    expect(
      await screen.findByText('Non riesco a preparare il file. Riprova tra poco.'),
    ).toBeTruthy();
  });

  it('senza nome mostra l’email nell’intestazione', () => {
    expect(nomeCompleto({ ...profilo, nome: '', cognome: '' } as never, 'a@b.it')).toBe('a@b.it');
  });
});

describe('dati personali', () => {
  it('con errori non salva e li mostra sotto i campi', async () => {
    const finto = await mostra(<DatiPersonali />);
    const nome = await screen.findByLabelText('Nome');
    await fireEvent.changeText(nome, ' ');
    await fireEvent.changeText(screen.getByLabelText('Data di nascita'), '31/02/2000');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText('Scrivi il tuo nome.')).toBeTruthy();
    expect(screen.getByText('Scrivi la data di nascita come GG/MM/AAAA.')).toBeTruthy();
    expect(finto.chiamate.some((c) => c.metodo === 'update')).toBe(false);
  });

  it('salva, rilegge il profilo e torna indietro', async () => {
    const finto = await mostra(<DatiPersonali />);
    await fireEvent.changeText(await screen.findByLabelText('Data di nascita'), '09/03/2001');
    await fireEvent.changeText(screen.getByLabelText('Telefono'), '+39 333 1234567');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(finto.chiamate).toContainEqual({
      tabella: 'profili',
      metodo: 'update',
      argomenti: [
        {
          nome: 'Marco',
          cognome: 'Rossi',
          data_nascita: '2001-03-09',
          telefono: '+39 333 1234567',
        },
      ],
    });
  });

  it('se il salvataggio non riesce resta sulla pagina e lo dice', async () => {
    let n = 0;
    await mostra(
      <DatiPersonali />,
      risposte({
        profili: () => {
          n += 1;
          return n === 2
            ? { data: null, error: new TypeError('Network request failed') }
            : { data: profilo, error: null };
        },
      }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Salva' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('aperta da un indirizzo, senza nulla dietro, ha la freccia verso il profilo', async () => {
    const { useCanGoBack } = jest.requireMock('expo-router');
    (useCanGoBack as jest.Mock).mockReturnValueOnce(false);
    await mostra(<DatiPersonali />);
    await fireEvent.press(screen.getByRole('button', { name: 'Torna al profilo' }));
    expect(router.replace).toHaveBeenCalledWith('/profilo');
  });

  it('con la pagina in cronologia lascia la freccia del sistema', async () => {
    await mostra(<DatiPersonali />);
    expect(screen.queryByRole('button', { name: 'Torna al profilo' })).toBeNull();
  });
});
