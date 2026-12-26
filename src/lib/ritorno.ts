// Ritorno dopo l'accesso: chi tocca Prenota, Carta o Profilo (o apre gli appuntamenti) senza essere entrato passa dal
// benvenuto e, dopo l'accesso o la registrazione, torna alla scheda toccata.
// Si ricorda solo una chiave da un elenco chiuso (con Prenota anche l'id del barbiere toccato in
// "Prenota con Andrea", solo se è un uuid), mai un percorso: un indirizzo salvato e poi
// riusato potrebbe diventare un reindirizzamento verso un altro sito.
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
/** Una chiave, o Prenota con un barbiere già scelto. */
export type Ritorno = ChiaveRitorno | `prenota:${string}`;

const nomeNelSalvataggio = 'galluccio.ritorno';
let inMemoria: Ritorno | null = null;

/** La chiave se è una di quelle ammesse, altrimenti `null`. */
export function chiaveRitorno(valore: unknown): Ritorno | null {
  if (typeof valore !== 'string') return null;
  if (Object.hasOwn(percorsi, valore)) return valore as ChiaveRitorno;
  const barbiere = valore.startsWith('prenota:') ? parametroUuid(valore.slice(8)) : null;
  return barbiere ? `prenota:${barbiere}` : null;
}

/** Prenota, con il barbiere già scelto se c'è. */
export function ritornoPrenota(barbiere: string | null): Ritorno {
  return barbiere ? `prenota:${barbiere}` : 'prenota';
}

/** Dove andare dopo l'accesso: la scheda della chiave, oppure la Home. */
export function percorsoDopoAccesso(ritorno: Ritorno | null): Href {
  const chiave = chiaveRitorno(ritorno);
  if (chiave === null) return '/';
  if (Object.hasOwn(percorsi, chiave)) return percorsi[chiave as ChiaveRitorno];
  return { pathname: '/prenota', params: { barbiere: chiave.slice(8) } };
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
