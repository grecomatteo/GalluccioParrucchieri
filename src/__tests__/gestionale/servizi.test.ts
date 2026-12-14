// Servizi e prezzi: testi delle righe, controlli del modulo, errori della migrazione 0041 e le
// chiamate al database (forma degli argomenti).
import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import {
  chiLoFa,
  eliminaServizio,
  erroreServizio,
  inOrdine,
  leggiServiziDelSalone,
  motivoNascosto,
  pulisciNome,
  riordinaServizi,
  salvaServizio,
  testoAppuntamentiFuturi,
  testoChiLoFa,
  testoDurataServizio,
  testoErroreServizio,
  testoPrezzoServizio,
  validaServizio,
  valoriIniziali,
  type BarbiereDelSalone,
  type ServizioDelSalone,
  type ValoriModuloServizio,
} from '@/lib/gestionale';

const barbieri: BarbiereDelSalone[] = [
  { id: 'b1', nome: 'Luigi', fotoPercorso: null, ordine: 1, attivo: true },
  { id: 'b2', nome: 'Marco', fotoPercorso: null, ordine: 2, attivo: true },
  { id: 'b3', nome: 'Dario', fotoPercorso: null, ordine: 3, attivo: false },
  { id: 'b4', nome: 'Paolo', fotoPercorso: null, ordine: 4, attivo: true },
];

function servizio(p: Partial<ServizioDelSalone> = {}): ServizioDelSalone {
  return {
    id: 's1',
    nome: 'Taglio',
    descrizione: '',
    durataMinuti: 30,
    prezzoCentesimi: 1800,
    attivo: true,
    barbieri: [
      { id: 'b1', durataMinuti: null },
      { id: 'b2', durataMinuti: 45 },
      { id: 'b3', durataMinuti: null },
      { id: 'b4', durataMinuti: null },
    ],
    ...p,
  };
}

function valori(p: Partial<ValoriModuloServizio> = {}): ValoriModuloServizio {
  return {
    nome: 'Taglio',
    descrizione: '',
    durataMinuti: 30,
    prezzoCentesimi: 1800,
    attivo: true,
    barbieri: new Map([
      ['b1', null],
      ['b2', 45],
    ]),
    ...p,
  };
}

describe('testi delle righe', () => {
  it('prezzo: gratis, euro tondi, centesimi, migliaia', () => {
    expect(testoPrezzoServizio(0)).toBe('Gratis');
    expect(testoPrezzoServizio(1800)).toBe('18 €');
    expect(testoPrezzoServizio(2250)).toBe('22,50 €');
    expect(testoPrezzoServizio(2205)).toBe('22,05 €');
    expect(testoPrezzoServizio(100000)).toBe('1.000 €');
  });

  it('chi lo fa: solo gli attivi, nell’ordine del salone, con la loro durata', () => {
    expect(chiLoFa(servizio(), barbieri).map((c) => [c.barbiere.nome, c.durataMinuti])).toEqual([
      ['Luigi', 30],
      ['Marco', 45],
      ['Paolo', 30],
    ]);
  });

  it('durata: una sola, o da – a se un barbiere ci mette di più', () => {
    expect(testoDurataServizio(servizio(), barbieri)).toBe('30 min – 45 min');
    expect(
      testoDurataServizio(servizio({ barbieri: [{ id: 'b1', durataMinuti: null }] }), barbieri),
    ).toBe('30 min');
    // Senza nessuno che lo fa, la durata del servizio.
    expect(testoDurataServizio(servizio({ barbieri: [], durataMinuti: 90 }), barbieri)).toBe(
      '1 h 30 min',
    );
  });

  it('chi lo fa, a parole', () => {
    expect(testoChiLoFa(servizio(), barbieri)).toBe('Tutti');
    expect(testoChiLoFa(servizio({ barbieri: [{ id: 'b2', durataMinuti: null }] }), barbieri)).toBe(
      'Marco',
    );
    expect(
      testoChiLoFa(
        servizio({
          barbieri: [
            { id: 'b4', durataMinuti: null },
            { id: 'b1', durataMinuti: null },
          ],
        }),
        barbieri,
      ),
    ).toBe('Luigi e Paolo');
    // Solo un disattivato: per i clienti nessuno.
    expect(testoChiLoFa(servizio({ barbieri: [{ id: 'b3', durataMinuti: null }] }), barbieri)).toBe(
      'Nessun barbiere',
    );
    // Un salone con un barbiere solo: il suo nome, non "Tutti".
    expect(testoChiLoFa(servizio(), [barbieri[0] as BarbiereDelSalone])).toBe('Luigi');
  });

  it('perché i clienti non lo vedono', () => {
    expect(motivoNascosto(servizio(), barbieri)).toBeNull();
    expect(motivoNascosto(servizio({ attivo: false }), barbieri)).toBe('Nascosto ai clienti');
    expect(
      motivoNascosto(servizio({ barbieri: [{ id: 'b3', durataMinuti: null }] }), barbieri),
    ).toBe('Nessuno lo fa: i clienti non lo vedono');
  });

  it('appuntamenti futuri al singolare e al plurale', () => {
    expect(testoAppuntamentiFuturi(1)).toBe('1 appuntamento futuro');
    expect(testoAppuntamentiFuturi(3)).toBe('3 appuntamenti futuri');
  });
});

describe('ordine', () => {
  const tre = [servizio({ id: 'a' }), servizio({ id: 'b' }), servizio({ id: 'c' })];

  it('segue gli id; quelli nuovi vanno in fondo, quelli spariti si ignorano', () => {
    expect(inOrdine(tre, ['c', 'a', 'b']).map((s) => s.id)).toEqual(['c', 'a', 'b']);
    expect(inOrdine(tre, ['b', 'x']).map((s) => s.id)).toEqual(['b', 'a', 'c']);
    expect(inOrdine(tre, null).map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('il modulo', () => {
  it('nome come nel database: senza spazi ai lati e doppi', () => {
    expect(pulisciNome('  Taglio   e\tbarba \n')).toBe('Taglio e barba');
  });

  it('nome vuoto o troppo lungo, descrizione lunga, prezzo mancante o fuori limite', () => {
    const esito = validaServizio(
      null,
      valori({ nome: '   ', descrizione: 'x'.repeat(501), prezzoCentesimi: null }),
      barbieri,
    );
    expect(esito.dati).toBeNull();
    expect(esito.errori).toEqual({
      nome: 'Scrivi il nome del servizio.',
      descrizione: 'Al massimo 500 caratteri.',
      prezzo: 'Scrivi il prezzo, come 18 o 22,50.',
    });
    expect(validaServizio(null, valori({ nome: 'x'.repeat(81) }), barbieri).errori).toEqual({
      nome: 'Al massimo 80 caratteri.',
    });
    expect(validaServizio(null, valori({ prezzoCentesimi: 100_001 }), barbieri).errori).toEqual({
      prezzo: 'Da 0 a 1.000 €.',
    });
  });

  it('i limiti esatti passano: 80 caratteri, 500 di descrizione, gratis e 1.000 €', () => {
    expect(
      validaServizio(
        null,
        valori({ nome: 'x'.repeat(80), descrizione: 'y'.repeat(500), prezzoCentesimi: 0 }),
        barbieri,
      ).errori,
    ).toBeNull();
    expect(validaServizio(null, valori({ prezzoCentesimi: 100_000 }), barbieri).errori).toBeNull();
  });

  it('i barbieri nell’ordine del salone, durata uguale a quella del servizio salvata vuota', () => {
    const esito = validaServizio(
      's1',
      valori({
        nome: ' Taglio  corto ',
        durataMinuti: 45,
        barbieri: new Map<string, number | null>([
          ['b4', 45],
          ['b1', 60],
          ['b3', null],
        ]),
      }),
      barbieri,
    );
    expect(esito.dati).toEqual({
      id: 's1',
      nome: 'Taglio corto',
      descrizione: '',
      durataMinuti: 45,
      prezzoCentesimi: 1800,
      attivo: true,
      // Dario è disattivato: non si manda (il database tiene la sua riga com'è).
      barbieri: [
        { id: 'b1', durataMinuti: 60 },
        { id: 'b4', durataMinuti: null },
      ],
    });
  });

  it('valori di partenza: nuovo con tutti gli attivi, esistente senza i disattivati', () => {
    const nuovo = valoriIniziali(null, barbieri);
    expect(nuovo.prezzoCentesimi).toBeNull();
    expect(nuovo.attivo).toBe(true);
    expect([...nuovo.barbieri.keys()]).toEqual(['b1', 'b2', 'b4']);
    const esistente = valoriIniziali(servizio(), barbieri);
    expect([...esistente.barbieri.entries()]).toEqual([
      ['b1', null],
      ['b2', 45],
      ['b4', null],
    ]);
  });
});

describe('errori della migrazione 0041', () => {
  const rifiuto = (hint: string, details?: string) => ({ code: 'P0001', hint, details });

  it('sotto il campo giusto', () => {
    expect(erroreServizio(rifiuto('nome_doppio'))).toMatchObject({
      azione: 'campo',
      campo: 'nome',
    });
    expect(erroreServizio(rifiuto('nome_non_valido'))).toMatchObject({ campo: 'nome' });
    expect(erroreServizio(rifiuto('descrizione_non_valida'))).toMatchObject({
      campo: 'descrizione',
    });
    expect(erroreServizio(rifiuto('durata_non_valida'))).toMatchObject({ campo: 'durata' });
    expect(erroreServizio(rifiuto('prezzo_non_valido'))).toMatchObject({ campo: 'prezzo' });
    expect(erroreServizio(rifiuto('parametri_non_validi'))).toMatchObject({ campo: 'barbieri' });
  });

  it('conferma con il numero di appuntamenti (anche se il numero manca)', () => {
    expect(erroreServizio(rifiuto('tocca_appuntamenti', '3'))).toEqual({
      azione: 'conferma',
      quanti: 3,
      codice: 'tocca_appuntamenti',
    });
    expect(erroreServizio(rifiuto('tocca_appuntamenti', 'boh'))).toMatchObject({ quanti: 1 });
  });

  it('con appuntamenti non si elimina; elenco cambiato o sparito si rilegge', () => {
    expect(erroreServizio(rifiuto('ha_appuntamenti')).azione).toBe('ha_appuntamenti');
    expect(erroreServizio(rifiuto('elenco_cambiato')).azione).toBe('ricarica');
    expect(erroreServizio(rifiuto('non_trovato')).azione).toBe('ricarica');
  });

  it('rete, ruolo e il resto come in tutto il gestionale', () => {
    const rete = erroreServizio({ message: 'TypeError: Network request failed' });
    expect(rete.azione).toBe('rete');
    expect(testoErroreServizio(rete)).toMatch(/Senza rete/);
    expect(erroreServizio({ code: '42501' }).azione).toBe('ruolo');
    expect(erroreServizio(new Error('boh')).azione).toBe('generico');
    expect(erroreServizio(null).azione).toBe('generico');
  });
});

describe('chiamate al database', () => {
  it('legge servizi (anche nascosti) e barbieri, con chi li fa e le durate', async () => {
    const finto = clientFinto({
      servizi: {
        data: [
          {
            id: 's1',
            nome: ' Taglio ',
            descrizione: 'Con shampoo ',
            durata_minuti: 30,
            prezzo_centesimi: 1800,
            attivo: false,
            barbieri_servizi: [{ barbiere_id: 'b2', durata_minuti: 45 }],
          },
        ],
        error: null,
      },
      barbieri: {
        data: [{ id: 'b2', nome: 'Marco ', foto_percorso: null, attivo: true, ordine: 2 }],
        error: null,
      },
    });
    await expect(leggiServiziDelSalone(finto.client)).resolves.toEqual({
      servizi: [
        {
          id: 's1',
          nome: 'Taglio',
          descrizione: 'Con shampoo',
          durataMinuti: 30,
          prezzoCentesimi: 1800,
          attivo: false,
          barbieri: [{ id: 'b2', durataMinuti: 45 }],
        },
      ],
      barbieri: [{ id: 'b2', nome: 'Marco', fotoPercorso: null, ordine: 2, attivo: true }],
    });
    // Nessun filtro su `attivo`: il proprietario vede anche i nascosti.
    expect(finto.chiamate.some((c) => c.metodo === 'eq')).toBe(false);
  });

  it('una lettura fallita si propaga', async () => {
    const errore = { message: 'no' };
    const finto = clientFinto({
      servizi: { data: null, error: errore },
      barbieri: { data: [], error: null },
    });
    await expect(leggiServiziDelSalone(finto.client)).rejects.toBe(errore);
  });

  it('salva con gli argomenti della funzione, id vuoto per un servizio nuovo', async () => {
    const finto = clientFinto({ 'rpc:salva_servizio': { data: 'nuovo-id', error: null } });
    await expect(
      salvaServizio(
        finto.client,
        {
          id: null,
          nome: 'Barba',
          descrizione: '',
          durataMinuti: 20,
          prezzoCentesimi: 1200,
          attivo: true,
          barbieri: [{ id: 'b1', durataMinuti: null }],
        },
        true,
      ),
    ).resolves.toBe('nuovo-id');
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({
      servizio: null,
      nome: 'Barba',
      descrizione: '',
      durata_minuti: 20,
      prezzo_centesimi: 1200,
      attivo: true,
      barbieri: [{ id: 'b1', durata_minuti: null }],
      conferma: true,
    });
  });

  it('riordina ed elimina', async () => {
    const finto = clientFinto({
      'rpc:riordina_servizi': { data: null, error: null },
      'rpc:elimina_servizio': { data: null, error: { code: 'P0001', hint: 'ha_appuntamenti' } },
    });
    await riordinaServizi(finto.client, ['b', 'a']);
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({ servizi: ['b', 'a'] });
    await expect(eliminaServizio(finto.client, 's1')).rejects.toMatchObject({
      hint: 'ha_appuntamenti',
    });
    expect(finto.chiamate[1]?.argomenti[0]).toEqual({ servizio: 's1' });
  });
});
