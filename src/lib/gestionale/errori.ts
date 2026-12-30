// Gli errori delle operazioni del salone (migrazioni 0030–0033), tradotti una volta sola per
// tutte le schermate del gestionale. Il server rifiuta con P0001 e un codice stabile nell'hint
// (docs/guida/backend.md, "Operazioni del salone"), con 23P01 e il nome del vincolo, o con 42501
// "Solo il salone". A schermo mai il messaggio del server né dettagli tecnici: i testi sono qui.
// Gli altri thread del gestionale aggiungono le righe dei loro hint a `perHint`.
import { problemaDiRete } from '@/lib/accesso/errori';
import { vincoloViolato, type ErroreLike } from '@/lib/prenotazione/errori';

/**
 * Cosa fa la schermata dopo l'errore:
 * - `conferma_fuori_orario`: chiede "Lo segniamo lo stesso?" e riprova con `fuoriOrarioOk`;
 * - `scegli_orario`: l'orario non va (preso, chiuso, passato, non valido): orari riletti, si
 *   sceglie di nuovo;
 * - `cliente_occupato`: il cliente ha già un appuntamento a quell'ora ("Vedi");
 * - `telefono_esistente`: il telefono del nome nuovo è già di qualcuno ("È Franco P.?");
 * - `scegli_di_nuovo`: il servizio o il barbiere non c'è più o non si abbinano;
 * - `ricarica`: i dati sullo schermo sono vecchi (cambiato da un altro, sparito, non più da fare):
 *   l'app li ha già riletti, si mostra com'è adesso;
 * - `gia_iniziato`: non si annulla né si sposta più, si segna "non venuto";
 * - `non_ancora_iniziato`: "non venuto" si segna da un'ora prima dell'inizio;
 * - `ruolo`: il database non riconosce più lo staff (ruolo tolto, barbiere disattivato): l'app
 *   rilegge il ruolo e torna al menu del cliente;
 * - `accesso`: la sessione non vale più;
 * - `rete` e `generico`: messaggio con "Riprova".
 */
export type AzioneErroreSalone =
  | 'conferma_fuori_orario'
  | 'scegli_orario'
  | 'cliente_occupato'
  | 'telefono_esistente'
  | 'scegli_di_nuovo'
  | 'ricarica'
  | 'gia_iniziato'
  | 'non_ancora_iniziato'
  | 'ruolo'
  | 'accesso'
  | 'rete'
  | 'generico';

export type ErroreSalone = {
  azione: AzioneErroreSalone;
  titolo: string;
  testo: string;
  /** Il codice del server (hint, vincolo o codice SQL), per i test e i log; mai a schermo. */
  codice: string;
};

/** I nomi che rendono il testo più chiaro ("Marco è assente"); senza, un testo generico. */
export type ContestoErrore = { barbiere?: string | null; cliente?: string | null };

type Testo = Omit<ErroreSalone, 'codice'>;

const perHint: Record<string, (c: ContestoErrore) => Testo> = {
  fuori_orario: ({ barbiere }) => ({
    azione: 'conferma_fuori_orario',
    titolo: barbiere ? `È fuori dall’orario di ${barbiere}` : 'È fuori dall’orario del barbiere',
    testo: 'Lo segniamo lo stesso?',
  }),
  chiuso: ({ barbiere }) => ({
    azione: 'scegli_orario',
    titolo: barbiere
      ? `${barbiere} è assente in quell’orario`
      : 'Il salone è chiuso in quell’orario',
    testo: 'Scegli un altro orario. Per lavorare in un giorno chiuso, prima riapri la chiusura.',
  }),
  nel_passato: () => ({
    azione: 'scegli_orario',
    titolo: 'Questo orario è già passato',
    testo: 'Scegli un orario da adesso in poi.',
  }),
  orario_non_valido: () => ({
    azione: 'scegli_orario',
    titolo: 'Questo orario non è valido',
    testo: 'Gli appuntamenti cominciano ogni 5 minuti, in un’ora che esiste quel giorno.',
  }),
  servizio_non_disponibile: () => ({
    azione: 'scegli_di_nuovo',
    titolo: 'Questo servizio non è disponibile',
    testo:
      'Il servizio o il barbiere è stato disattivato, o il barbiere non lo fa. Scegli di nuovo.',
  }),
  telefono_esistente: () => ({
    azione: 'telefono_esistente',
    titolo: 'Questo telefono c’è già',
    testo: 'È di un cliente che il salone conosce: controlla se è la stessa persona.',
  }),
  appuntamento_cambiato: () => ({
    azione: 'ricarica',
    titolo: 'Qualcuno ha appena cambiato questo appuntamento',
    testo: 'Ti mostriamo com’è adesso: controlla e, se serve, riprova.',
  }),
  non_modificabile: () => ({
    azione: 'ricarica',
    titolo: 'Questo appuntamento non è più da fare',
    testo: 'Nel frattempo è stato annullato o segnato. Ti mostriamo com’è adesso.',
  }),
  non_trovato: () => ({
    azione: 'ricarica',
    titolo: 'Questo appuntamento non c’è più',
    testo: 'Ricarichiamo l’agenda.',
  }),
  gia_iniziato: () => ({
    azione: 'gia_iniziato',
    titolo: 'È già iniziato',
    testo: 'Non si sposta né si annulla più. Se non è venuto, segnalo come non venuto.',
  }),
  non_ancora_iniziato: () => ({
    azione: 'non_ancora_iniziato',
    titolo: 'Non è ancora l’ora',
    testo: 'Si segna come non venuto da un’ora prima dell’inizio.',
  }),
  impostazioni_cambiate: () => ({
    azione: 'ricarica',
    titolo: 'Qualcuno ha appena cambiato queste impostazioni',
    testo: 'Ti mostriamo i valori di adesso con le tue modifiche: controlla e salva di nuovo.',
  }),
  // Chiusure (0035): prenotazioni che arrivano proprio mentre si chiude, chiusura già finita.
  riprova: () => ({
    azione: 'generico',
    titolo: 'Stanno arrivando prenotazioni in quei giorni',
    testo: 'Niente è stato chiuso. Riprova tra qualche secondo.',
  }),
  // Rete caduta mentre si chiudeva, e nemmeno la verifica è riuscita (src/lib/gestionale/chiusure.ts).
  esito_incerto: () => ({
    azione: 'generico',
    titolo: 'Non sappiamo se la chiusura è stata fatta',
    testo:
      'La connessione si è interrotta durante l’invio. Prima di riprovare guarda l’elenco delle chiusure: se c’è già, non rifarla.',
  }),
  gia_finita: () => ({
    azione: 'ricarica',
    titolo: 'Questa chiusura è già finita',
    testo: 'Non c’è più niente da riaprire. Ti mostriamo com’è adesso.',
  }),
  // Conferma di fine giornata (0054).
  oltre_limite: () => ({
    azione: 'ricarica',
    titolo: 'È passato troppo tempo per confermare questo giorno',
    testo: 'Gli appuntamenti rimasti li sistema il proprietario, uno alla volta.',
  }),
  non_tuo: () => ({
    azione: 'ricarica',
    titolo: 'Puoi confermare solo i tuoi appuntamenti',
    testo: 'Uno è passato a un altro barbiere. Ti mostriamo com’è adesso.',
  }),
  gia_confermato: () => ({
    azione: 'ricarica',
    titolo: 'Questa giornata è già confermata',
    testo: 'Per cambiare idea su un appuntamento usa Correggi, in Fine giornata.',
  }),
  // Timbri e premi dalla scheda (0055).
  nessun_timbro: () => ({
    azione: 'ricarica',
    titolo: 'Su questa carta non ci sono abbastanza timbri',
    testo: 'Ti mostriamo com’è adesso.',
  }),
  carta_piena: () => ({
    azione: 'ricarica',
    titolo: 'La carta è già piena',
    testo: 'Prima va usato lo sconto.',
  }),
  senza_carta: () => ({
    azione: 'ricarica',
    titolo: 'Questo cliente non vuole la carta',
    testo: 'Ti mostriamo com’è adesso.',
  }),
  premio_gia_usato: () => ({
    azione: 'ricarica',
    titolo: 'Questo sconto è già stato usato',
    testo: 'Ti mostriamo com’è adesso.',
  }),
  premio_non_pronto: () => ({
    azione: 'ricarica',
    titolo: 'Questo sconto non c’è più',
    testo: 'Una correzione lo ha tolto dalla carta.',
  }),
  codice_scaduto: () => ({
    azione: 'ricarica',
    titolo: 'Il codice è scaduto',
    testo: 'Fai girare di nuovo la carta al cliente.',
  }),
  codice_non_valido: () => ({
    azione: 'ricarica',
    titolo: 'Questo codice non vale',
    testo: 'Fai girare di nuovo la carta al cliente.',
  }),
  // Collegare una scheda a un account (0057): lo decide il proprietario, spostandone uno.
  appuntamenti_sovrapposti: () => ({
    azione: 'ricarica',
    titolo: 'Ha due appuntamenti alla stessa ora',
    testo: 'Spostane uno e riprova. Non è cambiato niente.',
  }),
  // Uno è già iniziato e nessuno ha detto se è venuto (0069): collegando si perderebbe il timbro.
  presenza_da_confermare: () => ({
    azione: 'ricarica',
    titolo: 'Ha un appuntamento già iniziato alla stessa ora di un altro',
    testo: 'Segna prima se è venuto, poi riprova. Non è cambiato niente.',
  }),
  // Appuntamenti fissi (0036).
  nessuna_data: () => ({
    azione: 'ricarica',
    titolo: 'Nessuna data è più libera',
    testo: 'Nel frattempo sono state prese o chiuse: guarda le date aggiornate.',
  }),
  serie_finita: () => ({
    azione: 'ricarica',
    titolo: 'Questo appuntamento fisso è già finito',
    testo: 'Nel frattempo è stato fermato. Ti mostriamo com’è adesso.',
  }),
  serie_sostituita: () => ({
    azione: 'ricarica',
    titolo: 'Questo appuntamento fisso è stato appena cambiato',
    testo: 'Ti mostriamo com’è adesso: riapri una data della serie nuova e riprova.',
  }),
  // Appuntamenti fissi (0051): un altro l'ha appena rinnovato; "Questo e i successivi" verso un
  // giorno che non viene dopo la data precedente (l'app lo controlla prima, il server comunque).
  serie_rinnovata: () => ({
    azione: 'ricarica',
    titolo: 'Questo appuntamento fisso è già stato rinnovato',
    testo: 'Qualcuno l’ha appena fatto: le date nuove sono già in agenda.',
  }),
  prima_della_precedente: () => ({
    azione: 'scegli_orario',
    titolo: 'Scegli un giorno dopo la data precedente',
    testo: 'Le date prima di questo appuntamento restano: la prima data nuova viene dopo.',
  }),
  // Calendari collegati (0088).
  troppi_calendari: () => ({
    azione: 'ricarica',
    titolo: 'Hai già cinque calendari collegati',
    testo: 'Scollegane uno che non usi più, poi riprova.',
  }),
  scheda_mancante: () => ({
    azione: 'ricarica',
    titolo: 'Il tuo account non è collegato a un barbiere',
    testo: 'Lo collega il proprietario, da Chi può entrare.',
  }),
  solo_proprietario: () => ({
    azione: 'ricarica',
    titolo: 'Tutto il salone lo collega solo il proprietario',
    testo: 'Puoi collegare i tuoi appuntamenti.',
  }),
  calendario_non_trovato: () => ({
    azione: 'ricarica',
    titolo: 'Questo calendario non è più collegato',
    testo: 'Ti mostriamo quelli di adesso.',
  }),
  parametri_non_validi: () => ({
    azione: 'ricarica',
    titolo: 'Richiesta non valida',
    testo: 'I dati sullo schermo non sono più validi. Ricarichiamo.',
  }),
};

export function erroreDelSalone(errore: unknown, contesto: ContestoErrore = {}): ErroreSalone {
  const e = (errore ?? {}) as ErroreLike;
  if (e.code === '23P01') {
    const vincolo = vincoloViolato(e);
    // Il cliente dell'app o la scheda di chi non ha l'app (0050): la stessa persona è già in
    // un altro appuntamento a quell'ora.
    if (
      vincolo === 'niente_sovrapposizioni_cliente' ||
      vincolo === 'niente_sovrapposizioni_scheda'
    ) {
      return {
        azione: 'cliente_occupato',
        titolo: contesto.cliente
          ? `${contesto.cliente} ha già un appuntamento a quell’ora`
          : 'Il cliente ha già un appuntamento a quell’ora',
        testo: 'Scegli un altro orario, o guarda l’altro appuntamento.',
        codice: vincolo,
      };
    }
    // Il vincolo del barbiere, o un 23P01 senza nome: in tutti e due i casi l'orario è occupato.
    return {
      azione: 'scegli_orario',
      titolo: 'Questo orario è appena stato preso',
      testo: 'Ti mostriamo gli orari ancora liberi: scegline un altro.',
      codice: vincolo ?? '23P01',
    };
  }
  if (e.code === '42501') {
    return {
      azione: 'ruolo',
      titolo: 'Non hai più accesso al gestionale',
      testo: 'Il tuo ruolo nel salone è cambiato. Se è un errore, chiedi al proprietario.',
      codice: '42501',
    };
  }
  // PGRST301/PGRST303: token non valido o scaduto (PostgREST).
  if (e.code === 'PGRST301' || e.code === 'PGRST303') {
    return {
      azione: 'accesso',
      titolo: 'Devi accedere di nuovo',
      testo: 'La sessione è scaduta. Accedi e riprova.',
      codice: String(e.code),
    };
  }
  if (e.code === 'P0001' && typeof e.hint === 'string') {
    const noto = perHint[e.hint];
    if (noto) return { ...noto(contesto), codice: e.hint };
  }
  if (problemaDiRete(e) || e.code === 'senza_rete') {
    return {
      azione: 'rete',
      titolo: 'Connessione assente o lenta',
      testo: 'Senza rete l’agenda si può solo guardare. Riprova quando torna la connessione.',
      codice: 'rete',
    };
  }
  return {
    azione: 'generico',
    titolo: 'Non è andata a buon fine',
    testo: 'Il problema è nostro. Guarda se la modifica c’è già, poi riprova.',
    codice: typeof e.hint === 'string' && e.hint ? e.hint : 'sconosciuto',
  };
}

/** Un rifiuto deciso dall'app prima di partire, con la stessa forma di quelli del server. */
export function rifiutoLocale(codice: string, messaggio: string): Error & ErroreLike {
  const errore = new Error(messaggio) as Error & ErroreLike;
  if (codice === 'senza_rete') {
    errore.code = 'senza_rete';
  } else {
    errore.code = 'P0001';
    errore.hint = codice;
  }
  return errore;
}

/** Errori dopo cui i dati sullo schermo sono di sicuro vecchi: l'app rilegge. */
export function datiVecchi(errore: unknown): boolean {
  const a = erroreDelSalone(errore).azione;
  return a === 'ricarica' || a === 'gia_iniziato' || a === 'scegli_orario';
}
