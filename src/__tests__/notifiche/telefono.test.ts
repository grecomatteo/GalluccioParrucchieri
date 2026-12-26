import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import {
  chiediPermesso,
  dimenticaTelefono,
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
  dismissAllNotificationsAsync: jest.fn(() => Promise.resolve()),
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

/** Il client finto con una sessione aperta (o senza), per l'uscita. */
function conSessione(client: ReturnType<typeof clientFinto>['client'], utente: string | null) {
  return Object.assign(client, {
    auth: {
      getSession: () =>
        Promise.resolve({ data: { session: utente ? { user: { id: utente } } : null } }),
    },
  });
}

beforeEach(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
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
    jest
      .mocked(Notifications.getPermissionsAsync)
      .mockResolvedValue(permesso('denied', false) as never);
    expect(await statoPermesso()).toBe('negato');
    jest.mocked(Notifications.getPermissionsAsync).mockRejectedValue(new Error('modulo'));
    expect(await statoPermesso()).toBe('negato');
  });

  it('Android 13 e oltre prima della richiesta: "denied" ma si può chiedere, quindi da chiedere', async () => {
    // NotificationPermissionsModule.kt (API 33): POST_NOTIFICATIONS mai chiesto risponde DENIED
    // con canAskAgain true. Leggerlo come "negato" salterebbe la spiegazione e la richiesta.
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(permesso('denied') as never);
    expect(await statoPermesso()).toBe('da_chiedere');
  });

  it('su Android crea i tre canali prima della richiesta del sistema', async () => {
    Platform.OS = 'android';
    jest
      .mocked(Notifications.requestPermissionsAsync)
      .mockResolvedValue(permesso('granted') as never);
    expect(await chiediPermesso()).toBe('concesso');
    const canali = jest
      .mocked(Notifications.setNotificationChannelAsync)
      .mock.calls.map((c) => c[0]);
    expect(canali).toEqual(['appuntamenti', 'promemoria', 'novita']);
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

  it('col permesso spento il sospeso di un altro account si riprende e poi si toglie', async () => {
    // La RLS nasconde il token dell'account uscito: cancellarlo e basta non toccherebbe nulla.
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(permesso('denied') as never);
    salvato.sospeso = VECCHIO;
    const { client, chiamate } = clientFinto({
      'rpc:registra_dispositivo': { data: null, error: null },
      dispositivi_notifiche: { data: null, error: null },
    });
    expect(await registraTelefono(client)).toBe('tolto');
    expect(chiamate.map((c) => [c.tabella, c.metodo, c.argomenti])).toEqual([
      ['rpc:registra_dispositivo', 'rpc', [{ token: VECCHIO, piattaforma: 'ios' }]],
      ['dispositivi_notifiche', 'delete', []],
      ['dispositivi_notifiche', 'eq', ['token', VECCHIO]],
    ]);
    expect(salvato.sospeso).toBeNull();
  });

  it('col permesso spento, se il sospeso non si riprende, resta in sospeso', async () => {
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(permesso('denied') as never);
    salvato.sospeso = VECCHIO;
    const { client, chiamate } = clientFinto({
      'rpc:registra_dispositivo': { data: null, error: new Error('rete') },
    });
    await registraTelefono(client);
    expect(chiamate.some((c) => c.metodo === 'delete')).toBe(false);
    expect(salvato.sospeso).toBe(VECCHIO);
  });

  it('con il permesso, un sospeso diverso da questo token si toglie dopo la registrazione', async () => {
    salvato.sospeso = VECCHIO;
    const { client, chiamate } = clientFinto({
      'rpc:registra_dispositivo': { data: null, error: null },
      dispositivi_notifiche: { data: null, error: null },
    });
    expect(await registraTelefono(client)).toBe('registrato');
    expect(chiamate.find((c) => c.metodo === 'eq')?.argomenti).toEqual(['token', VECCHIO]);
    expect(salvato.token).toBe(TOKEN);
    expect(salvato.sospeso).toBeNull();
  });

  it('un’uscita durante la registrazione: il token non resta sull’account chiuso', async () => {
    let rispondi: (v: unknown) => void = () => undefined;
    const base = clientFinto({ dispositivi_notifiche: { data: null, error: null } });
    const client = conSessione(base.client, 'anna');
    const rpcOriginale = client.rpc.bind(client);
    Object.assign(client, {
      rpc: (nome: string, argomenti?: Record<string, unknown>) => {
        if (nome !== 'registra_dispositivo') return rpcOriginale(nome as never, argomenti as never);
        base.chiamate.push({ tabella: `rpc:${nome}`, metodo: 'rpc', argomenti: [argomenti] });
        return new Promise((r) => {
          rispondi = r;
        });
      },
    });
    const registrazione = registraTelefono(client);
    await new Promise((r) => setTimeout(r, 0));
    await togliTelefono(client);
    rispondi({ data: null, error: null });
    expect(await registrazione).toBe('superato');
    expect(salvato.token).toBeNull();
    const eq = base.chiamate.filter((c) => c.metodo === 'eq').map((c) => c.argomenti);
    expect(eq).toEqual([
      ['utente_id', 'anna'],
      ['token', TOKEN],
    ]);
  });

  it('una registrazione in coda prima dell’uscita non parte dopo: niente token sull’account chiuso', async () => {
    // Il primo token è lento (rete lenta): la seconda registrazione aspetta in coda.
    let daiToken: (v: unknown) => void = () => undefined;
    jest
      .mocked(Notifications.getExpoPushTokenAsync)
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            daiToken = r;
          }) as never,
      )
      .mockResolvedValue({ type: 'expo', data: TOKEN });
    const finto = clientFinto({
      'rpc:registra_dispositivo': { data: null, error: null },
      dispositivi_notifiche: { data: null, error: null },
    });
    const client = conSessione(finto.client, 'anna');
    const token = jest.mocked(Notifications.getExpoPushTokenAsync);
    const giaChiesti = token.mock.calls.length;
    const prima = registraTelefono(client); // avvio
    await new Promise((r) => setTimeout(r, 10));
    expect(token.mock.calls.length - giaChiesti).toBe(1);
    // Ritorno in primo piano con il permesso cambiato: in coda dietro la prima.
    const seconda = registraTelefono(client);
    // Il cliente tocca "Esci": si tolgono i telefoni dell'account.
    await togliTelefono(client);
    daiToken({ type: 'expo', data: TOKEN });
    expect(await prima).toBe('superato');
    expect(await seconda).toBe('superato');
    // La seconda non ha chiesto nulla; l'ultima operazione sul server toglie il token.
    expect(token.mock.calls.length - giaChiesti).toBe(1);
    const ordine = finto.chiamate
      .filter((c) => c.metodo === 'rpc' || c.metodo === 'delete')
      .map((c) => c.tabella);
    expect(ordine).toEqual([
      'dispositivi_notifiche',
      'rpc:registra_dispositivo',
      'dispositivi_notifiche',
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
  it('toglie tutti i telefoni dell’account prima di chiudere la sessione (si esce da tutti)', async () => {
    salvato.token = TOKEN;
    const { client, chiamate } = clientFinto({
      dispositivi_notifiche: { data: null, error: null },
    });
    await togliTelefono(conSessione(client, 'anna'));
    expect(chiamate.map((c) => [c.metodo, c.argomenti])).toEqual([
      ['delete', []],
      ['eq', ['utente_id', 'anna']],
    ]);
    expect(salvato.token).toBeNull();
    expect(salvato.sospeso).toBeNull();
  });

  it('anche senza un token su questo telefono toglie quelli degli altri telefoni', async () => {
    const { client, chiamate } = clientFinto({
      dispositivi_notifiche: { data: null, error: null },
    });
    await togliTelefono(conSessione(client, 'anna'));
    expect(chiamate.find((c) => c.metodo === 'eq')?.argomenti).toEqual(['utente_id', 'anna']);
  });

  it('senza rete mette in sospeso il token di questo telefono', async () => {
    salvato.token = TOKEN;
    const { client } = clientFinto({
      dispositivi_notifiche: { data: null, error: new Error('rete') },
    });
    await togliTelefono(conSessione(client, 'anna'));
    expect(salvato.token).toBeNull();
    expect(salvato.sospeso).toBe(TOKEN);
  });

  it('con la sessione già chiusa non chiede nulla e tiene il token in sospeso', async () => {
    salvato.token = TOKEN;
    const { client, chiamate } = clientFinto({});
    await togliTelefono(conSessione(client, null));
    expect(chiamate).toEqual([]);
    expect(salvato.sospeso).toBe(TOKEN);
  });

  it('un server che non risponde non blocca l’uscita oltre tre secondi', async () => {
    jest.useFakeTimers();
    salvato.token = VECCHIO;
    const client = {
      auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: 'anna' } } } }) },
      from: () => ({ delete: () => ({ eq: () => new Promise(() => undefined) }) }),
    } as never;
    const fatto = togliTelefono(client);
    await jest.advanceTimersByTimeAsync(3000);
    await fatto;
    expect(salvato.sospeso).toBe(VECCHIO);
    jest.useRealTimers();
  });
});

describe('schermo e account eliminato', () => {
  it('all’uscita le notifiche già arrivate spariscono dallo schermo', async () => {
    jest.mocked(Notifications.dismissAllNotificationsAsync).mockClear();
    const { client } = clientFinto({ dispositivi_notifiche: { data: null, error: null } });
    await togliTelefono(conSessione(client, 'anna'));
    expect(Notifications.dismissAllNotificationsAsync).toHaveBeenCalledTimes(1);
  });

  it('account eliminato: token dimenticato, schermo pulito, registrazione in corso fermata', async () => {
    let rispondi: (v: unknown) => void = () => undefined;
    const base = clientFinto({ dispositivi_notifiche: { data: null, error: null } });
    Object.assign(base.client, {
      rpc: () =>
        new Promise((r) => {
          rispondi = r;
        }),
    });
    salvato.token = VECCHIO;
    const registrazione = registraTelefono(base.client);
    await new Promise((r) => setTimeout(r, 0));
    await dimenticaTelefono();
    expect(salvato.token).toBeNull();
    expect(Notifications.dismissAllNotificationsAsync).toHaveBeenCalled();
    rispondi({ data: null, error: null });
    expect(await registrazione).toBe('superato');
    expect(salvato.token).toBeNull();
  });

  it('due registrazioni insieme vanno una dopo l’altra', async () => {
    const ordine: string[] = [];
    let n = 0;
    const base = clientFinto({});
    Object.assign(base.client, {
      rpc: async () => {
        const mio = ++n;
        ordine.push(`inizio ${mio}`);
        await new Promise((r) => setTimeout(r, 5));
        ordine.push(`fine ${mio}`);
        return { data: null, error: null };
      },
    });
    await Promise.all([registraTelefono(base.client), registraTelefono(base.client)]);
    expect(ordine).toEqual(['inizio 1', 'fine 1', 'inizio 2', 'fine 2']);
  });
});
