import { leggiBarbieriServizi, leggiRegole, leggiServizi, prezzoEsteso } from '@/lib/prenotazione';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';

describe('catalogo della prenotazione', () => {
  it('legge solo i servizi attivi, in ordine, senza nomi vuoti', async () => {
    const { client, chiamate } = clientFinto({
      servizi: {
        data: [
          {
            id: 's1',
            nome: ' Taglio ',
            descrizione: 'Forbici',
            durata_minuti: 30,
            prezzo_centesimi: 1800,
          },
          { id: 's2', nome: '  ', descrizione: '', durata_minuti: 20, prezzo_centesimi: 1200 },
        ],
        error: null,
      },
    });
    expect(await leggiServizi(client)).toEqual([
      { id: 's1', nome: 'Taglio', descrizione: 'Forbici', durataMinuti: 30, prezzoCentesimi: 1800 },
    ]);
    expect(chiamate).toContainEqual({
      tabella: 'servizi',
      metodo: 'eq',
      argomenti: ['attivo', true],
    });
  });

  it('raggruppa i barbieri per servizio', async () => {
    const { client } = clientFinto({
      barbieri_servizi: {
        data: [
          { barbiere_id: 'b1', servizio_id: 's1' },
          { barbiere_id: 'b2', servizio_id: 's1' },
          { barbiere_id: 'b1', servizio_id: 's2' },
        ],
        error: null,
      },
    });
    const mappa = await leggiBarbieriServizi(client);
    expect([...(mappa.get('s1') ?? [])]).toEqual(['b1', 'b2']);
    expect(mappa.get('s3')).toBeUndefined();
  });

  it('le regole arrivano dal database; senza riga è un errore', async () => {
    const pieno = clientFinto({
      impostazioni_salone: {
        data: { fuso_orario: 'Europe/Rome', giorni_prenotabili: 60, ore_limite_modifica: 3 },
        error: null,
      },
    });
    expect(await leggiRegole(pieno.client)).toEqual({
      fuso: 'Europe/Rome',
      giorniPrenotabili: 60,
      oreLimiteModifica: 3,
    });
    const vuoto = clientFinto({ impostazioni_salone: { data: null, error: null } });
    await expect(leggiRegole(vuoto.client)).rejects.toThrow();
  });

  it('prezzo con la virgola e il simbolo dopo', () => {
    expect(prezzoEsteso(2200)).toBe('22,00 €');
    expect(prezzoEsteso(2450)).toBe('24,50 €');
    expect(prezzoEsteso(5)).toBe('0,05 €');
    expect(prezzoEsteso(-50)).toBe('-0,50 €');
    expect(prezzoEsteso(-123456)).toBe('-1.234,56 €');
    expect(prezzoEsteso(150000)).toBe('1.500,00 €');
  });
});
