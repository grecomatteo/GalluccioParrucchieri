// Deviazioni per ruolo, nei layout dei gruppi: lo staff non vede le schermate del cliente, chi
// non è staff non vede il gestionale. Valgono per chi ci arriva dal menu, da un indirizzo, da un
// collegamento o con "indietro". Decidono solo cosa mostrare: i dati del gestionale li dà il
// database solo allo staff, qualunque schermata si apra.
import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';

import { useRuolo, type Ruolo } from './index';

/** Dove arriva lo staff che apre una schermata del cliente (la Home, un appuntamento). */
export const inizioGestionale = '/agenda';

/**
 * Schermate del cliente: lo staff va all'agenda. Mentre il ruolo si legge, e se non si legge,
 * la schermata del cliente si mostra subito: un cliente non aspetta il ruolo per vedere la Home.
 */
export function SoloCliente({ children }: { children: ReactNode }) {
  const ruolo = useRuolo();
  if (ruolo.stato === 'staff') return <Redirect href={inizioGestionale} />;
  return children;
}

type PropsSoloStaff = {
  /** Lo skeleton, mentre si legge il ruolo. */
  attesa: ReactNode;
  /** La schermata con "Riprova", se il ruolo non si legge. */
  errore: (riprova: () => void) => ReactNode;
  children: (ruolo: Ruolo) => ReactNode;
};

/**
 * Il gestionale: chi non ha un ruolo (cliente, visitatore, account uscito o eliminato, barbiere
 * disattivato, ruolo tolto mentre l'app era aperta) va alla Home.
 */
export function SoloStaff({ attesa, errore, children }: PropsSoloStaff) {
  const ruolo = useRuolo();
  switch (ruolo.stato) {
    case 'attesa':
      return attesa;
    case 'errore':
      return errore(ruolo.riprova);
    case 'staff':
      return children(ruolo.ruolo);
    default:
      return <Redirect href="/" />;
  }
}

/** Dove torna un barbiere che apre una schermata di Salone del solo proprietario. */
export const inizioSalone = '/salone';

/**
 * Schermate di Salone del solo proprietario (servizi, barbieri, contatti, regole, accessi): il
 * barbiere che ci arriva da un indirizzo torna all'elenco di Salone. Sta dentro il gestionale,
 * quindi il ruolo dello staff c'è già; mentre si rilegge si mostra la schermata, che legge dati
 * che il database dà comunque solo al proprietario.
 */
export function SoloProprietario({ children }: { children: ReactNode }) {
  const ruolo = useRuolo();
  if (ruolo.stato === 'staff' && !ruolo.ruolo.proprietario) {
    return <Redirect href={inizioSalone} />;
  }
  return children;
}
