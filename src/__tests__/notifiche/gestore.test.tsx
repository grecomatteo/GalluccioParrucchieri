import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render as renderRNTL } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { AppState } from 'react-native';

import { GestoreNotifiche } from '@/lib/notifiche/gestore';
import { preparaCanaleSalone, registraTelefono, statoPermesso } from '@/lib/notifiche/telefono';
import { dimenticaEsitiMostrati, ricordaEsitoMostrato } from '@/lib/notifiche/tipi';
import { useRuolo } from '@/lib/ruolo';
import { useSessione } from '@/lib/sessione';

const ID = 'c0000000-0000-4000-8000-000000000001';

jest.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
  setNotificationHandler: jest.fn(),
  useLastNotificationResponse: jest.fn(() => null),
  clearLastNotificationResponse: jest.fn(),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), dismissTo: jest.fn(), navigate: jest.fn() },
  useSegments: jest.fn(() => ['(gestionale)']),
  useNavigationContainerRef: () => ({ getRootState: () => undefined }),
}));
jest.mock('@/lib/notifiche/telefono', () => ({
  registraTelefono: jest.fn(() => Promise.resolve('registrato')),
  statoPermesso: jest.fn(() => Promise.resolve('concesso')),
  preparaCanaleSalone: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/lib/ruolo', () => ({ ...jest.requireActual('@/lib/ruolo'), useRuolo: jest.fn() }));

// Con la cache vera: il gestore rilegge gli appuntamenti quando arriva o si tocca una notifica.
let cache = new QueryClient();
function render(elemento: ReactElement) {
  return renderRNTL(elemento, {
    wrapper: ({ children }) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>,
  });
}
jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn(() => ({})) }));

// Il gestore del primo piano si imposta quando il modulo si carica: lo si prende subito.
const gestorePrimoPiano = jest.mocked(Notifications.setNotificationHandler).mock.calls[0]?.[0];

function sessione(id: string | null) {
  jest
    .mocked(useSessione)
    .mockReturnValue({ sessione: id ? { user: { id } } : null, caricamento: false } as never);
}

function risposta(data: unknown, identifier = 'n1', azione?: string, date = 1) {
  return {
    actionIdentifier: azione ?? Notifications.DEFAULT_ACTION_IDENTIFIER,
    notification: { date, request: { identifier, content: { data } } },
  } as never;
}

beforeEach(() => {
  jest.clearAllMocks();
  cache = new QueryClient();
  jest.mocked(useRuolo).mockReturnValue({ stato: 'cliente' } as never);
  jest.mocked(statoPermesso).mockResolvedValue('concesso');
  // Il preset di jest-expo finge già AppState.addEventListener, condiviso fra i test: si rimette a
  // posto (docs/guida/controlli-automatici.md).
  jest
    .spyOn(AppState, 'addEventListener')
    .mockReset()
    .mockImplementation(() => ({ remove: jest.fn() }) as never);
  sessione('utente-1');
  dimenticaEsitiMostrati();
  jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(null);
});

describe('registrazione', () => {
  it('con la sessione registra il telefono, al ritorno in primo piano al massimo ogni 10 minuti', async () => {
    const ascolta = jest.mocked(AppState.addEventListener);
    const ora = jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 12, 10));
    await render(<GestoreNotifiche />);
    await act(async () => undefined);
    expect(registraTelefono).toHaveBeenCalledTimes(1);
    const cambio = ascolta.mock.calls.at(-1)?.[1] as (s: string) => void;
    await act(async () => cambio('active'));
    expect(registraTelefono).toHaveBeenCalledTimes(1);
    ora.mockReturnValue(Date.UTC(2026, 11, 12, 10, 11));
    await act(async () => cambio('active'));
    expect(registraTelefono).toHaveBeenCalledTimes(2);
  });

  it('un permesso cambiato dalle impostazioni si registra subito, anche entro i 10 minuti', async () => {
    const ascolta = jest.mocked(AppState.addEventListener);
    jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 12, 10));
    await render(<GestoreNotifiche />);
    await act(async () => undefined);
    const cambio = ascolta.mock.calls.at(-1)?.[1] as (s: string) => void;
    jest.mocked(statoPermesso).mockResolvedValue('negato');
    await act(async () => cambio('active'));
    expect(registraTelefono).toHaveBeenCalledTimes(2);
    await act(async () => cambio('active'));
    expect(registraTelefono).toHaveBeenCalledTimes(2);
  });

  it('senza sessione non registra; al nuovo accesso sì', async () => {
    sessione(null);
    const schermata = await render(<GestoreNotifiche />);
    expect(registraTelefono).not.toHaveBeenCalled();
    sessione('utente-2');
    await schermata.rerender(<GestoreNotifiche />);
    await act(async () => undefined);
    expect(registraTelefono).toHaveBeenCalledTimes(1);
  });
});

describe('tocco sulla notifica', () => {
  it('apre il dettaglio, una volta sola per notifica', async () => {
    jest
      .mocked(Notifications.useLastNotificationResponse)
      .mockReturnValue(risposta({ tipo: 'promemoria_giorno_prima', appuntamento_id: ID }));
    const schermata = await render(<GestoreNotifiche />);
    await schermata.rerender(<GestoreNotifiche />);
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith(`/appuntamenti/${ID}`, { withAnchor: true });
    expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();
  });

  it('un’altra notifica dello stesso appuntamento (stesso identifier su iPhone) si apre anche lei', async () => {
    // Su iPhone l'identifier di una push con apns-collapse-id è il collapse id: il postino usa
    // l'id dell'appuntamento, quindi conferma, promemoria e annullamento hanno lo stesso.
    jest
      .mocked(Notifications.useLastNotificationResponse)
      .mockReturnValue(risposta({ tipo: 'confermata', appuntamento_id: ID }, ID, undefined, 1000));
    const schermata = await render(<GestoreNotifiche />);
    expect(router.push).toHaveBeenCalledTimes(1);
    // Il gestore ha chiamato clearLastNotificationResponse: il hook torna a null...
    jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(null as never);
    await schermata.rerender(<GestoreNotifiche />);
    // ...ore dopo il cliente tocca "Il salone ha annullato l'appuntamento".
    jest
      .mocked(Notifications.useLastNotificationResponse)
      .mockReturnValue(
        risposta({ tipo: 'annullata_dal_salone', appuntamento_id: ID }, ID, undefined, 9000),
      );
    await schermata.rerender(<GestoreNotifiche />);
    expect(router.push).toHaveBeenCalledTimes(2);
    // La stessa risposta letta di nuovo (nuovo oggetto) non apre una seconda volta.
    jest
      .mocked(Notifications.useLastNotificationResponse)
      .mockReturnValue(
        risposta({ tipo: 'annullata_dal_salone', appuntamento_id: ID }, ID, undefined, 9000),
      );
    await schermata.rerender(<GestoreNotifiche />);
    expect(router.push).toHaveBeenCalledTimes(2);
  });

  it('al ritorno in primo piano rilegge gli appuntamenti (notifica arrivata con l’app in sfondo)', async () => {
    const rileggi = jest.spyOn(cache, 'invalidateQueries');
    const ascolta = jest.mocked(AppState.addEventListener);
    await render(<GestoreNotifiche />);
    await act(async () => undefined);
    const cambio = ascolta.mock.calls.at(-1)?.[1] as (s: string) => void;
    await act(async () => cambio('background'));
    expect(rileggi).not.toHaveBeenCalled();
    await act(async () => cambio('active'));
    expect(rileggi).toHaveBeenCalledWith({ queryKey: ['appuntamenti'] }, { cancelRefetch: false });
  });

  it('arrivo e tocco rileggono gli appuntamenti (il salone può aver annullato)', async () => {
    const rileggi = jest.spyOn(cache, 'invalidateQueries');
    await render(<GestoreNotifiche />);
    const arrivo = jest.mocked(Notifications.addNotificationReceivedListener).mock.calls[0]?.[0];
    await act(async () => arrivo?.({} as never));
    expect(rileggi).toHaveBeenCalledWith({ queryKey: ['appuntamenti'] });
  });

  it('ignora tipi sconosciuti, id manomessi e azioni diverse dal tocco', async () => {
    for (const r of [
      risposta({ tipo: 'promo', appuntamento_id: ID }, 'a'),
      risposta({ tipo: 'confermata', appuntamento_id: '/profilo' }, 'b'),
      risposta(
        { tipo: 'confermata', appuntamento_id: ID },
        'c',
        'expo.modules.notifications.actions.DISMISS',
      ),
    ]) {
      jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(r);
      await render(<GestoreNotifiche />);
    }
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('in primo piano', () => {
  it('l’esito appena visto non si mostra, il resto sì', async () => {
    expect(gestorePrimoPiano).toBeDefined();
    const notifica = (data: unknown) => ({ request: { content: { data } } }) as never;
    ricordaEsitoMostrato([ID]);
    const nascosta = await gestorePrimoPiano!.handleNotification(
      notifica({ tipo: 'confermata', appuntamento_id: ID }),
    );
    expect(nascosta).toMatchObject({ shouldShowBanner: false, shouldPlaySound: false });
    const mostrata = await gestorePrimoPiano!.handleNotification(
      notifica({ tipo: 'promemoria_ora_prima', appuntamento_id: ID }),
    );
    expect(mostrata).toMatchObject({ shouldShowBanner: true, shouldShowList: true });
  });
});

describe('avvisi dello staff', () => {
  const avviso = { tipo: 'staff_nuova', appuntamento_id: ID };

  it('per lo staff il tocco apre l agenda sull appuntamento e il canale "Salone" c è', async () => {
    jest.mocked(useRuolo).mockReturnValue({ stato: 'staff' } as never);
    jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(risposta(avviso));
    await render(<GestoreNotifiche />);
    // Torna all'agenda che c'è (chiudendo un dettaglio aperto), mai una seconda agenda impilata.
    expect(router.dismissTo).toHaveBeenCalledWith(`/agenda?apri=${ID}`);
    expect(router.push).not.toHaveBeenCalled();
    expect(preparaCanaleSalone).toHaveBeenLastCalledWith(true);
    expect(
      gestorePrimoPiano && (await gestorePrimoPiano.handleNotification(notificaDi(avviso))),
    ).toMatchObject({ shouldShowBanner: true });
  });

  it('all avvio il tocco aspetta il ruolo, poi apre', async () => {
    jest.mocked(useRuolo).mockReturnValue({ stato: 'attesa' } as never);
    jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(risposta(avviso));
    const schermata = await render(<GestoreNotifiche />);
    expect(router.dismissTo).not.toHaveBeenCalled();
    expect(preparaCanaleSalone).not.toHaveBeenCalled();
    jest.mocked(useRuolo).mockReturnValue({ stato: 'staff' } as never);
    await schermata.rerender(<GestoreNotifiche />);
    expect(router.dismissTo).toHaveBeenCalledTimes(1);
  });

  it('prima del codice il telefono dello staff non si registra; appena scritto sì', async () => {
    jest.mocked(useRuolo).mockReturnValue({ stato: 'codice' } as never);
    const schermata = await render(<GestoreNotifiche />);
    await act(async () => undefined);
    expect(registraTelefono).not.toHaveBeenCalled();
    expect(preparaCanaleSalone).not.toHaveBeenCalled();
    jest.mocked(useRuolo).mockReturnValue({ stato: 'staff' } as never);
    await schermata.rerender(<GestoreNotifiche />);
    await act(async () => undefined);
    expect(registraTelefono).toHaveBeenCalledTimes(1);
  });

  it('su un telefono dove ora c è un cliente: niente banner, il tocco non apre niente, canale tolto', async () => {
    jest.mocked(useRuolo).mockReturnValue({ stato: 'cliente' } as never);
    jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(risposta(avviso));
    await render(<GestoreNotifiche />);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();
    expect(preparaCanaleSalone).toHaveBeenLastCalledWith(false);
    expect(
      gestorePrimoPiano && (await gestorePrimoPiano.handleNotification(notificaDi(avviso))),
    ).toMatchObject({ shouldShowBanner: false, shouldPlaySound: false });
  });

  it('l arrivo di un avviso segna vecchia l agenda, non gli appuntamenti del cliente', async () => {
    jest.mocked(useRuolo).mockReturnValue({ stato: 'staff' } as never);
    const rileggi = jest.spyOn(cache, 'invalidateQueries');
    await render(<GestoreNotifiche />);
    const arrivo = jest
      .mocked(Notifications.addNotificationReceivedListener)
      .mock.calls.at(-1)?.[0];
    await act(async () => arrivo?.(notificaDi(avviso)));
    expect(rileggi).toHaveBeenCalledWith({ queryKey: ['gestionale', 'utente-1', 'agenda'] });
    expect(rileggi).not.toHaveBeenCalledWith({ queryKey: ['appuntamenti'] });
  });
});

describe('carta piena e fine giornata', () => {
  const premio = { tipo: 'premio_pronto' };
  const giornata = { tipo: 'fine_giornata', giornata: '2027-01-12' };
  const percorso = '/agenda/fine-giornata?giorno=2027-01-12';
  const toccata = (data: unknown) =>
    jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(risposta(data));

  it('la carta piena torna alle schede e rilegge la carta, non gli appuntamenti', async () => {
    const rileggi = jest.spyOn(cache, 'invalidateQueries');
    toccata(premio);
    await render(<GestoreNotifiche />);
    expect(router.dismissTo).toHaveBeenCalledWith('/carta');
    expect(router.push).not.toHaveBeenCalled();
    expect(rileggi.mock.calls).toEqual([[{ queryKey: ['carta', 'utente-1'] }]]);
  });

  it('l arrivo della carta piena la rilegge', async () => {
    const rileggi = jest.spyOn(cache, 'invalidateQueries');
    await render(<GestoreNotifiche />);
    const arrivo = jest
      .mocked(Notifications.addNotificationReceivedListener)
      .mock.calls.at(-1)?.[0];
    await act(async () => arrivo?.(notificaDi(premio)));
    expect(rileggi.mock.calls).toEqual([[{ queryKey: ['carta', 'utente-1'] }]]);
  });

  it('la fine giornata, ad app chiusa, aspetta il ruolo e si apre sopra l agenda', async () => {
    jest.mocked(useRuolo).mockReturnValue({ stato: 'attesa' } as never);
    toccata(giornata);
    const schermata = await render(<GestoreNotifiche />);
    expect(router.navigate).not.toHaveBeenCalled();
    jest.mocked(useRuolo).mockReturnValue({ stato: 'staff' } as never);
    await schermata.rerender(<GestoreNotifiche />);
    await schermata.rerender(<GestoreNotifiche />);
    expect(jest.mocked(router.dismissTo).mock.calls).toEqual([['/agenda']]);
    expect(jest.mocked(router.navigate).mock.calls).toEqual([[percorso, { withAnchor: true }]]);
  });

  it('dove ora c è un cliente la fine giornata non apre niente', async () => {
    toccata(giornata);
    await render(<GestoreNotifiche />);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });
});

function notificaDi(data: unknown) {
  return { request: { content: { data } } } as never;
}

describe('avviso del salone', () => {
  it('al ritorno in primo piano si rileggono anche gli avvisi', async () => {
    await render(<GestoreNotifiche />);
    await act(async () => undefined);
    const segna = jest.spyOn(cache, 'invalidateQueries');
    const cambio = jest.mocked(AppState.addEventListener).mock.calls.at(-1)?.[1] as (
      s: string,
    ) => void;
    await act(async () => cambio('active'));
    expect(segna.mock.calls.map((c) => c[0]?.queryKey)).toContainEqual(['miei-avvisi']);
  });

  it('l arrivo rilegge gli avvisi di chi è entrato, non gli appuntamenti', async () => {
    const segna = jest.spyOn(cache, 'invalidateQueries');
    await render(<GestoreNotifiche />);
    const arrivo = jest.mocked(Notifications.addNotificationReceivedListener).mock.calls[0]?.[0];
    segna.mockClear();
    arrivo?.({ request: { content: { data: { tipo: 'avviso', avviso_id: ID } } } } as never);
    expect(segna.mock.calls.map((c) => c[0]?.queryKey)).toEqual([['miei-avvisi', 'utente-1']]);
  });
});
