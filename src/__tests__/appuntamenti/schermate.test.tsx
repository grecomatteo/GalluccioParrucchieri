import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import * as ExpoRouter from 'expo-router';
import { router, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { clientFinto, type Risposta } from '@/aiuti-test/client-supabase-finto';
import Appuntamento from '@/app/appuntamenti/[id]';
import Appuntamenti from '@/app/appuntamenti/index';
import { ElencoAppuntamentiSkeleton } from '@/components/appuntamenti/elenco';
import { daRigaMiei } from '@/lib/appuntamenti';
import { aggiungiAlCalendario } from '@/lib/calendario';
import { creaClientDati } from '@/lib/dati/client';
import { dimenticaEsitiMostrati, mostraInPrimoPiano } from '@/lib/notifiche/tipi';
import { supabase } from '@/lib/supabase';
import { tema } from '@/theme';

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    navigate: jest.fn(),
    setParams: jest.fn(),
    dismissTo: jest.fn(),
    dismissAll: jest.fn(),
    canDismiss: jest.fn(() => true),
    canGoBack: jest.fn(() => true),
  },
  useLocalSearchParams: jest.fn(() => ({})),
  useIsFocused: jest.fn(() => true),
  useFocusEffect: (effetto: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(effetto, [effetto]),
  useRouter: () => jest.requireMock('expo-router').router,
  // I parametri di questa schermata (non di quella in vista).
  navigazione: { setParams: jest.fn() },
  useNavigation: () => jest.requireMock('expo-router').navigazione,
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: { user: { id: 'u1' } }, caricamento: false, configurato: true }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/calendario', () => ({
  ...jest.requireActual('@/lib/calendario/evento'),
  aggiungiAlCalendario: jest.fn(async () => 'fatto'),
}));
// Mercoledì 9 dicembre 2026, 11:00 a Roma.
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: () => new Date('2026-12-09T10:00:00Z'),
}));

const PROSSIMO = '11111111-1111-4111-8111-111111111111';
const PIU_AVANTI = '22222222-2222-4222-8222-222222222222';
const FATTO = '33333333-3333-4333-8333-333333333333';
const DISDETTO = '44444444-4444-4444-8444-444444444444';
const SPOSTATO = '55555555-5555-4555-8555-555555555555';
const DAL_SALONE = '66666666-6666-4666-8666-666666666666';

function app(id: string, p: Record<string, unknown> = {}) {
  return {
    id,
    inizio: '2026-12-10T16:30:00+00:00',
    fine: '2026-12-10T17:10:00+00:00',
    stato: 'prenotato',
    motivo_annullamento: null,
    sostituisce_id: null,
    prezzo_centesimi: 2200,
    servizio_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    servizio_nome: 'Sfumatura',
    servizio_attivo: true,
    barbiere_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    barbiere_nome: 'Luigi',
    barbiere_attivo: true,
    modificabile_fino: '2026-12-10T13:30:00+00:00',
    ...p,
  };
}

const tutti = [
  app(PIU_AVANTI, {
    inizio: '2026-12-24T09:00:00+00:00',
    fine: '2026-12-24T09:20:00+00:00',
    servizio_nome: 'Barba',
    prezzo_centesimi: 1200,
    modificabile_fino: '2026-12-24T06:00:00+00:00',
  }),
  app(PROSSIMO),
  app(FATTO, {
    inizio: '2026-12-01T09:00:00+00:00',
    fine: '2026-12-01T09:40:00+00:00',
    stato: 'svolto',
    modificabile_fino: null,
  }),
  app(DISDETTO, {
    inizio: '2026-11-20T09:00:00+00:00',
    fine: '2026-11-20T09:40:00+00:00',
    stato: 'annullato',
    motivo_annullamento: 'disdetta_cliente',
    modificabile_fino: null,
  }),
  app(SPOSTATO, {
    inizio: '2026-12-10T08:00:00+00:00',
    fine: '2026-12-10T08:40:00+00:00',
    stato: 'annullato',
    motivo_annullamento: 'spostato',
    modificabile_fino: null,
  }),
  app(DAL_SALONE, {
    inizio: '2026-11-10T09:00:00+00:00',
    fine: '2026-11-10T09:40:00+00:00',
    stato: 'annullato',
    motivo_annullamento: 'salone',
    modificabile_fino: null,
  }),
];

const impostazioni = {
  fuso_orario: 'Europe/Rome',
  giorni_prenotabili: 60,
  ore_limite_modifica: 3,
  telefono: '+390984123456',
  whatsapp: '+390984123456',
};

function risposte(sovrascrivi: Record<string, Risposta> = {}) {
  return {
    impostazioni_salone: { data: impostazioni, error: null },
    orari_settimanali: { data: [], error: null },
    'rpc:orari_salone': { data: [], error: null },
    'rpc:miei_appuntamenti': { data: tutti, error: null },
    'rpc:annulla_appuntamento': { data: null, error: null },
    ...sovrascrivi,
  } as Record<string, Risposta>;
}

const clientiAperti: QueryClient[] = [];

function prepara(sovrascrivi?: Record<string, Risposta>) {
  const finto = clientFinto(risposte(sovrascrivi));
  jest.mocked(supabase).mockReturnValue(finto.client);
  const client = creaClientDati();
  // Le opzioni vere (freschezza di 5 minuti comprese), senza i nuovi tentativi.
  const vere = client.getDefaultOptions();
  client.setDefaultOptions({
    queries: { ...vere.queries, retry: false },
    mutations: { ...vere.mutations, retry: false },
  });
  clientiAperti.push(client);
  function Contenitore({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return { ...finto, client, Contenitore };
}

function parametri(p: Record<string, string>) {
  jest.mocked(useLocalSearchParams).mockReturnValue(p);
}

beforeEach(() => {
  jest.clearAllMocks();
  dimenticaEsitiMostrati();
  parametri({});
});
afterEach(() => {
  for (const c of clientiAperti.splice(0)) c.clear();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('elenco degli appuntamenti', () => {
  it('mentre legge c’è un solo skeleton, con un nome per lo screen reader', async () => {
    // Lo skeleton da solo: con il client finto la risposta arriva subito e la schermata vera
    // potrebbe averlo già tolto.
    await render(<ElencoAppuntamentiSkeleton onIndietro={() => undefined} />);
    expect(screen.getAllByLabelText('Caricamento degli appuntamenti')).toHaveLength(1);
  });

  it('aperto da un collegamento, il tasto indietro di Android porta al profilo', async () => {
    const ascolta = jest.spyOn(ReactNative.BackHandler, 'addEventListener');
    jest.mocked(router.canGoBack).mockReturnValue(false);
    const { Contenitore } = prepara();
    await render(<Appuntamenti />, { wrapper: Contenitore });
    await screen.findByTestId('primo-prossimo');
    const gestore = ascolta.mock.calls.find(([e]) => e === 'hardwareBackPress')?.[1] as
      (() => boolean) | undefined;
    expect(gestore).toBeDefined();
    let gestito = false;
    await act(async () => {
      gestito = gestore?.() ?? false;
    });
    expect(gestito).toBe(true);
    expect(router.replace).toHaveBeenCalledWith('/profilo');
    // Con una schermata sotto, decide il navigatore (torna a quella).
    jest.mocked(router.canGoBack).mockReturnValue(true);
    expect(gestore?.()).toBe(false);
  });

  it('il primo prossimo è la card, gli altri sotto "Più avanti"', async () => {
    const { Contenitore } = prepara();
    await render(<Appuntamenti />, { wrapper: Contenitore });
    const card = await screen.findByTestId('primo-prossimo');
    expect(card).toBeTruthy();
    // Con il numero del giorno e il prezzo letto (quello grande in trasparenza è decorativo).
    expect(screen.getByText('Gio 10 · 17:30')).toBeTruthy();
    // La stessa card della Home: lo screen reader sente la data per esteso, come nelle righe.
    expect(screen.getByLabelText('Giovedì 10 dicembre alle 17:30')).toBeTruthy();
    expect(screen.getByText(/^Sfumatura con Luigi · \d+(,\d{2})? €$/)).toBeTruthy();
    // Qui la pillola di destra è sempre "Dettagli", anche quando si potrebbe spostare.
    expect(screen.queryByTestId('primo-prossimo-sposta')).toBeNull();
    await fireEvent.press(screen.getByTestId('primo-prossimo-dettagli'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/appuntamenti/[id]',
      params: { id: PROSSIMO },
    });
    expect(screen.getByText('Più avanti')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Giovedì 24 dicembre, 10:00, Barba, con Luigi' }),
    ).toBeTruthy();
    // I passati non si vedono finché non si sceglie la loro scheda.
    expect(screen.queryByTestId(`appuntamento-${FATTO}`)).toBeNull();
  });

  it('i passati hanno lo stato e lo spostato (vecchio) non compare', async () => {
    const { Contenitore } = prepara();
    await render(<Appuntamenti />, { wrapper: Contenitore });
    await screen.findByTestId('primo-prossimo');
    await fireEvent.press(screen.getByRole('tab', { name: 'Passati' }));
    expect(screen.getByRole('tab', { name: 'Passati' })).toBeSelected();
    expect(screen.getByText(' · Fatto')).toBeTruthy();
    expect(screen.getByText(' · Disdetto')).toBeTruthy();
    expect(screen.getByText(' · Annullato dal salone')).toBeTruthy();
    expect(screen.queryByTestId(`appuntamento-${SPOSTATO}`)).toBeNull();
    // Dal più recente.
    const righe = screen.getAllByTestId(/^appuntamento-/).map((r) => r.props.testID);
    expect(righe).toEqual([
      `appuntamento-${FATTO}`,
      `appuntamento-${DISDETTO}`,
      `appuntamento-${DAL_SALONE}`,
    ]);
  });

  it('con il testo al 200% la tessera della data cresce invece di tagliare', async () => {
    jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({
      width: 390,
      height: 844,
      scale: 3,
      fontScale: 2,
    });
    const { Contenitore } = prepara();
    await render(<Appuntamenti />, { wrapper: Contenitore });
    const tessera = (await screen.findAllByTestId('tessera-data'))[0]!;
    expect(tessera).toHaveStyle({
      minHeight: tema.misura.avatar,
      minWidth: tema.misura.avatar,
    });
    expect(tessera.props.style.height).toBeUndefined();
  });

  it('senza appuntamenti mostra i testi vuoti in tutte e due le schede', async () => {
    const { Contenitore } = prepara({ 'rpc:miei_appuntamenti': { data: [], error: null } });
    await render(<Appuntamenti />, { wrapper: Contenitore });
    expect(await screen.findByTestId('nessun-prossimo')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Passati' }));
    expect(screen.getByTestId('nessun-passato')).toBeTruthy();
  });

  it('se la lettura fallisce mostra l’errore e "Riprova" rilegge', async () => {
    let volte = 0;
    const { Contenitore } = prepara({
      // P0001 non si riprova da solo: l'errore si vede subito.
      'rpc:miei_appuntamenti': () => {
        volte += 1;
        return volte === 1
          ? { data: null, error: { code: 'P0001', message: 'giù' } }
          : { data: tutti, error: null };
      },
    });
    await render(<Appuntamenti />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('button', { name: 'Riprova' }));
    expect(await screen.findByTestId('primo-prossimo')).toBeTruthy();
  });

  it('apre il dettaglio, la nuova prenotazione e torna al profilo', async () => {
    jest.mocked(router.canGoBack).mockReturnValue(false);
    const { Contenitore } = prepara();
    await render(<Appuntamenti />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Dettagli del prossimo appuntamento' }),
    );
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/appuntamenti/[id]',
      params: { id: PROSSIMO },
    });
    await fireEvent.press(screen.getByTestId(`appuntamento-${PIU_AVANTI}`));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/appuntamenti/[id]',
      params: { id: PIU_AVANTI },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Prenota' }));
    expect(router.navigate).toHaveBeenCalledWith('/prenota');
    await fireEvent.press(screen.getByRole('button', { name: 'Indietro' }));
    expect(router.replace).toHaveBeenCalledWith('/profilo');
  });

  it('"Aggiungi al calendario" passa il prossimo appuntamento', async () => {
    const { Contenitore } = prepara();
    await render(<Appuntamenti />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('button', { name: 'Aggiungi al calendario' }));
    await waitFor(() => expect(aggiungiAlCalendario).toHaveBeenCalledTimes(1));
    expect(jest.mocked(aggiungiAlCalendario).mock.calls[0]?.[0]).toMatchObject({
      titolo: 'Sfumatura da Galluccio Parrucchieri',
    });
  });

  /** La cache come la lascia una disdetta riuscita (`useAnnulla` segna subito il disdetto). */
  function conCache(client: QueryClient) {
    client.setQueryData(
      ['appuntamenti', 'miei', 'u1'],
      tutti.map((r) => daRigaMiei(r as never)),
    );
  }

  it('dopo una disdetta mostra l’avviso, toglie subito il parametro e l’avviso dopo 6 secondi', async () => {
    jest.useFakeTimers();
    const navigazione = (ExpoRouter as unknown as { navigazione: { setParams: jest.Mock } })
      .navigazione;
    parametri({ disdetto: DISDETTO });
    const { Contenitore, client } = prepara();
    conCache(client);
    const { rerender } = await render(<Appuntamenti />, { wrapper: Contenitore });
    expect(screen.getByText('Appuntamento disdetto.')).toBeTruthy();
    // Il parametro si toglie da questa schermata, non da quella in vista.
    expect(navigazione.setParams).toHaveBeenCalledWith({ disdetto: undefined });
    expect(router.setParams).not.toHaveBeenCalled();
    parametri({});
    await rerender(<Appuntamenti />);
    expect(screen.getByText('Appuntamento disdetto.')).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(6000);
    });
    expect(screen.queryByText('Appuntamento disdetto.')).toBeNull();
    // Una seconda disdetta la riaccende.
    parametri({ disdetto: DISDETTO });
    await rerender(<Appuntamenti />);
    expect(screen.getByText('Appuntamento disdetto.')).toBeTruthy();
  });

  it('un indirizzo manomesso non mostra l’avviso: id non disdetto, sconosciuto o non valido', async () => {
    const navigazione = (ExpoRouter as unknown as { navigazione: { setParams: jest.Mock } })
      .navigazione;
    for (const valore of [
      PROSSIMO,
      DAL_SALONE,
      '77777777-7777-4777-8777-777777777777',
      '<script>',
    ]) {
      parametri({ disdetto: valore });
      const { Contenitore, client } = prepara();
      conCache(client);
      const vista = await render(<Appuntamenti />, { wrapper: Contenitore });
      await screen.findByTestId('primo-prossimo');
      expect(screen.queryByText('<script>')).toBeNull();
      expect(screen.queryByText('Appuntamento disdetto.')).toBeNull();
      // Il parametro si toglie comunque.
      expect(navigazione.setParams).toHaveBeenCalledWith({ disdetto: undefined });
      await vista.unmount();
    }
  });
});

describe('dettaglio e disdetta', () => {
  it('mostra giorno, ora, limite e valori', async () => {
    parametri({ id: PROSSIMO });
    const { Contenitore } = prepara();
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(await screen.findByRole('header', { name: 'Giovedì 10 alle 17:30.' })).toBeTruthy();
    expect(
      screen.getByText('Puoi spostarlo o disdirlo da qui fino alle 14:30 di domani.'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Servizio: Sfumatura')).toBeTruthy();
    expect(screen.getByLabelText('Durata: 40 minuti')).toBeTruthy();
    expect(screen.getByLabelText('Da pagare in salone: 22 €')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Disdici l’appuntamento' })).toBeTruthy();
  });

  it('disdice dopo la conferma e torna all’elenco con l’avviso', async () => {
    parametri({ id: PROSSIMO });
    const { Contenitore, chiamate } = prepara();
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByTestId('disdici'));
    expect(
      screen.getByText(
        'Liberi il posto di domani alle 17:30 con Luigi. Qualcun altro potrà prenderlo.',
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId('conferma-disdetta'));
    await waitFor(() =>
      expect(router.dismissTo).toHaveBeenCalledWith({
        pathname: '/appuntamenti',
        params: { disdetto: PROSSIMO },
      }),
    );
    expect(chiamate.filter((c) => c.tabella === 'rpc:annulla_appuntamento')).toEqual([
      expect.objectContaining({ argomenti: [{ appuntamento_id: PROSSIMO }] }),
    ]);
    // L'esito si è visto: la notifica "disdetta" con l'app aperta non lo ripete.
    expect(mostraInPrimoPiano({ tipo: 'disdetta', appuntamento_id: PROSSIMO })).toBe(false);
  });

  it('"No, lo tengo" chiude senza disdire', async () => {
    parametri({ id: PROSSIMO });
    const { Contenitore, chiamate } = prepara();
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByTestId('disdici'));
    await fireEvent.press(screen.getByRole('button', { name: 'No, lo tengo' }));
    expect(chiamate.some((c) => c.tabella === 'rpc:annulla_appuntamento')).toBe(false);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('due tocchi su "Sì, disdici" fanno una sola richiesta', async () => {
    parametri({ id: PROSSIMO });
    let risolvi: (v: { data: null; error: null }) => void = () => undefined;
    const { Contenitore, chiamate } = prepara();
    // La disdetta resta in sospeso finché il test non la chiude.
    jest.mocked(supabase).mockReturnValue({
      ...(jest.mocked(supabase)() as object),
      rpc: (nome: string, argomenti?: Record<string, unknown>) => {
        chiamate.push({ tabella: `rpc:${nome}`, metodo: 'rpc', argomenti: [argomenti] });
        if (nome === 'annulla_appuntamento') {
          const richiesta = new Promise((r) => {
            risolvi = r;
          });
          return Object.assign(richiesta, { abortSignal: () => richiesta });
        }
        return Promise.resolve({ data: tutti, error: null });
      },
    } as never);
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByTestId('disdici'));
    await fireEvent.press(screen.getByTestId('conferma-disdetta'));
    await fireEvent.press(screen.getByTestId('conferma-disdetta'));
    expect(chiamate.filter((c) => c.tabella === 'rpc:annulla_appuntamento')).toHaveLength(1);

    await act(async () => risolvi({ data: null, error: null }));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledTimes(1));
  });

  it('se il server dice "oltre il limite" mostra i contatti al posto di "Riprova"', async () => {
    const apri = jest.spyOn(ReactNative.Linking, 'openURL').mockResolvedValue(undefined);
    parametri({ id: PROSSIMO });
    const { Contenitore } = prepara({
      'rpc:annulla_appuntamento': {
        data: null,
        error: { code: 'P0001', hint: 'oltre_limite', message: 'oltre' },
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByTestId('disdici'));
    await fireEvent.press(screen.getByTestId('conferma-disdetta'));
    expect(
      await screen.findByText(
        'Manca troppo poco. Da qui non si può più cambiare. Chiama o scrivi al salone.',
      ),
    ).toBeTruthy();
    expect(screen.queryByTestId('conferma-disdetta')).toBeNull();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Chiama il salone' })[0]!);
    expect(apri).toHaveBeenCalledWith('tel:+390984123456');
    expect(screen.getByRole('button', { name: 'Chiudi' })).toBeTruthy();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('con la rete giù permette di riprovare', async () => {
    parametri({ id: PROSSIMO });
    let volte = 0;
    const { Contenitore } = prepara({
      'rpc:annulla_appuntamento': () => {
        volte += 1;
        return volte === 1
          ? { data: null, error: { message: 'Failed to fetch' } }
          : { data: null, error: null };
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByTestId('disdici'));
    await fireEvent.press(screen.getByTestId('conferma-disdetta'));
    const riprova = await screen.findByRole('button', { name: 'Riprova' });
    await fireEvent.press(riprova);
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledTimes(1));
  });

  it('con la sessione scaduta la chiude qui, e la guardia porta all’accesso', async () => {
    parametri({ id: PROSSIMO });
    const { Contenitore } = prepara({
      'rpc:annulla_appuntamento': { data: null, error: { code: 'PGRST303', message: 'jwt' } },
    });
    const signOut = jest.fn(async () => ({ error: null }));
    Object.assign(supabase(), { auth: { signOut } });
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByTestId('disdici'));
    await fireEvent.press(screen.getByTestId('conferma-disdetta'));
    await waitFor(() => expect(signOut).toHaveBeenCalledWith({ scope: 'local' }));
    expect(router.replace).not.toHaveBeenCalledWith('/accesso');
  });

  it('oltre il limite niente "Disdici": i contatti del salone', async () => {
    parametri({ id: PROSSIMO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [app(PROSSIMO, { modificabile_fino: '2026-12-09T09:00:00+00:00' })],
        error: null,
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(
      await screen.findByText(
        'Manca poco: da qui non si può più spostare né disdire. Per cambiarlo chiama o scrivi al salone.',
      ),
    ).toBeTruthy();
    expect(screen.queryByTestId('disdici')).toBeNull();
    expect(screen.getByRole('button', { name: 'Chiama il salone' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Scrivi al salone su WhatsApp' })).toBeTruthy();
  });

  it('senza limite (ore_limite_modifica nullo) si disdice fino all’inizio', async () => {
    parametri({ id: PROSSIMO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [app(PROSSIMO, { modificabile_fino: '2026-12-10T16:30:00+00:00' })],
        error: null,
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(
      await screen.findByText('Puoi spostarlo o disdirlo da qui fino alle 17:30 di domani.'),
    ).toBeTruthy();
    expect(screen.getByTestId('disdici')).toBeTruthy();
  });

  it('un passato mostra lo stato, il prezzo e nessuna azione', async () => {
    parametri({ id: FATTO });
    const { Contenitore } = prepara();
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(await screen.findByTestId('stato')).toHaveTextContent('Fatto');
    expect(screen.getByLabelText('Prezzo: 22 €')).toBeTruthy();
    expect(screen.queryByTestId('disdici')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Aggiungi al calendario' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Chiama il salone' })).toBeNull();
  });

  it('un id di un altro (o inesistente) dice "Appuntamento non trovato."', async () => {
    parametri({ id: '99999999-9999-4999-8999-999999999999' });
    const { Contenitore } = prepara();
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(await screen.findByRole('header', { name: 'Appuntamento non trovato.' })).toBeTruthy();
  });

  it.each(['chiunque', 'abc', "1' or '1'='1", ''])(
    'un id non valido (%p) riporta all’elenco',
    async (id) => {
      parametri({ id });
      const { Contenitore, chiamate } = prepara();
      await render(<Appuntamento />, { wrapper: Contenitore });
      expect(router.replace).toHaveBeenCalledWith('/appuntamenti');
      expect(chiamate.some((c) => c.tabella === 'rpc:annulla_appuntamento')).toBe(false);
    },
  );

  it('se la lettura fallisce mostra l’errore', async () => {
    parametri({ id: PROSSIMO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: null, error: { code: 'P0001', message: 'giù' } },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(await screen.findByRole('button', { name: 'Riprova' })).toBeTruthy();
  });

  it('con la cache fresca senza l’appuntamento la rilegge, mai skeleton per sempre', async () => {
    parametri({ id: PROSSIMO });
    const { Contenitore, client, chiamate } = prepara();
    // Elenco letto un attimo fa, prima che l'appuntamento esistesse.
    client.setQueryData(['appuntamenti', 'miei', 'u1'], []);
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(await screen.findByRole('header', { name: 'Giovedì 10 alle 17:30.' })).toBeTruthy();
    expect(chiamate.filter((c) => c.tabella === 'rpc:miei_appuntamenti')).toHaveLength(1);
  });

  it('con la cache vecchia e la rete giù mostra "Riprova", non "Appuntamento non trovato."', async () => {
    parametri({ id: PROSSIMO });
    const { Contenitore, client } = prepara({
      'rpc:miei_appuntamenti': { data: null, error: { code: 'P0001', message: 'giù' } },
    });
    client.setQueryData(['appuntamenti', 'miei', 'u1'], []);
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(await screen.findByRole('button', { name: 'Riprova' })).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Appuntamento non trovato.' })).toBeNull();
  });

  it('"Appuntamento non trovato." porta ai tuoi appuntamenti', async () => {
    jest.mocked(router.canGoBack).mockReturnValue(false);
    parametri({ id: '99999999-9999-4999-8999-999999999999' });
    const { Contenitore } = prepara();
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('button', { name: 'I tuoi appuntamenti' }));
    expect(router.replace).toHaveBeenCalledWith('/appuntamenti');
  });

  it('se la risposta della disdetta si perde ma il server l’ha fatta, è un successo', async () => {
    parametri({ id: PROSSIMO });
    let disdetto = false;
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': () => ({
        data: tutti.map((a) =>
          a.id === PROSSIMO && disdetto
            ? { ...a, stato: 'annullato', motivo_annullamento: 'disdetta_cliente' }
            : a,
        ),
        error: null,
      }),
      'rpc:annulla_appuntamento': () => {
        disdetto = true;
        return { data: null, error: { message: 'Failed to fetch' } };
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByTestId('disdici'));
    await fireEvent.press(screen.getByTestId('conferma-disdetta'));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledTimes(1));
  });

  it('dopo la disdetta la cache lo segna disdetto anche se la rilettura fallisce', async () => {
    parametri({ id: PROSSIMO });
    let letture = 0;
    const { Contenitore, client } = prepara({
      'rpc:miei_appuntamenti': () => {
        letture += 1;
        return letture === 1
          ? { data: tutti, error: null }
          : { data: null, error: { code: 'P0001', message: 'giù' } };
      },
    });
    // La card della Home mostrava quello disdetto.
    const prossimo = ['appuntamenti', 'prossimo', 'u1'];
    client.setQueryData(prossimo, { id: PROSSIMO });
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByTestId('disdici'));
    await fireEvent.press(screen.getByTestId('conferma-disdetta'));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledTimes(1));
    // Ora mostra quello dopo, anche se la rilettura non riesce.
    expect(client.getQueryData<{ id: string }>(prossimo)?.id).toBe(PIU_AVANTI);
    const cache = client.getQueryData<{ id: string; stato: string; motivo: string }[]>([
      'appuntamenti',
      'miei',
      'u1',
    ]);
    expect(cache?.find((a) => a.id === PROSSIMO)).toMatchObject({
      stato: 'annullato',
      motivo: 'disdetta_cliente',
    });
  });

  it('un rifiuto "ricarica" mostra solo "Chiudi"', async () => {
    parametri({ id: PROSSIMO });
    const { Contenitore } = prepara({
      'rpc:annulla_appuntamento': {
        data: null,
        error: { code: 'P0001', hint: 'non_trovato', message: 'x' },
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByTestId('disdici'));
    await fireEvent.press(screen.getByTestId('conferma-disdetta'));
    expect(await screen.findByRole('button', { name: 'Chiudi' })).toBeTruthy();
    expect(screen.queryByTestId('conferma-disdetta')).toBeNull();
  });

  it('in corso: lo dice e non propone di chiamare né di disdire', async () => {
    parametri({ id: PROSSIMO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [
          app(PROSSIMO, {
            inizio: '2026-12-09T09:45:00+00:00',
            fine: '2026-12-09T10:25:00+00:00',
            modificabile_fino: '2026-12-09T06:45:00+00:00',
          }),
        ],
        error: null,
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(await screen.findByTestId('stato')).toHaveTextContent('In corso');
    expect(screen.queryByTestId('disdici')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Chiama il salone' })).toBeNull();
  });

  it('oltre il limite e senza contatti dice di passare in salone', async () => {
    parametri({ id: PROSSIMO });
    const { Contenitore } = prepara({
      impostazioni_salone: {
        data: { fuso_orario: 'Europe/Rome', giorni_prenotabili: 60, ore_limite_modifica: 3 },
        error: null,
      },
      'rpc:miei_appuntamenti': {
        data: [app(PROSSIMO, { modificabile_fino: '2026-12-09T09:00:00+00:00' })],
        error: null,
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(
      await screen.findByText(
        'Manca poco: da qui non si può più spostare né disdire. Per cambiarlo passa in salone.',
      ),
    ).toBeTruthy();
  });

  it('oltre il limite, se i contatti non si leggono, non dice "passa in salone"', async () => {
    parametri({ id: PROSSIMO });
    const { Contenitore } = prepara({
      'rpc:orari_salone': { data: null, error: { code: 'P0001', message: 'giù' } },
      'rpc:miei_appuntamenti': {
        data: [app(PROSSIMO, { modificabile_fino: '2026-12-09T09:00:00+00:00' })],
        error: null,
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(
      await screen.findByText(
        'Manca poco: da qui non si può più spostare né disdire. Per cambiarlo contatta il salone.',
      ),
    ).toBeTruthy();
  });

  it('il vecchio appuntamento di uno spostamento si legge "Spostato"', async () => {
    parametri({ id: SPOSTATO });
    const { Contenitore } = prepara();
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(await screen.findByTestId('stato')).toHaveTextContent('Spostato');
    // Qui il nuovo non è tra i suoi: almeno l'elenco, mai un vicolo cieco.
    expect(screen.getByTestId('vedi-nuovo')).toHaveTextContent('I tuoi appuntamenti');
  });

  it('dall’email della prima conferma si passa a quello che vale adesso, anche dopo due spostamenti', async () => {
    const TERZO = '99999999-9999-4999-8999-999999999999';
    parametri({ id: SPOSTATO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [
          ...tutti.map((a) => (a.id === DISDETTO ? { ...a, sostituisce_id: SPOSTATO } : a)),
          app(TERZO, {
            inizio: '2026-12-22T09:00:00+00:00',
            fine: '2026-12-22T09:40:00+00:00',
            sostituisce_id: DISDETTO,
          }),
        ],
        error: null,
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('button', { name: 'Vedi quello nuovo' }));
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/appuntamenti/[id]',
      params: { id: TERZO },
    });
  });

  it('un passato dell’anno scorso, con il barbiere e il servizio disattivati, si legge con l’anno', async () => {
    parametri({ id: FATTO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [
          app(FATTO, {
            inizio: '2025-12-01T09:00:00+00:00',
            fine: '2025-12-01T09:40:00+00:00',
            stato: 'svolto',
            modificabile_fino: null,
            barbiere_attivo: false,
            servizio_attivo: false,
          }),
        ],
        error: null,
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(
      await screen.findByRole('header', { name: /^Lunedì 1 dicembre 2025 alle/ }),
    ).toBeTruthy();
    expect(screen.getByLabelText('Barbiere: Luigi')).toBeTruthy();
    expect(screen.getByLabelText('Servizio: Sfumatura')).toBeTruthy();
  });
});
