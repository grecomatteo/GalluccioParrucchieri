import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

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
        3: {
          etichetta: 'Avvisi in base ai tuoi appuntamenti',
          descrizione:
            'Il salone può scriverti, via email o notifica, guardando quando vieni e da quale barbiere, per esempio se non ti vede da un po’. Facoltativo. Accendendolo dichiari di avere almeno 18 anni.',
        },
      },
    });
  });

  // Il database rifiuta di accendere un consenso con una versione che non conosce (0093): un testo
  // nuovo vuole la sua riga in una migrazione.
  it('ogni versione è pubblicata anche nel database, e nessuna di più', () => {
    const cartella = join(__dirname, '../../../supabase/migrations');
    const nelDatabase = readdirSync(cartella)
      .map((file) => readFileSync(join(cartella, file), 'utf8'))
      .flatMap((sql) => [...sql.matchAll(/insert into private\.testi_consensi[^;]*;/g)])
      .flatMap(([comando]) => [...comando.matchAll(/\('(\w+)', (\d+)\)/g)])
      .map(([, consenso, versione]) => `${consenso} ${versione}`);
    const nellApp = Object.entries(testiConsensi).flatMap(([consenso, versioni]) =>
      Object.keys(versioni).map((versione) => `${consenso} ${versione}`),
    );
    expect(nelDatabase.sort()).toEqual(nellApp.sort());
  });

  it('la registrazione e l’interruttore hanno parole diverse, quindi versioni diverse', () => {
    expect(versioneInUso.registrazione).not.toBe(versioneInUso.promozioni);
  });
});
