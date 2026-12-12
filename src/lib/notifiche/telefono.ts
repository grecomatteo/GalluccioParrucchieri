// Il telefono e le notifiche push: permesso, canali Android, token di Expo Push Service (T2-01) e
// registrazione sul server con `registra_dispositivo` (migrazione 0022). Il sito usa telefono.web.ts.
// Regole (specifica, "Dispositivi"): a ogni avvio con permesso e sessione il token si registra
// (aggiorna "ultimo uso"); col permesso spento si toglie, così il server scrive per email (T2-11);
// all'uscita si toglie prima di chiudere la sessione, e senza rete resta in sospeso.
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import type { ClientSupabase } from '@/lib/supabase';

import { memoriaNotifiche as memoria } from './memoria';

/** Gli stessi canali del postino (servizi/postino/src/esiti.ts): il cliente li regola dal sistema. */
export const canaliAndroid = [
  {
    id: 'appuntamenti',
    nome: 'Appuntamenti',
    descrizione: 'Conferme, spostamenti e disdette dei tuoi appuntamenti',
  },
  { id: 'promemoria', nome: 'Promemoria', descrizione: 'Il giorno prima e un’ora prima' },
] as const;

export type StatoPermesso = 'concesso' | 'da_chiedere' | 'negato';

/** Tempo massimo per togliere il token all'uscita: uscire non deve mai restare appeso. */
const attesaUscitaMs = 3000;
/** Tempo massimo per avere il token da Expo: senza rete l'avvio non aspetta. */
const attesaTokenMs = 10_000;

function entro<T>(promessa: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<null>((risolvi) => {
    timer = setTimeout(() => risolvi(null), ms);
  });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(timer));
}

export async function preparaCanali(): Promise<void> {
  if (Platform.OS !== 'android') return;
  // Su Android 13 e oltre la richiesta del permesso compare solo dopo aver creato un canale.
  await Promise.all(
    canaliAndroid.map((c) =>
      Notifications.setNotificationChannelAsync(c.id, {
        name: c.nome,
        description: c.descrizione,
        importance: AndroidImportance.DEFAULT,
      }),
    ),
  );
}

function daStato(s: Notifications.NotificationPermissionsStatus): StatoPermesso {
  if (s.granted) return 'concesso';
  return s.status === Notifications.PermissionStatus.UNDETERMINED && s.canAskAgain
    ? 'da_chiedere'
    : 'negato';
}

export async function statoPermesso(): Promise<StatoPermesso> {
  try {
    return daStato(await Notifications.getPermissionsAsync());
  } catch {
    return 'negato';
  }
}

/** La richiesta del sistema: solo dal tocco su "Attiva le notifiche". */
export async function chiediPermesso(): Promise<StatoPermesso> {
  try {
    await preparaCanali();
    return daStato(
      await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowSound: true, allowBadge: false },
      }),
    );
  } catch {
    return 'negato';
  }
}

/** L'id del progetto EAS, dalla configurazione (`EAS_PROJECT_ID`, app.config.ts). */
function idProgetto(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined;
  const id = extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  return typeof id === 'string' && id.length > 0 ? id : null;
}

async function tokenDelTelefono(): Promise<string | null> {
  // Simulatori ed emulatori senza servizi di Google non hanno un token; senza progetto EAS
  // (sviluppo senza configurazione) nemmeno.
  const progetto = idProgetto();
  if (!Device.isDevice || progetto === null) return null;
  try {
    const token = await entro(
      Notifications.getExpoPushTokenAsync({ projectId: progetto }),
      attesaTokenMs,
    );
    return token?.data ?? null;
  } catch {
    return null;
  }
}

async function togliDalServer(client: ClientSupabase, token: string): Promise<boolean> {
  try {
    const esito = await entro(
      Promise.resolve(client.from('dispositivi_notifiche').delete().eq('token', token)),
      attesaUscitaMs,
    );
    return esito !== null && !esito.error;
  } catch {
    return false;
  }
}

export type EsitoRegistrazione = 'registrato' | 'tolto' | 'senza_token' | 'errore';

/**
 * All'avvio con la sessione aperta (e dopo ogni accesso). Con il permesso: registra il token. Senza:
 * toglie quello registrato prima, se c'è. Non lancia mai: le notifiche non fermano l'app.
 */
export async function registraTelefono(client: ClientSupabase): Promise<EsitoRegistrazione> {
  const sospeso = memoria.tokenDaTogliere();
  if ((await statoPermesso()) !== 'concesso') {
    // Si toglie quello di prima e l'eventuale sospeso (che sta su un altro account solo se l'uscita
    // era senza rete: la RLS lo nasconde e la cancellazione non tocca nulla).
    for (const token of new Set([memoria.token(), sospeso])) {
      if (token && (await togliDalServer(client, token))) {
        if (token === memoria.token()) memoria.ricordaToken(null);
        if (token === sospeso) memoria.ricordaTokenDaTogliere(null);
      }
    }
    return 'tolto';
  }
  try {
    await preparaCanali();
  } catch {
    // Senza canali le notifiche arrivano sul canale predefinito: si registra lo stesso.
  }
  const token = await tokenDelTelefono();
  if (token === null) return 'senza_token';
  try {
    const { error } = await client.rpc('registra_dispositivo', {
      token,
      piattaforma: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    if (error) return 'errore';
  } catch {
    return 'errore';
  }
  memoria.ricordaToken(token);
  // Il token in sospeso di solito è questo stesso: ora è dell'account aperto.
  if (sospeso === token) memoria.ricordaTokenDaTogliere(null);
  return 'registrato';
}

/**
 * Prima di chiudere la sessione: il telefono non deve più ricevere i messaggi di questo account.
 * Al massimo qualche secondo; se non riesce il token resta in sospeso e si ritenta al prossimo
 * avvio con una sessione (rischio residuo R-17, docs/guida/notifiche.md).
 */
export async function togliTelefono(client: ClientSupabase): Promise<void> {
  const token = memoria.token();
  if (!token) return;
  memoria.ricordaToken(null);
  if (!(await togliDalServer(client, token))) memoria.ricordaTokenDaTogliere(token);
}
