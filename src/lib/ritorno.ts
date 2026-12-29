// Ritorno dopo l'accesso: chi tocca Prenota, Carta o Profilo (o apre gli appuntamenti) senza essere entrato passa dal
// benvenuto e, dopo l'accesso o la registrazione, torna alla scheda toccata.
// Si ricorda solo una chiave da un elenco chiuso, mai un percorso: un indirizzo salvato e poi
// riusato potrebbe diventare un reindirizzamento verso un altro sito. Tre chiavi portano anche un id,
// accettato solo se è un uuid: il barbiere di "Prenota con Andrea", l'appuntamento aperto dal
// pulsante di un'email e l'avviso del salone.
// Sul telefono la chiave sta in memoria; sul sito in sessionStorage, perché Google e Apple
// ricaricano la pagina (e sessionStorage resta della sola scheda del browser).
import { router, type Href } from 'expo-router';
import { Platform } from 'react-native';

import { memoriaNotifiche } from '@/lib/notifiche/memoria';
import { parametroUuid } from '@/lib/prenotazione/parametri';

const percorsi = {
  prenota: '/prenota',
  carta: '/carta',
  profilo: '/profilo',
  appuntamenti: '/appuntamenti',
  avvisi: '/i-tuoi-avvisi',
} as const satisfies Record<string, Href>;

export type ChiaveRitorno = keyof typeof percorsi;

/** Le chiavi che portano un id, con la pagina che lo riceve. */
const conId = {
  prenota: (id: string): Href => ({ pathname: '/prenota', params: { barbiere: id } }),
  appuntamento: (id: string): Href => ({ pathname: '/appuntamenti/[id]', params: { id } }),
  avviso: (id: string): Href => ({ pathname: '/i-tuoi-avvisi/[id]', params: { id } }),
} as const;
type ChiaveConId = keyof typeof conId;

/** Una scheda, oppure una pagina con il suo id: il barbiere già scelto, l'appuntamento, l'avviso. */
export type Ritorno = ChiaveRitorno | `${ChiaveConId}:${string}`;

const nomeNelSalvataggio = 'galluccio.ritorno';
let inMemoria: Ritorno | null = null;

/** La chiave se è una di quelle ammesse, altrimenti `null`. */
export function chiaveRitorno(valore: unknown): Ritorno | null {
  if (typeof valore !== 'string') return null;
  if (Object.hasOwn(percorsi, valore)) return valore as ChiaveRitorno;
  const due = valore.indexOf(':');
  const chiave = valore.slice(0, Math.max(due, 0));
  const id = Object.hasOwn(conId, chiave) ? parametroUuid(valore.slice(due + 1)) : null;
  return id ? `${chiave as ChiaveConId}:${id}` : null;
}

/** Prenota, con il barbiere già scelto se c'è. */
export function ritornoPrenota(barbiere: string | null): Ritorno {
  return barbiere ? `prenota:${barbiere}` : 'prenota';
}

/** Quell'appuntamento; senza un id valido l'elenco. */
export function ritornoAppuntamento(id: string | null): Ritorno {
  return id ? `appuntamento:${id}` : 'appuntamenti';
}

/** Quell'avviso del salone; senza un id valido l'elenco. */
export function ritornoAvviso(id: string | null): Ritorno {
  return id ? `avviso:${id}` : 'avvisi';
}

/** Dove andare dopo l'accesso: la pagina della chiave, oppure la Home. */
export function percorsoDopoAccesso(ritorno: Ritorno | null): Href {
  const chiave = chiaveRitorno(ritorno);
  if (chiave === null) return '/';
  if (Object.hasOwn(percorsi, chiave)) return percorsi[chiave as ChiaveRitorno];
  const due = chiave.indexOf(':');
  return conId[chiave.slice(0, due) as ChiaveConId](chiave.slice(due + 1));
}

function salvataggioDelSito(): Storage | null {
  if (Platform.OS !== 'web') return null;
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    // Alcuni browser con i cookie bloccati negano l'accesso a sessionStorage.
    return null;
  }
}

export function ricordaRitorno(chiave: Ritorno): void {
  inMemoria = chiave;
  try {
    salvataggioDelSito()?.setItem(nomeNelSalvataggio, chiave);
  } catch {
    // Senza salvataggio sul sito, dopo un ritorno da Google o Apple si arriva alla Home.
  }
}

export function dimenticaRitorno(): void {
  inMemoria = null;
  try {
    salvataggioDelSito()?.removeItem(nomeNelSalvataggio);
  } catch {
    // Niente da togliere.
  }
}

/** Legge la chiave ricordata e la cancella: vale per un solo ritorno. */
export function consumaRitorno(): Ritorno | null {
  let salvata: unknown = inMemoria;
  try {
    const sito = salvataggioDelSito();
    if (sito) salvata = sito.getItem(nomeNelSalvataggio);
  } catch {
    salvata = null;
  }
  dimenticaRitorno();
  return chiaveRitorno(salvata);
}

/**
 * Dopo un accesso riuscito: torna alla scheda da cui si era partiti, o alla Home. Le schermate
 * dell'accesso si chiudono tutte, così "indietro" non riporta al modulo di accesso.
 *
 * `staff` è l'inizio del gestionale, per chi ci lavora: la scheda del cliente da ricordare non vale.
 */
export function vaiDopoAccesso(staff?: Href): void {
  const chiave = consumaRitorno();
  // Dopo il primo accesso su questo telefono, prima la schermata che spiega le notifiche (una volta
  // per installazione, mai sul sito): la chiave si rimette da parte e la usa lei, uscendo.
  if (!memoriaNotifiche.spiegazioneVista()) {
    if (chiave) ricordaRitorno(chiave);
    if (router.canDismiss()) router.dismissAll();
    router.replace('/notifiche');
    return;
  }
  const percorso = staff ?? percorsoDopoAccesso(chiave);
  // Si torna al primo elemento della pila, poi lo si sostituisce: se la pila partiva dal menu era
  // la scheda di prima, se partiva dall'accesso (indirizzo diretto, ritorno da Google o Apple sul
  // sito) era il benvenuto. In tutti e due i casi non resta nessuna schermata dell'accesso.
  if (router.canDismiss()) router.dismissAll();
  router.replace(percorso);
}
