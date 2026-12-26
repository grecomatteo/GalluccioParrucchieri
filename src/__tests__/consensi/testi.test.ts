import { testiConsensi, versioneInUso } from '@/lib/consensi/testi';

// I testi già usciti sono la prova di che cosa ha accettato chi li aveva davanti (GDPR art. 7.1):
// se questo test fallisce non si corregge il test, si aggiunge una versione nuova in testi.ts.
describe('testi dei consensi', () => {
  it('una versione già uscita non cambia', () => {
    expect(testiConsensi).toEqual({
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
    });
  });

  it('in uso c’è l’ultima versione', () => {
    for (const quale of ['promozioni', 'abitudini'] as const) {
      const versioni = Object.keys(testiConsensi[quale]).map(Number);
      expect(versioneInUso[quale]).toBe(Math.max(...versioni));
    }
  });
});
