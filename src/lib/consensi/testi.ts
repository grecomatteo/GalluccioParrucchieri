// I testi con cui si chiedono i due consensi, con la loro versione (T5-02). Il database scrive nella
// storia quale versione la persona aveva davanti: insieme a questo file dimostra che cosa ha accettato
// (GDPR art. 7.1). Una versione già uscita non si tocca: per cambiare una parola se ne aggiunge
// un'altra in fondo e si cambia `versioneInUso`. Un test blocca i testi già usciti.
// La casella della registrazione e l'interruttore di "Notifiche" chiedono lo stesso consenso con
// parole diverse, quindi hanno numeri diversi: dalla storia si risale sempre al testo giusto.

export type Consenso = 'promozioni' | 'abitudini';

export const testiConsensi = {
  promozioni: {
    1: { casella: 'Voglio ricevere offerte e sorprese dal salone, via email o notifica.' },
    2: {
      etichetta: 'Offerte e sorprese',
      descrizione:
        'Dal salone, via email o notifica. Gli avvisi sugli appuntamenti arrivano comunque.',
    },
    3: {
      casella: 'Voglio ricevere offerte e sorprese dal salone, via email o notifica.',
      nota: 'Puoi smettere quando vuoi, dal profilo o da ogni email.',
    },
  },
  abitudini: {
    1: {
      etichetta: 'Avvisi in base ai tuoi appuntamenti',
      descrizione:
        'Il salone può scriverti, via email o notifica, guardando quando vieni e da quale barbiere, per esempio se non ti vede da un po’. Facoltativo.',
    },
    2: {
      etichetta: 'Avvisi in base ai tuoi appuntamenti',
      descrizione:
        'Il salone può scriverti, via email o notifica, guardando quando vieni e da quale barbiere, per esempio se non ti vede da un po’. Facoltativo. Chi ha meno di 18 anni non li riceve.',
    },
    // Contiene la dichiarazione dei 18 anni: il database la legge dalla versione (0104, T5-15).
    3: {
      etichetta: 'Avvisi in base ai tuoi appuntamenti',
      descrizione:
        'Il salone può scriverti, via email o notifica, guardando quando vieni e da quale barbiere, per esempio se non ti vede da un po’. Facoltativo. Accendendolo dichiari di avere almeno 18 anni.',
    },
  },
} as const;

/** La versione mostrata in ogni punto dell'app. */
export const versioneInUso = {
  /** La casella "offerte e sorprese" della registrazione. */
  registrazione: 3,
  /** I due interruttori di "Notifiche". */
  promozioni: 2,
  abitudini: 3,
} as const;

export const testoRegistrazione = testiConsensi.promozioni[versioneInUso.registrazione];
export const testoPromozioni = testiConsensi.promozioni[versioneInUso.promozioni];
export const testoAbitudini = testiConsensi.abitudini[versioneInUso.abitudini];
