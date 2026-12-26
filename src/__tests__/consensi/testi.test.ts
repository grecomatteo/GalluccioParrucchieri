import { testiConsensi, versioneInUso } from '@/lib/consensi/testi';

// I testi già usciti sono la prova di che cosa ha accettato chi li aveva davanti (GDPR art. 7.1):
// se questo test fallisce non si corregge il test, si aggiunge una versione nuova in testi.ts.
describe('testi dei consensi', () => {
  it('una versione già uscita non cambia', () => {
    expect(testiConsensi).toMatchObject({
      promozioni: {
        1: { casella: 'Voglio ricevere offerte e sorprese dal salone, via email o notifica.' },
        2: {
          etichetta: 'Offerte e sorprese',
          descrizione:
            'Dal salone, via email o notifica. Gli avvisi sugli appuntamenti arrivano comunque.',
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
      },
    });
  });

  it('la registrazione e l’interruttore hanno parole diverse, quindi versioni diverse', () => {
    expect(versioneInUso.registrazione).not.toBe(versioneInUso.promozioni);
  });
});
