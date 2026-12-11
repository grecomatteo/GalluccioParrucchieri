import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import {
  clientFinto,
  type Esito,
  type Richiesta,
  type Risposta,
} from '@/aiuti-test/client-supabase-finto';
import DatiPersonali from '@/app/(cliente)/profilo/dati';
import Profilo, { nomeCompleto } from '@/app/(cliente)/profilo/index';
import { eliminaAccount, type Esito as EsitoAzione } from '@/lib/accesso/azioni';
import { creaClientDati } from '@/lib/dati/client';
import { esciDalDispositivo } from '@/lib/profilo/azioni';
import { useAvvisoHome } from '@/lib/profilo/avviso-home';
import { dimenticaNonOra, nonOraRicordato, ricordaNonOra } from '@/lib/profilo/memoria';
import { scaricaMieiDati } from '@/lib/profilo/scarica';
import { supabase } from '@/lib/supabase';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  useIsFocused: jest.fn(() => true),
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
  dimenticaNonOra: jest.fn(async () => undefined),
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
  consenso_promozioni_il: null as string | null,
  creato_il: '2026-03-02T10:00:00.123456+00:00',
};

/**
 * Il profilo come nel database: una lettura lo restituisce, un `update` lo cambia e restituisce
 * le righe toccate (con la data del consenso scritta "dal database").
 */
function tabellaProfili(iniziale = profilo) {
  let riga = { ...iniziale };
  return ({ metodi, valori }: Richiesta): Esito => {
    if (!metodi.includes('update')) return { data: riga, error: null };
    riga = { ...riga, ...valori };
    if (valori && 'consenso_promozioni' in valori) {
      riga.consenso_promozioni_il = valori.consenso_promozioni ? '2026-12-10T10:00:00Z' : null;
    }
    return { data: [riga], error: null };
  };
}

function risposte(sovrascrivi: Record<string, Risposta> = {}) {
  return {
    profili: tabellaProfili(),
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
    'rpc:orari_salone': { data: [], error: null },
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

  it('con offerte e sorprese accese chiede la data di nascita se manca, e "Non ora" la nasconde', async () => {
    await mostra(
      <Profilo />,
      risposte({ profili: tabellaProfili({ ...profilo, consenso_promozioni: true }) }),
    );
    expect(await screen.findByTestId('card-compleanno')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Non ora' }));
    expect(screen.queryByTestId('card-compleanno')).toBeNull();
    expect(ricordaNonOra).toHaveBeenCalledWith('u1');
  });

  it('con offerte e sorprese spente non chiede la data: servirebbe solo agli auguri', async () => {
    await mostra(<Profilo />);
    expect(await screen.findByText('Marco Rossi')).toBeTruthy();
    expect(screen.queryByTestId('card-compleanno')).toBeNull();
  });

  it('non chiede la data se è stata rimandata su questo dispositivo', async () => {
    jest.mocked(nonOraRicordato).mockResolvedValueOnce(true);
    await mostra(
      <Profilo />,
      risposte({ profili: tabellaProfili({ ...profilo, consenso_promozioni: true }) }),
    );
    expect(await screen.findByText('Marco Rossi')).toBeTruthy();
    expect(screen.queryByTestId('card-compleanno')).toBeNull();
  });

  it('accende il consenso: salva, mostra il valore del database e rilegge', async () => {
    const finto = await mostra(<Profilo />);
    await fireEvent.press(await screen.findByTestId('consenso'));
    await waitFor(() =>
      expect(screen.getByTestId('consenso').props.accessibilityState).toMatchObject({
        checked: true,
      }),
    );
    expect(finto.chiamate).toContainEqual({
      tabella: 'profili',
      metodo: 'update',
      argomenti: [{ consenso_promozioni: true }],
    });
    expect(finto.chiamate).toContainEqual({
      tabella: 'profili',
      metodo: 'select',
      argomenti: ['consenso_promozioni, consenso_promozioni_il'],
    });
    // Acceso il consenso, la card del compleanno compare.
    expect(await screen.findByTestId('card-compleanno')).toBeTruthy();
  });

  it('se la rilettura dopo il consenso non riesce, l’interruttore resta giusto', async () => {
    const tabella = tabellaProfili();
    let letture = 0;
    await mostra(
      <Profilo />,
      risposte({
        profili: (richiesta) => {
          if (richiesta.metodi.includes('update')) return tabella(richiesta);
          letture += 1;
          return letture === 1
            ? tabella(richiesta)
            : { data: null, error: new TypeError('Network request failed') };
        },
      }),
    );
    await fireEvent.press(await screen.findByTestId('consenso'));
    await waitFor(() => expect(letture).toBeGreaterThan(1));
    expect(screen.getByTestId('consenso').props.accessibilityState).toMatchObject({
      checked: true,
    });
  });

  it('se il consenso non si salva lo dice e lascia l’interruttore com’era', async () => {
    const tabella = tabellaProfili();
    await mostra(
      <Profilo />,
      risposte({
        profili: (richiesta) =>
          richiesta.metodi.includes('update')
            ? { data: null, error: new TypeError('Network request failed') }
            : tabella(richiesta),
      }),
    );
    await fireEvent.press(await screen.findByTestId('consenso'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByTestId('consenso').props.accessibilityState).toMatchObject({
      checked: false,
    });
  });

  it('se il profilo non c’è più il consenso non risulta salvato', async () => {
    const tabella = tabellaProfili();
    await mostra(
      <Profilo />,
      risposte({
        profili: (richiesta) =>
          richiesta.metodi.includes('update') ? { data: [], error: null } : tabella(richiesta),
      }),
    );
    await fireEvent.press(await screen.findByTestId('consenso'));
    expect(await screen.findByText(/Non trovo il tuo profilo/)).toBeTruthy();
    expect(screen.getByTestId('consenso').props.accessibilityState).toMatchObject({
      checked: false,
    });
  });

  it('due tocchi veloci sul consenso fanno un solo salvataggio', async () => {
    const finto = await mostra(<Profilo />);
    const interruttore = await screen.findByTestId('consenso');
    await act(async () => {
      fireEvent.press(interruttore);
      fireEvent.press(interruttore);
    });
    await waitFor(() =>
      expect(screen.getByTestId('consenso').props.accessibilityState).toMatchObject({
        checked: true,
      }),
    );
    expect(finto.chiamate.filter((c) => c.metodo === 'update')).toHaveLength(1);
  });

  it('se il profilo non si legge mostra "Riprova", che rilegge', async () => {
    let letture = 0;
    await mostra(
      <Profilo />,
      risposte({
        profili: () => {
          letture += 1;
          return letture === 1
            ? { data: null, error: new TypeError('Network request failed') }
            : { data: profilo, error: null };
        },
      }),
    );
    expect(await screen.findByTestId('errore-profilo')).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Riprova' })[0]!);
    expect(await screen.findByText('Marco Rossi')).toBeTruthy();
  });

  it("chiede conferma prima di eliminare l'account", async () => {
    await mostra(<Profilo />);
    await fireEvent.press(await screen.findByRole('button', { name: "Elimina l'account" }));
    expect(eliminaAccount).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Sì, elimina il mio account' }));
    await waitFor(() => expect(eliminaAccount).toHaveBeenCalledTimes(1));
    // Dopo, la Home dice che è andata e sul dispositivo non resta il "Non ora" dell'account.
    await waitFor(() => expect(dimenticaNonOra).toHaveBeenCalledWith('u1'));
    const { result } = await renderHook(() => useAvvisoHome());
    expect(result.current).toMatch(/Account eliminato/);
  });

  it('un doppio tocco su "Sì, elimina" elimina una volta sola e blocca "No, lo tengo"', async () => {
    let finisci: (e: EsitoAzione) => void = () => {};
    jest
      .mocked(eliminaAccount)
      .mockImplementationOnce(() => new Promise<EsitoAzione>((r) => (finisci = r)));
    await mostra(<Profilo />);
    await fireEvent.press(await screen.findByRole('button', { name: "Elimina l'account" }));
    const si = screen.getByRole('button', { name: 'Sì, elimina il mio account' });
    await fireEvent.press(si);
    await fireEvent.press(si);
    expect(eliminaAccount).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole('button', { name: 'No, lo tengo' }).props.accessibilityState,
    ).toMatchObject({ disabled: true });
    await act(async () => finisci({ ok: false, messaggio: 'Riprova tra poco.' }));
    // Se non riesce, la Home non deve dire "Account eliminato".
    const { result } = await renderHook(() => useAvvisoHome());
    expect(result.current).toBeNull();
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

  it('"Fatto" sulla tastiera due volte: un solo salvataggio e un solo "indietro"', async () => {
    const finto = await mostra(<DatiPersonali />);
    const telefono = await screen.findByLabelText('Telefono');
    await act(async () => {
      fireEvent(telefono, 'submitEditing');
      fireEvent(telefono, 'submitEditing');
      fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    });
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(finto.chiamate.filter((c) => c.metodo === 'update')).toHaveLength(1);
  });

  it('se si è già tornati indietro durante il salvataggio, non chiude un’altra pagina', async () => {
    const { useIsFocused } = jest.requireMock('expo-router');
    (useIsFocused as jest.Mock).mockReturnValue(false);
    try {
      const finto = await mostra(<DatiPersonali />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Salva' }));
      await waitFor(() =>
        expect(finto.chiamate.filter((c) => c.metodo === 'update')).toHaveLength(1),
      );
      // Aspetta la fine vera del salvataggio (rilettura compresa), non un tempo fisso:
      // il pulsante torna libero solo dopo il controllo della pagina a fuoco.
      await waitFor(() => expect(screen.getByRole('button', { name: 'Salva' })).not.toBeBusy());
      expect(router.back).not.toHaveBeenCalled();
      expect(router.replace).not.toHaveBeenCalled();
    } finally {
      (useIsFocused as jest.Mock).mockReturnValue(true);
    }
  });

  it('se il profilo non c’è più non torna indietro come se avesse salvato', async () => {
    const tabella = tabellaProfili();
    await mostra(
      <DatiPersonali />,
      risposte({
        profili: (richiesta) =>
          richiesta.metodi.includes('update') ? { data: [], error: null } : tabella(richiesta),
      }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Salva' }));
    expect(await screen.findByText(/Non trovo il tuo profilo/)).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('se il profilo non si legge mostra "Riprova"', async () => {
    await mostra(
      <DatiPersonali />,
      risposte({ profili: { data: null, error: new TypeError('Network request failed') } }),
    );
    expect(await screen.findByRole('button', { name: 'Riprova' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Salva' })).toBeNull();
  });
});
