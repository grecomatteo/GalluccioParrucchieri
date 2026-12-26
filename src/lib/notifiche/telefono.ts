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
    descrizione: 'Conferme, spostamenti e annullamenti dei tuoi appuntamenti',
  },
  // Le ore dei promemoria si cambiano dal gestionale (T2-07): qui nessun orario.
  {
    id: 'promemoria',
    nome: 'Promemoria',
    descrizione: 'Prima dei tuoi appuntamenti e quando la carta è piena',
  },
  // A parte, così chi non le vuole più le spegne dal sistema senza perdere i promemoria.
  {
    id: 'novita',
    nome: 'Offerte e novità',
    descrizione: 'Solo se le hai chieste: offerte, auguri e sorprese dal salone',
  },
] as const;

/** Il canale degli avvisi ai barbieri: solo sui telefoni dove c'è qualcuno dello staff. */
export const canaleSalone = {
  id: 'salone',
  nome: 'Salone',
  descrizione: 'Prenotazioni, spostamenti e disdette dei clienti, giornata da confermare',
} as const;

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

/**
 * Il canale "Salone" c'è solo se chi usa il telefono è dello staff: un cliente non lo vede nelle
 * impostazioni del sistema, e se lo staff esce o perde il ruolo il canale si toglie. Non ferma mai
 * l'app: un errore resta un avviso in sviluppo.
 */
export async function preparaCanaleSalone(staff: boolean): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    if (staff) {
      await Notifications.setNotificationChannelAsync(canaleSalone.id, {
        name: canaleSalone.nome,
        description: canaleSalone.descrizione,
        importance: AndroidImportance.DEFAULT,
      });
    } else {
      await Notifications.deleteNotificationChannelAsync(canaleSalone.id);
    }
  } catch (errore) {
    avvisa('canale del salone non aggiornato', errore);
  }
}

/**
 * Su Android 13 e oltre, prima di qualsiasi richiesta, il modulo risponde `denied` con
 * `canAskAgain: true` (NotificationPermissionsModule.kt): conta solo `canAskAgain`, non lo stato.
 */
function daStato(s: Notifications.NotificationPermissionsStatus): StatoPermesso {
  if (s.granted) return 'concesso';
  return s.canAskAgain ? 'da_chiedere' : 'negato';
}

/** Solo in sviluppo: in produzione le notifiche non fermano mai l'app e non scrivono nulla. */
function avvisa(cosa: string, errore?: unknown): void {
  if (__DEV__) console.warn(`Notifiche: ${cosa}`, errore ?? '');
}

export async function statoPermesso(): Promise<StatoPermesso> {
  try {
    return daStato(await Notifications.getPermissionsAsync());
  } catch (errore) {
    avvisa('stato del permesso illeggibile', errore);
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
  } catch (errore) {
    avvisa('richiesta del permesso fallita', errore);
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
  if (!Device.isDevice) return null;
  if (progetto === null) {
    avvisa('manca EAS_PROJECT_ID: il telefono non si registra');
    return null;
  }
  try {
    const token = await entro(
      Notifications.getExpoPushTokenAsync({ projectId: progetto }),
      attesaTokenMs,
    );
    if (token === null) avvisa('Expo non ha dato il token entro 10 secondi');
    return token?.data ?? null;
  } catch (errore) {
    // Su Android senza google-services.json (GOOGLE_SERVICES_JSON) il token non arriva.
    avvisa('token non disponibile', errore);
    return null;
  }
}

/** `true` se il server ha risposto senza errori (anche se la riga non c'era già più). */
async function togliDalServer(
  client: ClientSupabase,
  filtro: { token: string } | { utente: string },
): Promise<boolean> {
  try {
    const tabella = client.from('dispositivi_notifiche').delete();
    const esito = await entro(
      Promise.resolve(
        'token' in filtro
          ? tabella.eq('token', filtro.token)
          : tabella.eq('utente_id', filtro.utente),
      ),
      attesaUscitaMs,
    );
    if (esito === null || esito.error) avvisa('il server non ha tolto il telefono', esito?.error);
    return esito !== null && !esito.error;
  } catch (errore) {
    avvisa('il server non ha tolto il telefono', errore);
    return false;
  }
}

/**
 * Un token rimasto in sospeso da un'uscita senza rete appartiene all'account di prima: la RLS lo
 * nasconde e una cancellazione semplice non toccherebbe nulla (rispondendo "riuscito"). Lo si prende
 * prima per l'account aperto (`registra_dispositivo` sposta il token) e poi lo si toglie.
 */
async function togliSospeso(client: ClientSupabase, token: string): Promise<boolean> {
  try {
    const presa = await entro(
      Promise.resolve(
        client.rpc('registra_dispositivo', {
          token,
          piattaforma: Platform.OS === 'ios' ? 'ios' : 'android',
        }),
      ),
      attesaUscitaMs,
    );
    if (presa === null || presa.error) {
      avvisa('token in sospeso non ripreso', presa?.error);
      return false;
    }
  } catch (errore) {
    avvisa('token in sospeso non ripreso', errore);
    return false;
  }
  return togliDalServer(client, { token });
}

/**
 * Cresce a ogni uscita: una registrazione partita prima (token lento, rete lenta) che finisce dopo
 * l'uscita non deve rimettere il telefono sull'account appena chiuso.
 */
let giro = 0;

export type EsitoRegistrazione = 'registrato' | 'tolto' | 'senza_token' | 'errore' | 'superato';

const piattaforma = (): 'ios' | 'android' => (Platform.OS === 'ios' ? 'ios' : 'android');

/**
 * All'avvio con la sessione aperta (e dopo ogni accesso). Con il permesso: registra il token. Senza:
 * toglie quello registrato prima, se c'è. Non lancia mai: le notifiche non fermano l'app.
 * `superato`: nel frattempo il cliente è uscito: la registrazione non è partita o il token
 * registrato è stato tolto di nuovo.
 */
export function registraTelefono(client: ClientSupabase): Promise<EsitoRegistrazione> {
  // Una registrazione alla volta (avvio, ritorno in primo piano, schermata del profilo): due giri
  // in parallelo potrebbero togliere e rimettere lo stesso token in ordine sbagliato. Il giro si
  // legge adesso, quando entra in coda: se il cliente esce mentre aspetta il suo turno, quando
  // tocca a lei non parte nemmeno (altrimenti rimetterebbe il token sull'account appena chiuso).
  const mio = giro;
  const questa = coda.then(() => registra(client, mio));
  coda = questa.catch(() => undefined);
  return questa;
}

let coda: Promise<unknown> = Promise.resolve();

async function registra(client: ClientSupabase, mio: number): Promise<EsitoRegistrazione> {
  if (mio !== giro) return 'superato';
  const sospeso = memoria.tokenDaTogliere();
  if ((await statoPermesso()) !== 'concesso') {
    const registrato = memoria.token();
    if (
      registrato &&
      registrato !== sospeso &&
      (await togliDalServer(client, { token: registrato }))
    ) {
      memoria.ricordaToken(null);
    }
    if (sospeso && (await togliSospeso(client, sospeso))) {
      memoria.ricordaTokenDaTogliere(null);
      if (memoria.token() === sospeso) memoria.ricordaToken(null);
    }
    return 'tolto';
  }
  try {
    await preparaCanali();
  } catch (errore) {
    // Senza canali le notifiche arrivano sul canale predefinito: si registra lo stesso.
    avvisa('canali Android non creati', errore);
  }
  const token = await tokenDelTelefono();
  if (token === null) return 'senza_token';
  try {
    const { error } = await client.rpc('registra_dispositivo', {
      token,
      piattaforma: piattaforma(),
    });
    if (error) {
      avvisa('registrazione rifiutata dal server', error);
      return 'errore';
    }
  } catch (errore) {
    avvisa('registrazione non riuscita', errore);
    return 'errore';
  }
  if (mio !== giro) {
    // Uscita arrivata mentre si registrava: il token non resta sull'account chiuso.
    if (!(await togliDalServer(client, { token }))) memoria.ricordaTokenDaTogliere(token);
    return 'superato';
  }
  memoria.ricordaToken(token);
  if (sospeso === token) {
    // Di solito il sospeso è questo stesso telefono: ora è dell'account aperto.
    memoria.ricordaTokenDaTogliere(null);
  } else if (sospeso && (await togliSospeso(client, sospeso))) {
    memoria.ricordaTokenDaTogliere(null);
  }
  return 'registrato';
}

/**
 * Prima di chiudere la sessione (l'uscita chiude le sessioni su tutti i telefoni): nessun telefono
 * deve più ricevere i messaggi di questo account. Si tolgono tutti i telefoni dell'account; se
 * l'uscita da tutti poi non riesce, gli altri si registrano di nuovo al loro prossimo avvio o
 * ritorno in primo piano. Al massimo 3 secondi; se non riesce, il token di questo telefono resta in
 * sospeso e si ritenta al prossimo accesso (rischio residuo R-17, docs/guida/notifiche.md).
 */
export async function togliTelefono(client: ClientSupabase): Promise<void> {
  giro += 1;
  void togliDalloSchermo();
  const token = memoria.token();
  memoria.ricordaToken(null);
  let utente: string | null = null;
  try {
    utente = (await client.auth.getSession()).data.session?.user.id ?? null;
  } catch (errore) {
    avvisa('sessione illeggibile all’uscita', errore);
  }
  const tolto = utente !== null && (await togliDalServer(client, { utente }));
  if (!tolto && token) memoria.ricordaTokenDaTogliere(token);
}

/** Le notifiche già arrivate (barbiere, ora) non restano sullo schermo dopo l'uscita. */
async function togliDalloSchermo(): Promise<void> {
  try {
    await Notifications.dismissAllNotificationsAsync();
  } catch (errore) {
    avvisa('notifiche arrivate non tolte', errore);
  }
}

/**
 * Account eliminato: il server ha già cancellato i telefoni in cascata. Qui si dimentica il token,
 * si ferma una registrazione in corso e si tolgono le notifiche arrivate.
 */
export async function dimenticaTelefono(): Promise<void> {
  giro += 1;
  memoria.ricordaToken(null);
  await togliDalloSchermo();
}
