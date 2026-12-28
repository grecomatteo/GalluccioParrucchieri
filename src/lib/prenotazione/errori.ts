// Gli errori di prenotazione, spostamento e disdetta, tradotti una volta sola per tutte le
// schermate. Il server rifiuta con P0001 e un codice stabile nell'hint (docs/guida/backend.md),
// oppure con 23P01 e il nome del vincolo nel messaggio. Mai dettagli tecnici a schermo.
import { problemaDiRete } from '@/lib/accesso/errori';

/**
 * Cosa fa la schermata dopo l'errore:
 * - `orario_preso`: pannello "Questo orario è appena stato preso", orari ricaricati, si resta al
 *   passo 2 con lo stesso barbiere;
 * - `tuo_appuntamento`: il cliente ha già un appuntamento che lo impedisce ("Vedi l'appuntamento");
 * - `contatti`: dall'app non si può, si chiama o si scrive al salone;
 * - `ricarica`: i dati sullo schermo sono vecchi (appuntamento cambiato o sparito);
 * - `scegli_di_nuovo`: il servizio o il barbiere non c'è più, si torna a scegliere;
 * - `accesso`: la sessione non vale più, si torna all'accesso;
 * - `rete` e `generico`: messaggio con "Riprova".
 */
export type AzioneErrore =
  | 'orario_preso'
  | 'tuo_appuntamento'
  | 'contatti'
  | 'ricarica'
  | 'scegli_di_nuovo'
  | 'accesso'
  | 'rete'
  | 'generico';

export type ErrorePrenotazione = {
  azione: AzioneErrore;
  titolo: string;
  testo: string;
  /** Il codice del server (hint o vincolo), per i test e i log; mai a schermo. */
  codice: string;
};

const ORARIO_PRESO = {
  azione: 'orario_preso',
  titolo: 'Questo orario è appena stato preso',
  testo: 'Ti mostriamo gli orari ancora liberi: scegline un altro.',
} as const;

const PER_HINT: Record<string, Omit<ErrorePrenotazione, 'codice'>> = {
  fuori_orario: ORARIO_PRESO,
  chiuso: ORARIO_PRESO,
  // 0040: un orario vicino appena preso fa sì che questo lascerebbe un buco inutilizzabile.
  lascia_buco: ORARIO_PRESO,
  troppo_presto: {
    azione: 'orario_preso',
    titolo: 'Questo orario non è più prenotabile',
    testo: 'Manca troppo poco. Ti mostriamo gli orari ancora liberi.',
  },
  nel_passato: {
    azione: 'orario_preso',
    titolo: 'Questo orario è già passato',
    testo: 'Ti mostriamo gli orari ancora liberi.',
  },
  orario_non_valido: {
    azione: 'orario_preso',
    titolo: 'Questo orario non è valido',
    testo: 'Ti mostriamo gli orari ancora liberi: scegline un altro.',
  },
  troppo_avanti: {
    azione: 'orario_preso',
    titolo: 'Non si può ancora prenotare così avanti',
    testo: 'Scegli un giorno più vicino.',
  },
  gia_prenotato: {
    azione: 'tuo_appuntamento',
    titolo: 'Hai già un appuntamento per questo servizio',
    testo: 'Lo trovi tra i tuoi appuntamenti: da lì lo sposti o lo disdici.',
  },
  servizio_non_disponibile: {
    azione: 'scegli_di_nuovo',
    titolo: 'Questo servizio non è più disponibile',
    testo: 'Il servizio o il barbiere è cambiato. Scegli di nuovo.',
  },
  oltre_limite: {
    azione: 'contatti',
    titolo: 'Manca troppo poco',
    testo: 'Da qui non si può più cambiare. Chiama o scrivi al salone.',
  },
  troppe_modifiche: {
    azione: 'contatti',
    titolo: 'Troppe modifiche oggi',
    testo: 'Per oggi hai fatto molte prenotazioni e modifiche. Chiama o scrivi al salone.',
  },
  non_trovato: {
    azione: 'ricarica',
    titolo: 'Questo appuntamento non c’è più',
    testo: 'Ricarichiamo i tuoi appuntamenti.',
  },
  non_annullabile: {
    azione: 'ricarica',
    titolo: 'Questo appuntamento non si può più cambiare',
    testo: 'Ricarichiamo i tuoi appuntamenti.',
  },
  appuntamento_cambiato: {
    azione: 'ricarica',
    titolo: 'Il salone ha appena cambiato questo appuntamento',
    testo: 'Ricarichiamo i dati: riprova tra un attimo.',
  },
  stesso_orario: {
    azione: 'orario_preso',
    titolo: 'È lo stesso orario di adesso',
    testo: 'Scegli un altro giorno, un’altra ora o un altro barbiere.',
  },
  parametri_non_validi: {
    azione: 'ricarica',
    titolo: 'Gli orari sono cambiati',
    testo: 'Ricarichiamo gli orari liberi.',
  },
};

export type ErroreLike = { code?: unknown; hint?: unknown; message?: unknown; details?: unknown };

/**
 * Il nome del vincolo di un 23P01, se c'è: `niente_sovrapposizioni` (il barbiere),
 * `..._cliente` (cliente dell'app) o `..._scheda` (cliente senza app, 0050).
 */
export function vincoloViolato(e: ErroreLike): string | undefined {
  const testo = [e.message, e.details].filter((t) => typeof t === 'string').join(' ');
  return /niente_sovrapposizioni(?:_cliente|_scheda)?\b/.exec(testo)?.[0];
}

/**
 * true se l'orario è stato preso da un altro con quel barbiere: con "Chiunque" si prova il barbiere
 * dopo. È il 23P01 del barbiere, o `lascia_buco` (0040): un orario vicino appena preso fa sì che
 * con questo barbiere resterebbe un buco, ma un altro barbiere libero a quell'ora può andare bene.
 */
export function orarioPresoDaAltri(errore: unknown): boolean {
  const e = (errore ?? {}) as ErroreLike;
  // Solo il vincolo del barbiere: un 23P01 senza nome o di un vincolo nuovo non si indovina.
  if (e.code === 'P0001') return e.hint === 'lascia_buco';
  return e.code === '23P01' && vincoloViolato(e) === 'niente_sovrapposizioni';
}

export function erroreDiPrenotazione(errore: unknown): ErrorePrenotazione {
  const e = (errore ?? {}) as ErroreLike;
  if (e.code === '23P01') {
    if (vincoloViolato(e) === 'niente_sovrapposizioni_cliente') {
      return {
        azione: 'tuo_appuntamento',
        titolo: 'Hai già un appuntamento a quell’ora',
        testo: 'È un altro tuo appuntamento: scegli un orario diverso o guardalo.',
        codice: 'niente_sovrapposizioni_cliente',
      };
    }
    if (vincoloViolato(e) === 'niente_sovrapposizioni') {
      return { ...ORARIO_PRESO, codice: 'niente_sovrapposizioni' };
    }
  }
  // 42501: permesso negato dalla RLS; PGRST301/PGRST303: token non valido o scaduto (PostgREST).
  if (e.code === '42501' || e.code === 'PGRST301' || e.code === 'PGRST303') {
    return {
      azione: 'accesso',
      titolo: 'Devi accedere di nuovo',
      testo: 'La sessione è scaduta. Accedi e riprova.',
      codice: String(e.code),
    };
  }
  if (e.code === 'P0001' && typeof e.hint === 'string') {
    const noto = PER_HINT[e.hint];
    if (noto) return { ...noto, codice: e.hint };
  }
  if (problemaDiRete(e)) {
    return {
      azione: 'rete',
      titolo: 'Connessione assente o lenta',
      testo: 'Controlla la rete e riprova.',
      codice: 'rete',
    };
  }
  return {
    azione: 'generico',
    titolo: 'Non è andata a buon fine',
    testo: 'Il problema è nostro. Riprova tra poco; se non va ancora, chiama il salone.',
    codice: typeof e.hint === 'string' && e.hint ? e.hint : 'sconosciuto',
  };
}
