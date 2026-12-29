// Deviazioni per ruolo, nei layout dei gruppi: lo staff non vede le schermate del cliente, chi
// non è staff non vede il gestionale. Valgono per chi ci arriva dal menu, da un indirizzo, da un
// collegamento o con "indietro". Decidono solo cosa mostrare: i dati del gestionale li dà il
// database solo allo staff, qualunque schermata si apra.
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';

import { accessoDopoLaFine, consumaUscitaVoluta } from '@/lib/accesso/uscita';

import { useRuolo, type Ruolo } from './index';

/** Dove arriva lo staff che apre una schermata del cliente (la Home, un appuntamento). */
export const inizioGestionale = '/agenda';
/** Dove lo staff scrive il codice, prima di tutto il resto. */
export const paginaDelCodice = '/accesso/verifica';

/**
 * Schermate del cliente: lo staff va all'agenda. Mentre il ruolo si legge, e se non si legge,
 * la schermata del cliente si mostra subito: un cliente non aspetta il ruolo per vedere la Home.
 */
export function SoloCliente({ children }: { children: ReactNode }) {
  const ruolo = useRuolo();
  if (ruolo.stato === 'staff') return <Redirect href={inizioGestionale} />;
  if (ruolo.stato === 'codice') return <Redirect href={paginaDelCodice} />;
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
 * disattivato, ruolo tolto mentre l'app era aperta) va alla Home. Se la sessione dello staff
 * finisce da sola mentre lavora, va all'accesso, che dice perché. Chi deve ancora scrivere il
 * codice va a scriverlo.
 */
export function SoloStaff({ attesa, errore, children }: PropsSoloStaff) {
  const ruolo = useRuolo();
  const [eraDentro, setEraDentro] = useState(false);
  if (ruolo.stato === 'staff' && !eraDentro) setEraDentro(true);
  switch (ruolo.stato) {
    case 'attesa':
      return attesa;
    case 'errore':
      return errore(ruolo.riprova);
    case 'staff':
      return children(ruolo.ruolo);
    case 'codice':
      return <Redirect href={paginaDelCodice} />;
    case 'visitatore':
      return eraDentro ? <SessioneFinita /> : <Redirect href="/" />;
    default:
      return <Redirect href="/" />;
  }
}

/** Lo staff era dentro e la sessione non c'è più: alla Home se è uscito, se no all'accesso. */
export function SessioneFinita() {
  const router = useRouter();
  // Come `Redirect`, solo quando il gestionale è in vista: chi sta leggendo una pagina pubblica
  // aperta sopra (l'informativa) ci resta, e trova l'accesso tornando indietro.
  useFocusEffect(
    useCallback(() => {
      router.replace(consumaUscitaVoluta() ? '/' : accessoDopoLaFine());
    }, [router]),
  );
  return null;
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
