// Una risposta di `numeri_salone` (settimana in corso) per i test.
export const rispostaNumeri = (campi: Record<string, unknown> = {}): Record<string, unknown> => ({
  periodo: 'settimana',
  da: '2026-12-21',
  a: '2026-12-27',
  finito: false,
  adesso: '2026-12-26T10:30:00+00:00',
  primo_giorno: '2026-03-04',
  totali: {
    appuntamenti: 42,
    svolti: 35,
    mancati: 2,
    da_confermare: 4,
    clienti_nuovi: 5,
    carte_completate: 3,
    carte_usate: 1,
  },
  confronto: {
    da: '2026-12-14',
    a: '2026-12-20',
    fino_a: '2026-12-19T10:30:00+00:00',
    totali: {
      appuntamenti: 30,
      svolti: 28,
      mancati: 2,
      da_confermare: 0,
      clienti_nuovi: 6,
      carte_completate: 0,
      carte_usate: 0,
    },
  },
  per_giorno: [0, 8, 9, 10, 0, 15, 0].map((n, i) => ({
    giorno_settimana: i + 1,
    appuntamenti: n,
    prima: 5,
  })),
  per_mese: null,
  per_barbiere: [
    { barbiere_id: 'b1', nome: 'Luigi ', appuntamenti: 41, prima: 18 },
    { barbiere_id: 'b2', nome: 'Dario', appuntamenti: 1, prima: 12 },
  ],
  per_servizio: [
    { servizio_id: 's1', nome: 'Taglio', appuntamenti: 25, prima: 22 },
    // Solo nel periodo prima: il database lo manda, la schermata non lo elenca.
    { servizio_id: 's2', nome: 'Barba', appuntamenti: 0, prima: 4 },
    { servizio_id: null, nome: null, appuntamenti: 17, prima: 8 },
  ],
  ...campi,
});
