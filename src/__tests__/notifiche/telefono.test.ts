import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import {
  chiediPermesso,
  registraTelefono,
  statoPermesso,
  togliTelefono,
} from '@/lib/notifiche/telefono';

jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(() => Promise.resolve(null)),
}));
jest.mock('expo-device', () => ({ isDevice: true }));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { eas: { projectId: 'progetto-1' } } }, easConfig: null },
}));

// La memoria del telefono in un oggetto: il salvataggio vero è nativo.
const salvato: { token: string | null; sospeso: string | null; vista: boolean } = {
  token: null,
  sospeso: null,
  vista: false,
};
jest.mock('@/lib/notifiche/memoria', () => ({
  memoriaNotifiche: {
    spiegazioneVista: () => salvato.vista,
    ricordaSpiegazioneVista: () => {
      salvato.vista = true;
    },
    token: () => salvato.token,
    ricordaToken: (t: string | null) => {
      salvato.token = t;
    },
    tokenDaTogliere: () => salvato.sospeso,
    ricordaTokenDaTogliere: (t: string | null) => {
      salvato.sospeso = t;
    },
  },
}));

const TOKEN = 'ExponentPushToken[abcdefghij123]';
const VECCHIO = 'ExponentPushToken[vecchio000000]';

function permesso(stato: 'granted' | 'denied' | 'undetermined', canAskAgain = true) {
  return { granted: stato === 'granted', status: stato, canAskAgain, expires: 'never' };
}

beforeEach(() => {
  salvato.token = null;
  salvato.sospeso = null;
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(permesso('granted') as never);
  jest.mocked(Notifications.getExpoPushTokenAsync).mockResolvedValue({
    type: 'expo',
    data: TOKEN,
  });
  (Device as { isDevice: boolean }).isDevice = true;
  Platform.OS = 'ios';
});

describe('stato del permesso', () => {
  it('concesso, da chiedere, negato (anche se non si può più chiedere)', async () => {
    expect(await statoPermesso()).toBe('concesso');
    jest
      .mocked(Notifications.getPermissionsAsync)
      .mockResolvedValue(permesso('undetermined') as never);
    expect(await statoPermesso()).toBe('da_chiedere');
    jest
      .mocked(Notifications.getPermissionsAsync)
      .mockResolvedValue(permesso('undetermined', false) as never);
    expect(await statoPermesso()).toBe('negato');
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(permesso('denied') as never);
    expect(await statoPermesso()).toBe('negato');
    jest.mocked(Notifications.getPermissionsAsync).mockRejectedValue(new Error('modulo'));
    expect(await statoPermesso()).toBe('negato');
  });

  it('su Android crea i due canali prima della richiesta del sistema', async () => {
    Platform.OS = 'android';
    jest
      .mocked(Notifications.requestPermissionsAsync)
      .mockResolvedValue(permesso('granted') as never);
    expect(await chiediPermesso()).toBe('concesso');
    const canali = jest
      .mocked(Notifications.setNotificationChannelAsync)
      .mock.calls.map((c) => c[0]);
    expect(canali).toEqual(['appuntamenti', 'promemoria']);
    const ordineCanale = jest.mocked(Notifications.setNotificationChannelAsync).mock
      .invocationCallOrder[0] as number;
    const ordineRichiesta = jest.mocked(Notifications.requestPermissionsAsync).mock
      .invocationCallOrder[0] as number;
    expect(ordineCanale).toBeLessThan(ordineRichiesta);
  });
});

describe('registrazione', () => {
  it('con il permesso registra il token e lo ricorda', async () => {
    const { client, chiamate } = clientFinto({
      'rpc:registra_dispositivo': { data: null, error: null },
    });
    expect(await registraTelefono(client)).toBe('registrato');
    expect(chiamate).toEqual([
      {
        tabella: 'rpc:registra_dispositivo',
        metodo: 'rpc',
        argomenti: [{ token: TOKEN, piattaforma: 'ios' }],
      },
    ]);
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'progetto-1' });
    expect(salvato.token).toBe(TOKEN);
  });

  it('il token in sospeso dopo un’uscita senza rete, se è lo stesso, ora è dell’account aperto', async () => {
    salvato.sospeso = TOKEN;
    const { client } = clientFinto({ 'rpc:registra_dispositivo': { data: null, error: null } });
    await registraTelefono(client);
    expect(salvato.sospeso).toBeNull();
  });

  it('se il server rifiuta non ricorda nulla', async () => {
    const { client } = clientFinto({
      'rpc:registra_dispositivo': {
        data: null,
        error: { code: 'P0001', hint: 'token_non_valido' },
      },
    });
    expect(await registraTelefono(client)).toBe('errore');
    expect(salvato.token).toBeNull();
  });

  it('simulatore, progetto EAS mancante o Expo che non risponde: niente token, niente richiesta', async () => {
    const { client, chiamate } = clientFinto({});
    (Device as { isDevice: boolean }).isDevice = false;
    expect(await registraTelefono(client)).toBe('senza_token');
    (Device as { isDevice: boolean }).isDevice = true;
    const config = Constants as unknown as { expoConfig: { extra: unknown } };
    const prima = config.expoConfig.extra;
    config.expoConfig.extra = {};
    expect(await registraTelefono(client)).toBe('senza_token');
    config.expoConfig.extra = prima;
    jest.mocked(Notifications.getExpoPushTokenAsync).mockRejectedValue(new Error('rete'));
    expect(await registraTelefono(client)).toBe('senza_token');
    expect(chiamate).toEqual([]);
  });

  it('col permesso spento toglie dal server il token di prima', async () => {
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(permesso('denied') as never);
    salvato.token = TOKEN;
    const { client, chiamate } = clientFinto({
      dispositivi_notifiche: { data: null, error: null },
    });
    expect(await registraTelefono(client)).toBe('tolto');
    expect(chiamate.map((c) => [c.metodo, c.argomenti])).toEqual([
      ['delete', []],
      ['eq', ['token', TOKEN]],
    ]);
    expect(salvato.token).toBeNull();
  });

  it('col permesso spento e la rete assente il token resta da togliere al prossimo avvio', async () => {
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(permesso('denied') as never);
    salvato.token = TOKEN;
    const { client } = clientFinto({
      dispositivi_notifiche: { data: null, error: new Error('rete') },
    });
    await registraTelefono(client);
    expect(salvato.token).toBe(TOKEN);
  });
});

describe('uscita', () => {
  it('toglie il token prima di chiudere la sessione', async () => {
    salvato.token = TOKEN;
    const { client, chiamate } = clientFinto({
      dispositivi_notifiche: { data: null, error: null },
    });
    await togliTelefono(client);
    expect(chiamate.find((c) => c.metodo === 'eq')?.argomenti).toEqual(['token', TOKEN]);
    expect(salvato.token).toBeNull();
    expect(salvato.sospeso).toBeNull();
  });

  it('senza rete lo mette in sospeso; senza token non chiede nulla', async () => {
    salvato.token = TOKEN;
    const { client } = clientFinto({
      dispositivi_notifiche: { data: null, error: new Error('rete') },
    });
    await togliTelefono(client);
    expect(salvato.token).toBeNull();
    expect(salvato.sospeso).toBe(TOKEN);

    const vuoto = clientFinto({});
    salvato.sospeso = null;
    await togliTelefono(vuoto.client);
    expect(vuoto.chiamate).toEqual([]);
  });

  it('un server che non risponde non blocca l’uscita oltre tre secondi', async () => {
    jest.useFakeTimers();
    salvato.token = VECCHIO;
    const client = {
      from: () => ({ delete: () => ({ eq: () => new Promise(() => undefined) }) }),
    } as never;
    const fatto = togliTelefono(client);
    await jest.advanceTimersByTimeAsync(3000);
    await fatto;
    expect(salvato.sospeso).toBe(VECCHIO);
    jest.useRealTimers();
  });
});
