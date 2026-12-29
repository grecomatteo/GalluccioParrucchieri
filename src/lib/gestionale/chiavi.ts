// Chiavi della cache del gestionale. Tutte hanno l'account nella chiave, come ogni dato personale
// (docs/guida/architettura.md): l'agenda contiene nomi di clienti, e un account che entra dopo un
// altro sullo stesso telefono non deve mai leggere la voce di chi c'era prima. I thread delle
// altre schermate del gestionale (clienti, chiusure, serie, orari…) aggiungono qui le loro righe.

/** I parametri di una lettura dell'agenda; `barbieri` vuoto o assente vuol dire tutti. */
export type RichiestaAgenda = {
  /** Primo giorno, AAAA-MM-GG nel calendario del salone. */
  dal: string;
  /** Da 1 a 7. */
  giorni?: number;
  barbieri?: readonly string[] | null;
};

export type RichiestaOrariLiberi = {
  servizio: string;
  barbiere: string;
  /** AAAA-MM-GG nel calendario del salone. */
  giorno: string;
  /** Lo spostamento: l'appuntamento che si sposta non occupa il suo orario. */
  ignora?: string | null;
};

/** Lo stesso insieme di barbieri dà la stessa chiave, in qualunque ordine arrivi. */
function chiaveBarbieri(barbieri: readonly string[] | null | undefined): string {
  return barbieri && barbieri.length > 0 ? [...barbieri].sort().join(',') : 'tutti';
}

export const chiaviGestionale = {
  /** Tutto il gestionale di un account: per svuotarlo o rileggerlo in blocco. */
  tutto: (idUtente: string) => ['gestionale', idUtente] as const,
  /** Tutte le letture dell'agenda di un account (ogni giorno, settimana e filtro). */
  agende: (idUtente: string) => ['gestionale', idUtente, 'agenda'] as const,
  agenda: (idUtente: string, r: RichiestaAgenda) =>
    ['gestionale', idUtente, 'agenda', r.dal, r.giorni ?? 1, chiaveBarbieri(r.barbieri)] as const,
  /** Gli annullati di un giorno, per il filtro "Annullati" dell'elenco. */
  annullati: (idUtente: string, dal: string) =>
    ['gestionale', idUtente, 'agenda', 'annullati', dal] as const,
  /**
   * I giorni da confermare e la fine giornata stanno sotto le agende: ogni modifica e ogni segnale
   * del tempo reale che rilegge l'agenda rilegge anche loro.
   */
  daConfermare: (idUtente: string) => ['gestionale', idUtente, 'agenda', 'da-confermare'] as const,
  fineGiornata: (idUtente: string, giorno: string) =>
    ['gestionale', idUtente, 'agenda', 'fine-giornata', giorno] as const,
  /**
   * I numeri del salone, sotto le agende: un appuntamento segnato o confermato da qui li rilegge. `dal` è
   * il primo giorno del periodo, così ogni giorno della stessa settimana usa la stessa voce.
   */
  numeri: (idUtente: string, periodo: string, dal: string) =>
    ['gestionale', idUtente, 'agenda', 'numeri', periodo, dal] as const,
  dettagli: (idUtente: string) => ['gestionale', idUtente, 'appuntamento'] as const,
  appuntamento: (idUtente: string, id: string) =>
    ['gestionale', idUtente, 'appuntamento', id] as const,
  /** Contatti e regole delle prenotazioni, come li vede il proprietario nel gestionale. */
  impostazioni: (idUtente: string) => ['gestionale', idUtente, 'impostazioni'] as const,
  /** Chi avrebbe subito il premio con quel numero di timbri (schermata "Carta fedeltà"). */
  anteprimeCarta: (idUtente: string) => ['gestionale', idUtente, 'anteprima-carta'] as const,
  anteprimaCarta: (idUtente: string, timbri: number) =>
    ['gestionale', idUtente, 'anteprima-carta', timbri] as const,
  /** Servizi e barbieri del salone per "Servizi e prezzi" (anche quelli nascosti ai clienti). */
  servizi: (idUtente: string) => ['gestionale', idUtente, 'servizi'] as const,
  /** Settimane tipo e periodi del salone e dei barbieri (schermata 38). */
  orariSalone: (idUtente: string) => ['gestionale', idUtente, 'orari-salone'] as const,
  /** Gli appuntamenti finiti fuori orario, non tenuti (schermata 38). */
  fuoriOrario: (idUtente: string) => ['gestionale', idUtente, 'fuori-orario'] as const,
  /** Tutto quello che riguarda le chiusure: elenco, anteprime, riepiloghi e festività. */
  chiusure: (idUtente: string) => ['gestionale', idUtente, 'chiusure'] as const,
  elencoChiusure: (idUtente: string, dal: string, al: string) =>
    ['gestionale', idUtente, 'chiusure', 'elenco', dal, al] as const,
  anteprimaChiusura: (idUtente: string, barbiere: string | null, inizio: string, fine: string) =>
    ['gestionale', idUtente, 'chiusure', 'anteprima', barbiere ?? 'salone', inizio, fine] as const,
  riepilogoChiusura: (idUtente: string, id: string) =>
    ['gestionale', idUtente, 'chiusure', 'riepilogo', id] as const,
  festivita: (idUtente: string, anno: number) =>
    ['gestionale', idUtente, 'chiusure', 'festivita', anno] as const,
  /** Chi può entrare: lo staff con le email, e le schede dei barbieri da collegare. */
  accessi: (idUtente: string) => ['gestionale', idUtente, 'accessi'] as const,
  /** I telefoni che danno il codice di accesso a chi è entrato. */
  telefoni: (idUtente: string) => ['gestionale', idUtente, 'telefoni'] as const,
  /** Le foto dei lavori, a pagine (anche quelle nascoste ai clienti). */
  lavori: (idUtente: string) => ['gestionale', idUtente, 'lavori'] as const,
  /** I prodotti della vetrina, anche nascosti, nel loro ordine. */
  vetrina: (idUtente: string) => ['gestionale', idUtente, 'vetrina'] as const,
  /** Tipi di taglio e reparti, anche spenti. */
  categorie: (idUtente: string) => ['gestionale', idUtente, 'categorie'] as const,
  /** Gli avvisi ai clienti: pronti, programmati e conclusi. */
  avvisi: (idUtente: string) => ['gestionale', idUtente, 'avvisi'] as const,
  /** Quanti riceverebbero un avviso, per la scelta di "a chi". */
  anteprimaAvviso: (idUtente: string, scelta: string) =>
    ['gestionale', idUtente, 'anteprima-avviso', scelta] as const,
  /** I calendari collegati di chi è entrato: mai l'indirizzo, che si vede una volta sola. */
  calendari: (idUtente: string) => ['gestionale', idUtente, 'calendari'] as const,
  avvisiTelegram: (idUtente: string) => ['gestionale', idUtente, 'avvisi-telegram'] as const,
  /** "Chi viene?": i clienti trovati per un testo (già pulito con `testoDaCercare`). */
  clienti: (idUtente: string, testo: string) => ['gestionale', idUtente, 'clienti', testo] as const,
  /** Tutte le ricerche di "Chi viene?", da rileggere dopo un appuntamento segnato o rifiutato. */
  tuttiClienti: (idUtente: string) => ['gestionale', idUtente, 'clienti'] as const,
  /** L'elenco dei clienti, per ogni filtro e ricerca. */
  elenchiClienti: (idUtente: string) => ['gestionale', idUtente, 'elenco-clienti'] as const,
  elencoClienti: (idUtente: string, filtro: string, testo: string) =>
    ['gestionale', idUtente, 'elenco-clienti', filtro, testo] as const,
  /** Schede e storici dei clienti: da rileggere dopo ogni modifica (timbri, tagli, prossimo). */
  schede: (idUtente: string) => ['gestionale', idUtente, 'scheda-cliente'] as const,
  scheda: (idUtente: string, cliente: string) =>
    ['gestionale', idUtente, 'scheda-cliente', cliente] as const,
  storia: (idUtente: string, cliente: string) =>
    ['gestionale', idUtente, 'scheda-cliente', cliente, 'storia'] as const,
  /** Le anteprime degli appuntamenti fissi: da rileggere dopo ogni modifica all'agenda. */
  tutteAnteprimeSerie: (idUtente: string) => ['gestionale', idUtente, 'anteprima-serie'] as const,
  anteprimaSerie: (idUtente: string, parti: readonly (string | number | null)[]) =>
    ['gestionale', idUtente, 'anteprima-serie', ...parti] as const,
  tuttiOrariLiberi: (idUtente: string) => ['gestionale', idUtente, 'orari-liberi'] as const,
  orariLiberi: (idUtente: string, r: RichiestaOrariLiberi) =>
    [
      'gestionale',
      idUtente,
      'orari-liberi',
      r.servizio,
      r.barbiere,
      r.giorno,
      r.ignora ?? '',
    ] as const,
};
