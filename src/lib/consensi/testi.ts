// I testi con cui si chiedono i due consensi, con la loro versione (T5-02). Il database scrive nella
// storia quale versione la persona aveva davanti: insieme a questo file dimostra che cosa ha accettato
// (GDPR art. 7.1). Una versione già uscita non si tocca: per cambiare una parola se ne aggiunge
// un'altra in fondo e si alza `versioneInUso`. Un test blocca i testi già usciti.

export type Consenso = 'promozioni' | 'abitudini';

type TestoConsenso = {
  /** La casella della registrazione; il secondo consenso si chiede solo nel profilo. */
  registrazione?: string;
  etichetta: string;
  descrizione: string;
};

export const testiConsensi = {
  promozioni: {
    1: {
      registrazione: 'Voglio ricevere offerte e sorprese dal salone, via email o notifica.',
      etichetta: 'Offerte e sorprese',
      descrizione:
        'Dal salone, via email o notifica. Gli avvisi sugli appuntamenti arrivano comunque.',
    },
  },
  abitudini: {
    1: {
      etichetta: 'Avvisi in base ai tuoi appuntamenti',
      descrizione:
        'Il salone può scriverti guardando quando vieni e con chi, per esempio se non ti vede da un po’. Facoltativo.',
    },
  },
} as const satisfies Record<Consenso, Record<number, TestoConsenso>>;

export const versioneInUso = { promozioni: 1, abitudini: 1 } as const satisfies Record<
  Consenso,
  number
>;

export const testoPromozioni = testiConsensi.promozioni[versioneInUso.promozioni];
export const testoAbitudini = testiConsensi.abitudini[versioneInUso.abitudini];
