// Barbieri dal gestionale (PR 20b): testi delle righe, modulo, salvataggio in tre passi con la
// foto, errori del database e dello Storage, casi strani.
import { clientFinto, type Esito, type Richiesta } from '@/aiuti-test/client-supabase-finto';
import {
  erroreBarbiere,
  motivoNonPrenotabile,
  ordineNuovo,
  percorsoNuovo,
  salvaBarbiere,
  serviziDelBarbiere,
  serviziSalvati,
  testoAppuntamentiDaAdesso,
  testoServiziDelBarbiere,
  validaBarbiere,
  valoriInizialiBarbiere,
  type BarbiereDelSalone,
  type BarbiereSalvato,
  type DatiBarbiere,
  type ServizioDelSalone,
} from '@/lib/gestionale';

jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => '3f2a9c00-1111-4222-8333-444455556666'),
}));

const barbieri: BarbiereDelSalone[] = [
  { id: 'b1', nome: 'Luigi', fotoPercorso: 'barbieri/vecchia.webp', attivo: true, ordine: 1 },
  { id: 'b2', nome: 'Marco', fotoPercorso: null, attivo: true, ordine: 4 },
  { id: 'b3', nome: 'Dario', fotoPercorso: null, attivo: false, ordine: 2 },
];

const servizio = (
  id: string,
  nome: string,
  chi: { id: string; durataMinuti: number | null }[],
  p: Partial<ServizioDelSalone> = {},
): ServizioDelSalone => ({
  id,
  nome,
  descrizione: '',
  durataMinuti: 30,
  prezzoCentesimi: 1800,
  attivo: true,
  barbieri: chi,
  ...p,
});

const servizi: ServizioDelSalone[] = [
  servizio('s1', 'Taglio', [
    { id: 'b1', durataMinuti: null },
    { id: 'b2', durataMinuti: 45 },
  ]),
  servizio('s2', 'Barba', [{ id: 'b1', durataMinuti: null }], { durataMinuti: 20 }),
  servizio('s3', 'Colore', [{ id: 'b1', durataMinuti: 60 }]),
  servizio('s4', 'Trattamento', [{ id: 'b1', durataMinuti: null }], { attivo: false }),
];

describe('testi delle righe', () => {
  it('servizi attivi nell’ordine del salone, con la durata del barbiere', () => {
    expect(serviziDelBarbiere('b2', servizi)).toEqual([{ servizio: servizi[0], durataMinuti: 45 }]);
    expect(serviziDelBarbiere('b1', servizi).map((s) => s.durataMinuti)).toEqual([30, 20, 60]);
  });

  it('nessuno, uno, tre e oltre tre servizi', () => {
    expect(testoServiziDelBarbiere('b3', servizi)).toBe('Nessun servizio');
    expect(testoServiziDelBarbiere('b2', servizi)).toBe('Taglio');
    expect(testoServiziDelBarbiere('b1', servizi)).toBe('Taglio, Barba e Colore');
    const tanti = [
      ...servizi,
      servizio('s5', 'Shampoo', [{ id: 'b1', durataMinuti: null }]),
      servizio('s6', 'Piega', [{ id: 'b1', durataMinuti: null }]),
    ];
    expect(testoServiziDelBarbiere('b1', tanti)).toBe('Taglio, Barba e altri 3');
  });

  it('perché i clienti non lo prenotano', () => {
    expect(motivoNonPrenotabile(barbieri[0]!, servizi)).toBeNull();
    expect(motivoNonPrenotabile(barbieri[2]!, servizi)).toBe(
      'Disattivato: i clienti non lo vedono',
    );
    expect(motivoNonPrenotabile({ ...barbieri[1]!, id: 'b9' }, servizi)).toBe(
      'Nessun servizio: i clienti non lo prenotano',
    );
  });

  it('il posto di un barbiere nuovo è dopo l’ultimo, anche con buchi nell’ordine', () => {
    expect(ordineNuovo(barbieri)).toBe(5);
    expect(ordineNuovo([])).toBe(1);
  });

  it('appuntamenti da adesso in poi', () => {
    expect(testoAppuntamentiDaAdesso('Luigi', 1)).toBe('Luigi ha 1 appuntamento da adesso in poi');
    expect(testoAppuntamentiDaAdesso('Luigi', 12)).toBe(
      'Luigi ha 12 appuntamenti da adesso in poi',
    );
  });
});

describe('il modulo', () => {
  it('un barbiere nuovo fa tutti i servizi visibili ai clienti', () => {
    const v = valoriInizialiBarbiere(null, servizi);
    expect([...v.servizi.keys()]).toEqual(['s1', 's2', 's3']);
    expect(v).toMatchObject({ nome: '', attivo: true, foto: { tipo: 'percorso', percorso: null } });
  });

  it('uno che c’è parte dai suoi servizi e dalla sua foto; i servizi spenti restano fuori', () => {
    const v = valoriInizialiBarbiere(barbieri[0]!, servizi);
    expect([...v.servizi.entries()]).toEqual([
      ['s1', null],
      ['s2', null],
      ['s3', 60],
    ]);
    expect(v.foto).toEqual({ tipo: 'percorso', percorso: 'barbieri/vecchia.webp' });
    expect(serviziSalvati('b1', servizi)).toEqual([
      { id: 's1', durataMinuti: null },
      { id: 's2', durataMinuti: null },
      { id: 's3', durataMinuti: 60 },
    ]);
  });

  it('nome: vuoto, solo spazi, 60 esatti, 61, spazi doppi', () => {
    const base = valoriInizialiBarbiere(null, servizi);
    expect(validaBarbiere(null, { ...base, nome: '' }, servizi).errori).toEqual({
      nome: 'Scrivi il nome del barbiere.',
    });
    expect(validaBarbiere(null, { ...base, nome: '   \n ' }, servizi).errori?.nome).toBeTruthy();
    expect(validaBarbiere(null, { ...base, nome: 'a'.repeat(60) }, servizi).errori).toBeNull();
    expect(validaBarbiere(null, { ...base, nome: 'a'.repeat(61) }, servizi).errori).toEqual({
      nome: 'Al massimo 60 caratteri.',
    });
    expect(validaBarbiere(null, { ...base, nome: '  Luigi   G. ' }, servizi).dati?.nome).toBe(
      'Luigi G.',
    );
  });

  it('una durata uguale a quella del servizio va vuota; i servizi spenti non partono', () => {
    const base = valoriInizialiBarbiere(null, servizi);
    const scelti = new Map<string, number | null>([
      ['s4', null],
      ['s2', 20],
      ['s1', 45],
    ]);
    expect(
      validaBarbiere('b2', { ...base, nome: 'Marco', servizi: scelti }, servizi).dati?.servizi,
    ).toEqual([
      { id: 's1', durataMinuti: 45 },
      { id: 's2', durataMinuti: null },
    ]);
  });
});

// ---------------------------------------------------------------------------------------------

const prima: BarbiereSalvato = {
  nome: 'Luigi',
  attivo: true,
  fotoPercorso: 'barbieri/vecchia.webp',
  servizi: [{ id: 's1', durataMinuti: null }],
};

const dati = (p: Partial<DatiBarbiere> = {}): DatiBarbiere => ({
  id: 'b1',
  nome: 'Luigi',
  attivo: true,
  foto: { tipo: 'percorso', percorso: 'barbieri/vecchia.webp' },
  servizi: [{ id: 's1', durataMinuti: null }],
  ...p,
});

type Risposte = Partial<{
  barbieri: (r: Richiesta) => Esito;
  upload: Esito;
  remove: Esito;
  rpc: (r: Richiesta) => Esito;
}>;

function backend(r: Risposte = {}) {
  return clientFinto({
    barbieri: r.barbieri ?? (() => ({ data: [{ id: 'b1' }], error: null })),
    'storage:upload': r.upload ?? { data: { path: 'x' }, error: null },
    'storage:remove': r.remove ?? { data: [], error: null },
    'rpc:salva_servizi_barbiere': r.rpc ?? (() => ({ data: 0, error: null })),
  });
}

const fotoNuova = { tipo: 'nuova' as const, foto: { uri: 'file:///cache/pronta.webp' } };
const percorsoAtteso = 'barbieri/3f2a9c00111142228333444455556666.webp';

beforeEach(() => {
  jest.spyOn(global, 'fetch').mockResolvedValue({
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
  } as unknown as Response);
});
afterEach(() => jest.restoreAllMocks());

const opzioni = { conferma: false, ordine: 5 };

describe('salvare', () => {
  it('niente di cambiato: nessuna chiamata', async () => {
    const finto = backend();
    await salvaBarbiere(finto.client, dati(), prima, opzioni);
    expect(finto.chiamate).toEqual([]);
  });

  it('solo il nome: un update con la sola colonna cambiata, filtrato per id', async () => {
    const finto = backend();
    await salvaBarbiere(finto.client, dati({ nome: 'Luigi G.' }), prima, opzioni);
    expect(finto.chiamate.map((c) => `${c.tabella}.${c.metodo}`)).toEqual([
      'barbieri.update',
      'barbieri.eq',
      'barbieri.select',
    ]);
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({ nome: 'Luigi G.' });
    expect(finto.chiamate[1]?.argomenti).toEqual(['id', 'b1']);
  });

  it('foto nuova: caricata con un nome nuovo in WebP, poi la riga, poi cancellata la vecchia', async () => {
    const finto = backend();
    const esito = await salvaBarbiere(finto.client, dati({ foto: fotoNuova }), prima, opzioni);
    expect(percorsoNuovo()).toMatch(/^barbieri\/[0-9a-f]{32}\.webp$/);
    const ordine = finto.chiamate.map((c) => c.tabella);
    expect(ordine.indexOf('storage:upload')).toBeLessThan(ordine.indexOf('barbieri'));
    expect(ordine.at(-1)).toBe('storage:remove');
    const upload = finto.chiamate.find((c) => c.tabella === 'storage:upload');
    expect(upload?.argomenti[0]).toBe('salone-pubblico');
    expect(upload?.argomenti[1]).toBe(percorsoAtteso);
    expect(upload?.argomenti[3]).toMatchObject({ contentType: 'image/webp', upsert: false });
    expect(finto.chiamate.find((c) => c.metodo === 'update')?.argomenti[0]).toEqual({
      foto_percorso: percorsoAtteso,
    });
    expect(finto.chiamate.at(-1)?.argomenti).toEqual([
      'salone-pubblico',
      ['barbieri/vecchia.webp'],
    ]);
    expect(esito).toEqual({ id: 'b1', fotoPercorso: percorsoAtteso, fotoVecchiaRimasta: false });
  });

  it('foto troppo grande (413): niente riga, errore sotto la foto', async () => {
    const finto = backend({
      upload: {
        data: null,
        error: {
          name: 'StorageApiError',
          status: 413,
          statusCode: '413',
          message: 'Payload too large',
        },
      },
    });
    const errore = await salvaBarbiere(
      finto.client,
      dati({ foto: fotoNuova }),
      prima,
      opzioni,
    ).catch((e: unknown) => e);
    expect(finto.chiamate.some((c) => c.tabella === 'barbieri')).toBe(false);
    expect(erroreBarbiere(errore)).toMatchObject({ azione: 'campo', campo: 'foto', codice: '413' });
  });

  it('tipo sbagliato (415) e foto che non si legge dal telefono', async () => {
    expect(erroreBarbiere({ status: 415, statusCode: '415', message: 'x' })).toMatchObject({
      campo: 'foto',
      codice: '415',
    });
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('boom'));
    const finto = backend();
    const errore = await salvaBarbiere(
      finto.client,
      dati({ foto: fotoNuova }),
      prima,
      opzioni,
    ).catch((e: unknown) => e);
    expect(finto.chiamate).toEqual([]);
    expect(erroreBarbiere(errore)).toMatchObject({ azione: 'campo', campo: 'foto' });
  });

  it('disattivare con appuntamenti futuri: la foto appena caricata si cancella, niente resta', async () => {
    const finto = backend({
      barbieri: () => ({
        data: null,
        error: {
          code: 'P0001',
          hint: 'appuntamenti_futuri',
          details: '{"quanti": 12, "ultimo": "2027-01-15T18:30:00+00:00"}',
          message: 'Luigi ha 12 appuntamenti',
        },
      }),
    });
    const errore = await salvaBarbiere(
      finto.client,
      dati({ attivo: false, foto: fotoNuova }),
      prima,
      opzioni,
    ).catch((e: unknown) => e);
    const rimossi = finto.chiamate.filter((c) => c.tabella === 'storage:remove');
    expect(rimossi.map((c) => c.argomenti[1])).toEqual([[percorsoAtteso]]);
    expect(finto.chiamate.some((c) => c.tabella === 'rpc:salva_servizi_barbiere')).toBe(false);
    expect(erroreBarbiere(errore)).toEqual({
      azione: 'futuri',
      quanti: 12,
      ultimo: '2027-01-15T18:30:00+00:00',
      codice: 'appuntamenti_futuri',
    });
  });

  it('servizi cambiati: prima la riga, poi salva_servizi_barbiere con tutto l’elenco', async () => {
    const finto = backend();
    await salvaBarbiere(
      finto.client,
      dati({
        nome: 'Luigi G.',
        servizi: [
          { id: 's1', durataMinuti: 45 },
          { id: 's2', durataMinuti: null },
        ],
      }),
      prima,
      opzioni,
    );
    const rpc = finto.chiamate.find((c) => c.tabella === 'rpc:salva_servizi_barbiere');
    expect(rpc?.argomenti[0]).toEqual({
      barbiere: 'b1',
      servizi: [
        { id: 's1', durata_minuti: 45 },
        { id: 's2', durata_minuti: null },
      ],
      conferma: false,
    });
    expect(finto.chiamate[0]?.tabella).toBe('barbieri');
  });

  it('togliere un servizio con appuntamenti: la conferma porta con sé id e foto già salvati', async () => {
    const finto = backend({
      rpc: () => ({
        data: null,
        error: { code: 'P0001', hint: 'tocca_appuntamenti', details: '3', message: '3' },
      }),
    });
    const errore = await salvaBarbiere(
      finto.client,
      dati({ foto: fotoNuova, servizi: [] }),
      prima,
      opzioni,
    ).catch((e: unknown) => e);
    expect(erroreBarbiere(errore)).toEqual({
      azione: 'conferma',
      quanti: 3,
      codice: 'tocca_appuntamenti',
      salvato: { id: 'b1', fotoPercorso: percorsoAtteso },
    });
    // La foto nuova resta (la riga la indica), la vecchia non si tocca ancora.
    expect(finto.chiamate.some((c) => c.tabella === 'storage:remove')).toBe(false);
  });

  it('barbiere nuovo: insert in fondo all’elenco, poi i servizi; senza servizi niente rpc', async () => {
    const finto = backend({ barbieri: () => ({ data: { id: 'b9' }, error: null }) });
    const esito = await salvaBarbiere(
      finto.client,
      dati({ id: null, foto: fotoNuova }),
      null,
      opzioni,
    );
    expect(finto.chiamate.find((c) => c.metodo === 'insert')?.argomenti[0]).toEqual({
      nome: 'Luigi',
      attivo: true,
      foto_percorso: percorsoAtteso,
      ordine: 5,
    });
    expect(
      finto.chiamate.find((c) => c.tabella === 'rpc:salva_servizi_barbiere')?.argomenti[0],
    ).toMatchObject({ barbiere: 'b9' });
    expect(esito.id).toBe('b9');
    const vuoto = backend({ barbieri: () => ({ data: { id: 'b8' }, error: null }) });
    await salvaBarbiere(vuoto.client, dati({ id: null, servizi: [] }), null, opzioni);
    expect(vuoto.chiamate.some((c) => c.tabella.startsWith('rpc:'))).toBe(false);
  });

  it('nessuna riga aggiornata (barbiere sparito): si rilegge; la foto caricata non resta', async () => {
    const finto = backend({ barbieri: () => ({ data: [], error: null }) });
    const errore = await salvaBarbiere(
      finto.client,
      dati({ foto: fotoNuova }),
      prima,
      opzioni,
    ).catch((e: unknown) => e);
    expect(erroreBarbiere(errore).azione).toBe('ricarica');
    expect(finto.chiamate.filter((c) => c.tabella === 'storage:remove')).toHaveLength(1);
  });

  it('foto tolta: foto_percorso vuoto e la vecchia cancellata; se non si cancella lo dice', async () => {
    const finto = backend({ remove: { data: null, error: { message: 'no' } } });
    const esito = await salvaBarbiere(
      finto.client,
      dati({ foto: { tipo: 'tolta' } }),
      prima,
      opzioni,
    );
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({ foto_percorso: null });
    expect(esito).toEqual({ id: 'b1', fotoPercorso: null, fotoVecchiaRimasta: true });
  });

  it('senza rete a metà caricamento: errore di rete', async () => {
    const finto = backend({
      upload: {
        data: null,
        error: { name: 'StorageUnknownError', message: 'Network request failed' },
      },
    });
    const errore = await salvaBarbiere(
      finto.client,
      dati({ foto: fotoNuova }),
      prima,
      opzioni,
    ).catch((e: unknown) => e);
    expect(erroreBarbiere(errore).azione).toBe('rete');
  });
});

describe('errori strani', () => {
  it('dettaglio di appuntamenti_futuri rovinato o assente', () => {
    const futuri = (details: unknown) =>
      erroreBarbiere({ code: 'P0001', hint: 'appuntamenti_futuri', details });
    expect(futuri('{rotto')).toMatchObject({ quanti: 1, ultimo: null });
    expect(futuri(undefined)).toMatchObject({ quanti: 1, ultimo: null });
    expect(futuri('{"quanti": -4, "ultimo": "ieri"}')).toMatchObject({ quanti: 1, ultimo: null });
    expect(futuri({ quanti: 2.7, ultimo: '2027-01-01T00:00:00Z' })).toMatchObject({
      quanti: 2,
      ultimo: '2027-01-01T00:00:00Z',
    });
  });

  it('nome rifiutato dal controllo della tabella, permessi tolti, errore sconosciuto', () => {
    expect(erroreBarbiere({ code: '23514', message: 'barbieri_nome_check' })).toMatchObject({
      azione: 'campo',
      campo: 'nome',
    });
    expect(erroreBarbiere({ code: '42501' }).azione).toBe('ruolo');
    expect(erroreBarbiere({ status: 403, statusCode: '403', message: 'rls' }).azione).toBe('ruolo');
    expect(erroreBarbiere({ code: 'XX000' }).azione).toBe('generico');
    expect(erroreBarbiere(null).azione).toBe('generico');
  });
});
