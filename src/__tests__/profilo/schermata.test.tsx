import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AppState, Linking, Platform } from 'react-native';

import {
  clientFinto,
  type Esito,
  type Richiesta,
  type Risposta,
} from '@/aiuti-test/client-supabase-finto';
import DatiPersonali from '@/app/(cliente)/profilo/dati';
import Profilo, { nomeCompleto } from '@/app/(cliente)/profilo/index';
import NotificheProfilo from '@/app/(cliente)/profilo/notifiche';
import { eliminaAccount, type Esito as EsitoAzione } from '@/lib/accesso/azioni';
import { creaClientDati } from '@/lib/dati/client';
import { chiaviProfilo } from '@/lib/profilo';
import { esciDalDispositivo } from '@/lib/profilo/azioni';
import { useAvvisoHome } from '@/lib/profilo/avviso-home';
import { dimenticaNonOra, nonOraRicordato, ricordaNonOra } from '@/lib/profilo/memoria';
import { chiediPermesso, registraTelefono, statoPermesso } from '@/lib/notifiche/telefono';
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
jest.mock('@/lib/notifiche/telefono', () => ({
  statoPermesso: jest.fn(async () => 'concesso'),
  chiediPermesso: jest.fn(async () => 'concesso'),
  registraTelefono: jest.fn(async () => 'registrato'),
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
  consenso_abitudini: false,
  consenso_abitudini_il: null as string | null,
  promemoria_giorno_prima: true,
  promemoria_ora_prima: true,
  avviso_premio: true,
  creato_il: '2026-03-02T10:00:00.123456+00:00',
};

/**
 * Il profilo come nel database: una lettura lo restituisce, un `update` o `cambia_consenso` lo cambia.
 * Come il trigger della 0080, spegnere il primo consenso spegne anche il secondo.
 */
function databaseProfilo(iniziale = profilo) {
  let riga = { ...iniziale };
  return {
    profili: ({ metodi, valori }: Richiesta): Esito => {
      if (!metodi.includes('update')) return { data: riga, error: null };
      riga = { ...riga, ...valori };
      return { data: [riga], error: null };
    },
    'rpc:cambia_consenso': ({ valori }: Richiesta): Esito => {
      const { quale, valore } = valori as { quale: 'promozioni' | 'abitudini'; valore: boolean };
      const il = valore ? '2026-12-10T10:00:00Z' : null;
      riga = { ...riga, [`consenso_${quale}`]: valore, [`consenso_${quale}_il`]: il };
      if (!riga.consenso_promozioni) {
        riga = { ...riga, consenso_abitudini: false, consenso_abitudini_il: null };
      }
      return {
        data: {
          promozioni: riga.consenso_promozioni,
          promozioni_il: riga.consenso_promozioni_il,
          abitudini: riga.consenso_abitudini,
          abitudini_il: riga.consenso_abitudini_il,
        },
        error: null,
      };
    },
  };
}
const tabellaProfili = (iniziale = profilo) => databaseProfilo(iniziale).profili;

function risposte(sovrascrivi: Record<string, Risposta> = {}) {
  return {
    ...databaseProfilo(),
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
        ora_promemoria_giorno_prima: '18:00:00',
        minuti_promemoria_prima: 60,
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

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(statoPermesso).mockResolvedValue('concesso');
});
afterEach(() => clienti.splice(0).forEach((c) => c.clear()));

describe('profilo', () => {
  it('mostra nome, email e i contatti del salone', async () => {
    await mostra(<Profilo />);
    expect(await screen.findByText('Marco Rossi')).toBeTruthy();
    expect(screen.getByText('marco@example.com')).toBeTruthy();
    expect(screen.getByText('Cliente dal 2026')).toBeTruthy();
    expect(await screen.findByText('Via di Prova 1')).toBeTruthy();
    // Gli orari del salone stanno in "Dove siamo", nella Home.
    expect(screen.queryByText(/Orari/)).toBeNull();
    // Il numero si legge come nel piede della Home, con lo spazio dopo il prefisso.
    expect(screen.getByText('+39 0000000000')).toBeTruthy();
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

  it('la riga "Notifiche" apre la scelta delle notifiche', async () => {
    await mostra(<Profilo />);
    await fireEvent.press(await screen.findByTestId('apri-notifiche'));
    expect(router.push).toHaveBeenCalledWith('/profilo/notifiche');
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
    // Dice cosa resta: lo storico degli appuntamenti senza nome (private.cancella_account).
    expect(
      screen.getByText(/Il salone tiene lo storico degli appuntamenti senza il tuo nome\./),
    ).toBeTruthy();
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

  it('mentre esce lo dice nel titolo: sotto non compare una riga che sposta "Elimina l\'account"', async () => {
    (esciDalDispositivo as jest.Mock).mockImplementationOnce(() => new Promise(() => {}));
    await mostra(<Profilo />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Esci' }));
    expect(await screen.findByRole('button', { name: 'Esco…' })).toBeOnTheScreen();
    expect(screen.queryByText('Esci')).toBeNull();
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
    expect(screen.getByText('Un file con i tuoi dati salvati nell’app')).toBeTruthy();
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

describe('notifiche del profilo', () => {
  it('promemoria con le ore del salone, avvisi che arrivano sempre, nessun avviso col permesso dato', async () => {
    await mostra(<NotificheProfilo />);
    expect(await screen.findByText('Alle 18:00 del giorno prima')).toBeTruthy();
    expect(screen.getByText('Un’ora prima')).toBeTruthy();
    expect(screen.getByText('Conferme, cambi e annullamenti')).toBeTruthy();
    expect(screen.getByText('Sempre')).toBeTruthy();
    expect(screen.getByText(/A marco@example.com/)).toBeTruthy();
    expect(screen.queryByTestId('permesso-negato')).toBeNull();
    expect(screen.queryByTestId('permesso-da-chiedere')).toBeNull();
  });

  it('le ore vengono dal salone: 30 minuti e le 19:30', async () => {
    const r = risposte();
    (r.impostazioni_salone as { data: Record<string, unknown> }).data = {
      ...(r.impostazioni_salone as { data: Record<string, unknown> }).data,
      ora_promemoria_giorno_prima: '19:30:00',
      minuti_promemoria_prima: 30,
    };
    await mostra(<NotificheProfilo />, r);
    expect(await screen.findByText('Alle 19:30 del giorno prima')).toBeTruthy();
    expect(screen.getByText('30 minuti prima')).toBeTruthy();
  });

  it('spegne il promemoria del giorno prima e mostra il valore salvato', async () => {
    const finto = await mostra(<NotificheProfilo />);
    await fireEvent.press(await screen.findByTestId('promemoria-giorno-prima'));
    await waitFor(() =>
      expect(screen.getByTestId('promemoria-giorno-prima').props.accessibilityState).toMatchObject({
        checked: false,
      }),
    );
    expect(finto.chiamate).toContainEqual({
      tabella: 'profili',
      metodo: 'update',
      argomenti: [{ promemoria_giorno_prima: false }],
    });
    expect(screen.getByTestId('promemoria-ora-prima').props.accessibilityState).toMatchObject({
      checked: true,
    });
  });

  it('spegne la carta piena senza toccare i promemoria', async () => {
    const finto = await mostra(<NotificheProfilo />);
    expect(await screen.findByText('Quando il tuo sconto è pronto')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('avviso-premio'));
    await waitFor(() =>
      expect(screen.getByTestId('avviso-premio').props.accessibilityState).toMatchObject({
        checked: false,
      }),
    );
    expect(finto.chiamate).toContainEqual({
      tabella: 'profili',
      metodo: 'update',
      argomenti: [{ avviso_premio: false }],
    });
    for (const altro of ['promemoria-giorno-prima', 'promemoria-ora-prima'])
      expect(screen.getByTestId(altro).props.accessibilityState).toMatchObject({ checked: true });
  });

  it('se il promemoria non si salva lo dice e lascia l’interruttore com’era', async () => {
    const tabella = tabellaProfili();
    await mostra(
      <NotificheProfilo />,
      risposte({
        profili: (richiesta) =>
          richiesta.metodi.includes('update')
            ? { data: null, error: new TypeError('Network request failed') }
            : tabella(richiesta),
      }),
    );
    await fireEvent.press(await screen.findByTestId('promemoria-ora-prima'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByTestId('promemoria-ora-prima').props.accessibilityState).toMatchObject({
      checked: true,
    });
  });

  it('tocchi veloci sui due promemoria: un salvataggio alla volta', async () => {
    const finto = await mostra(<NotificheProfilo />);
    const giorno = await screen.findByTestId('promemoria-giorno-prima');
    const ora = screen.getByTestId('promemoria-ora-prima');
    await act(async () => {
      fireEvent.press(giorno);
      fireEvent.press(ora);
      fireEvent.press(giorno);
    });
    await waitFor(() =>
      expect(screen.getByTestId('promemoria-giorno-prima').props.accessibilityState).toMatchObject({
        checked: false,
      }),
    );
    expect(finto.chiamate.filter((c) => c.metodo === 'update')).toHaveLength(1);
  });

  it('senza le ore del salone i promemoria si scelgono lo stesso', async () => {
    await mostra(
      <NotificheProfilo />,
      risposte({ impostazioni_salone: { data: null, error: new TypeError('Network') } }),
    );
    expect(await screen.findByText('Poco prima')).toBeTruthy();
    expect(screen.getByTestId('promemoria-giorno-prima')).toBeTruthy();
  });

  it('permesso negato: lo dice e apre le impostazioni del telefono', async () => {
    jest.mocked(statoPermesso).mockResolvedValue('negato');
    const apri = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await mostra(<NotificheProfilo />);
    expect(await screen.findByTestId('permesso-negato')).toBeTruthy();
    expect(screen.getByText(/conferme e cambi ti arrivano per email/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('apri-impostazioni'));
    expect(apri).toHaveBeenCalledTimes(1);
  });

  it('permesso da chiedere: "Attiva le notifiche" chiede, registra e toglie l’avviso', async () => {
    jest.mocked(statoPermesso).mockResolvedValue('da_chiedere');
    await mostra(<NotificheProfilo />);
    await fireEvent.press(await screen.findByTestId('attiva-notifiche'));
    expect(chiediPermesso).toHaveBeenCalledTimes(1);
    expect(registraTelefono).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByTestId('permesso-da-chiedere')).toBeNull());
  });

  it('permesso da chiedere e rifiutato: niente registrazione, resta l’invito alle impostazioni', async () => {
    jest.mocked(statoPermesso).mockResolvedValue('da_chiedere');
    jest.mocked(chiediPermesso).mockResolvedValueOnce('negato');
    await mostra(<NotificheProfilo />);
    await fireEvent.press(await screen.findByTestId('attiva-notifiche'));
    expect(registraTelefono).not.toHaveBeenCalled();
    expect(await screen.findByTestId('permesso-negato')).toBeTruthy();
  });

  it('permesso dato ma telefono non registrato: lo dice', async () => {
    jest.mocked(statoPermesso).mockResolvedValue('da_chiedere');
    jest.mocked(registraTelefono).mockResolvedValueOnce('errore');
    await mostra(<NotificheProfilo />);
    await fireEvent.press(await screen.findByTestId('attiva-notifiche'));
    expect(await screen.findByText(/non riesco a registrare il telefono/)).toBeTruthy();
  });

  it('permesso cambiato dalle impostazioni: al ritorno la schermata lo rilegge (il telefono lo registra il gestore)', async () => {
    let cambio: (s: string) => void = () => undefined;
    jest
      .spyOn(AppState, 'addEventListener')
      .mockReset()
      .mockImplementation((_e, f) => {
        cambio = f as (s: string) => void;
        return { remove: jest.fn() } as never;
      });
    jest.mocked(statoPermesso).mockResolvedValue('negato');
    await mostra(<NotificheProfilo />);
    expect(await screen.findByTestId('permesso-negato')).toBeTruthy();
    // Ritorno senza cambiamenti: nessuna registrazione.
    await act(async () => cambio('active'));
    expect(registraTelefono).not.toHaveBeenCalled();
    jest.mocked(statoPermesso).mockResolvedValue('concesso');
    await act(async () => cambio('active'));
    await waitFor(() => expect(screen.queryByTestId('permesso-negato')).toBeNull());
    // Una sola registrazione per un cambio: quella del gestore (src/__tests__/notifiche/gestore.test.tsx).
    expect(registraTelefono).not.toHaveBeenCalled();
  });

  it('il consenso dice lo stesso della registrazione e non cita gli auguri (T1-19)', async () => {
    await mostra(<NotificheProfilo />);
    expect(
      await screen.findByText(
        'Dal salone, via email o notifica. Gli avvisi sugli appuntamenti arrivano comunque.',
      ),
    ).toBeTruthy();
  });

  it('se il profilo non c’è più lo dice invece di nascondere promemoria e consenso', async () => {
    await mostra(<NotificheProfilo />, risposte({ profili: { data: null, error: null } }));
    expect(await screen.findByText(/Non trovo il tuo profilo/)).toBeTruthy();
    expect(screen.queryByTestId('consenso')).toBeNull();
  });

  it('sul sito: la nota su dove arrivano i messaggi, nessun permesso', async () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { get: () => 'web', configurable: true });
    try {
      await mostra(<NotificheProfilo />);
      expect(await screen.findByText(/Sul sito non arrivano notifiche/)).toBeTruthy();
      expect(statoPermesso).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
    }
  });

  it('accende il consenso: salva, mostra il valore del database e rilegge', async () => {
    // Le due schermate insieme: la card del profilo legge lo stesso profilo in memoria.
    const finto = await mostra(
      <>
        <NotificheProfilo />
        <Profilo />
      </>,
    );
    await fireEvent.press(await screen.findByTestId('consenso'));
    await waitFor(() =>
      expect(screen.getByTestId('consenso').props.accessibilityState).toMatchObject({
        checked: true,
      }),
    );
    expect(finto.chiamate).toContainEqual({
      tabella: 'rpc:cambia_consenso',
      metodo: 'rpc',
      argomenti: [{ quale: 'promozioni', valore: true, testo: 2 }],
    });
    // Acceso il consenso, la card del compleanno compare.
    expect(await screen.findByTestId('card-compleanno')).toBeTruthy();
  });

  it('se la rilettura dopo il consenso non riesce, l’interruttore resta giusto', async () => {
    const database = databaseProfilo();
    let letture = 0;
    await mostra(
      <NotificheProfilo />,
      risposte({
        ...database,
        profili: (richiesta) => {
          letture += 1;
          return letture === 1
            ? database.profili(richiesta)
            : { data: null, error: new TypeError('Network request failed') };
        },
      }),
    );
    await fireEvent.press(await screen.findByTestId('consenso'));
    // Si aspetta la fine vera della rilettura fallita, non solo la sua partenza: React Query
    // avvisa la schermata con un setTimeout, quindi la richiesta parte prima del nuovo disegno.
    await waitFor(() => {
      const stato = clienti.at(-1)!.getQueryState(chiaviProfilo.profilo('u1'));
      expect(stato).toMatchObject({ fetchStatus: 'idle', status: 'error' });
    });
    expect(letture).toBe(2);
    await waitFor(() =>
      expect(screen.getByTestId('consenso').props.accessibilityState).toMatchObject({
        checked: true,
      }),
    );
  });

  it.each([
    ['la rete manca', new TypeError('Network request failed'), /Connessione/],
    ['il profilo non c’è più', { code: '42501' }, /Non trovo il tuo profilo/],
  ])('se %s lo dice e lascia l’interruttore com’era', async (_caso, error, frase) => {
    await mostra(<NotificheProfilo />, risposte({ 'rpc:cambia_consenso': { data: null, error } }));
    await fireEvent.press(await screen.findByTestId('consenso'));
    expect(await screen.findByText(frase)).toBeTruthy();
    expect(screen.getByTestId('consenso').props.accessibilityState).toMatchObject({
      checked: false,
    });
  });

  it('il secondo consenso si chiede solo con il primo acceso, ed è spento di partenza (T5-01)', async () => {
    const finto = await mostra(<NotificheProfilo />);
    const primo = await screen.findByTestId('consenso');
    expect(screen.queryByTestId('consenso-abitudini')).toBeNull();
    await fireEvent.press(primo);
    const secondo = await screen.findByTestId('consenso-abitudini');
    expect(secondo.props.accessibilityState).toMatchObject({ checked: false });
    await fireEvent.press(secondo);
    await waitFor(() =>
      expect(screen.getByTestId('consenso-abitudini').props.accessibilityState).toMatchObject({
        checked: true,
      }),
    );
    expect(finto.chiamate).toContainEqual({
      tabella: 'rpc:cambia_consenso',
      metodo: 'rpc',
      argomenti: [{ quale: 'abitudini', valore: true, testo: 2 }],
    });
  });

  it('spegnere il primo spegne anche il secondo, e lo dice', async () => {
    await mostra(
      <NotificheProfilo />,
      risposte(
        databaseProfilo({ ...profilo, consenso_promozioni: true, consenso_abitudini: true }),
      ),
    );
    await fireEvent.press(await screen.findByTestId('consenso'));
    expect(await screen.findByText(/Abbiamo spento anche “Avvisi in base/)).toBeTruthy();
    expect(screen.queryByTestId('consenso-abitudini')).toBeNull();
  });

  it('spegnere il primo quando il secondo era già spento non dice niente in più', async () => {
    await mostra(
      <NotificheProfilo />,
      risposte(databaseProfilo({ ...profilo, consenso_promozioni: true })),
    );
    await fireEvent.press(await screen.findByTestId('consenso'));
    await waitFor(() => expect(screen.queryByTestId('consenso-abitudini')).toBeNull());
    expect(screen.queryByText(/Abbiamo spento anche/)).toBeNull();
  });

  it('due tocchi veloci sul consenso fanno un solo salvataggio', async () => {
    const finto = await mostra(<NotificheProfilo />);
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
    expect(finto.chiamate.filter((c) => c.tabella === 'rpc:cambia_consenso')).toHaveLength(1);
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
    expect(screen.getByText('Questa data non esiste: controlla giorno e mese.')).toBeTruthy();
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

  // Aperta da un indirizzo, sotto c'è il profilo: lo prova navigazione/profilo-indirizzo.test.tsx.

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
