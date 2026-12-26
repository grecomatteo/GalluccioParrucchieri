// Le foto dei lavori senza schermata: il viaggio del file (tenuto o cancellato), la pubblicazione con
// la risposta persa o il file scaduto, l'elenco rovinato, la cache.
import { clientFinto, type Esito, type Richiesta } from '@/aiuti-test/client-supabase-finto';
import {
  conLavoro,
  descrizioneLavoro,
  erroreContenuto,
  InvioFoto,
  leggiCategorie,
  leggiLavori,
  pubblicaLavoro,
  senzaLavoro,
  testoPermesso,
  togliLavoro,
  unisciLavori,
  type FotoScelta,
  type LavoroSalone,
} from '@/lib/gestionale';

let mockN = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: () => `0000000${++mockN}-0000-4000-8000-000000000000`,
}));

const foto: FotoScelta = {
  uri: 'file:///taglio.webp',
  formato: 'webp',
  larghezza: 1080,
  altezza: 1440,
};
const file = (n: number) => `lavori/0000000${n}000040008000000000000000.webp`;
const riga = (altro: Record<string, unknown> = {}) => ({
  id: 'l1',
  tipo: 'foto',
  file: file(1),
  copertina: null,
  larghezza: 1080,
  altezza: 1440,
  categoria_id: 'c1',
  categoria: 'Sfumature',
  barbiere_id: 'b1',
  barbiere: 'Andrea',
  persona: 'nessuno',
  consenso_il: null,
  consenso_da: null,
  visibile: true,
  creato_il: '2026-12-12T10:00:00.123456+00:00',
  versione: '2026-12-12T10:00:00.123456+00:00',
  ...altro,
});
const dati = {
  categoriaId: 'c1',
  barbiereId: 'b1',
  persona: 'nessuno' as const,
  visibile: true,
};
const rifiuto = (hint: string): Esito => ({
  data: null,
  error: { code: 'P0001', hint, message: hint },
});
const reteCaduta: Esito = { data: null, error: { message: 'Failed to fetch', code: '' } };

function backend(
  salva: (r: Richiesta) => Esito,
  upload: () => Esito = () => ({ data: {}, error: null }),
) {
  const finto = clientFinto({
    'rpc:salva_lavoro': salva,
    'storage:upload': upload,
    'storage:remove': { data: [], error: null },
  });
  const invio = new InvioFoto(() => finto.client, 'lavori');
  const di = (tabella: string) => finto.chiamate.filter((c) => c.tabella === tabella);
  return {
    ...finto,
    invio,
    caricati: () => di('storage:upload').map((c) => c.argomenti[1]),
    cancellati: () => di('storage:remove').flatMap((c) => c.argomenti[1] as string[]),
    salvati: () => di('rpc:salva_lavoro').map((c) => c.argomenti[0] as Record<string, unknown>),
  };
}

const respiro = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  mockN = 0;
  jest.spyOn(global, 'fetch').mockResolvedValue({
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
  } as unknown as Response);
});
afterEach(() => jest.useRealTimers());

describe('il viaggio della foto', () => {
  it('scelta non vuol dire partita; un’altra foto o l’uscita cancellano il file', async () => {
    const b = backend(() => reteCaduta);
    b.invio.scegli(foto);
    await respiro();
    expect(b.caricati()).toEqual([]);
    expect(await b.invio.arrivata()).toBe(file(1));
    expect(b.invio.stato()).toBe('arrivata');
    b.invio.scegli(foto);
    expect(b.cancellati()).toEqual([file(1)]);
    await b.invio.arrivata();
    b.invio.chiudi();
    expect(b.cancellati()).toEqual([file(1), file(2)]);
  });

  it('uscendo mentre sale, il file si cancella appena arriva', async () => {
    const b = backend(() => reteCaduta);
    b.invio.scegli(foto);
    const arrivo = b.invio.arrivata();
    b.invio.chiudi();
    await arrivo;
    expect(b.cancellati()).toEqual([file(1)]);
  });

  it('la rete cade mentre sale: si dice, e la volta dopo riparte', async () => {
    let volta = 0;
    const b = backend(
      () => ({ data: riga({ file: file(2) }), error: null }),
      () => (++volta === 1 ? reteCaduta : { data: {}, error: null }),
    );
    b.invio.scegli(foto);
    await expect(b.invio.arrivata()).rejects.toBeTruthy();
    expect(b.invio.stato()).toBe('fallito');
    await pubblicaLavoro(b.client, b.invio, foto, dati, 'r1');
    expect(b.caricati()).toHaveLength(2);
    expect(b.cancellati()).toEqual([]);
  });
});

describe('pubblicare', () => {
  it('manda la foto, le misure e il permesso; il file resta anche uscendo', async () => {
    const b = backend(() => ({ data: riga(), error: null }));
    b.invio.scegli(foto);
    const lavoro = await pubblicaLavoro(b.client, b.invio, foto, dati, 'r1');
    b.invio.chiudi();
    expect(lavoro.id).toBe('l1');
    expect(b.salvati()).toEqual([
      {
        lavoro: null,
        file: file(1),
        larghezza: 1080,
        altezza: 1440,
        categoria: 'c1',
        barbiere: 'b1',
        persona: 'nessuno',
        visibile: true,
        richiesta: 'r1',
      },
    ]);
    expect(b.cancellati()).toEqual([]);
  });

  it('risposta persa: si ripete da sola la stessa richiesta con lo stesso file', async () => {
    let volta = 0;
    const b = backend(() => (++volta === 1 ? reteCaduta : { data: riga(), error: null }));
    b.invio.scegli(foto);
    await pubblicaLavoro(b.client, b.invio, foto, dati, 'r1');
    expect(b.salvati().map((s) => [s.richiesta, s.file])).toEqual([
      ['r1', file(1)],
      ['r1', file(1)],
    ]);
    expect(b.caricati()).toHaveLength(1);
  });

  it('esito mai saputo: il file non si cancella, nemmeno uscendo', async () => {
    const b = backend(() => reteCaduta);
    b.invio.scegli(foto);
    await expect(pubblicaLavoro(b.client, b.invio, foto, dati, 'r1')).rejects.toBeTruthy();
    b.invio.chiudi();
    expect(b.cancellati()).toEqual([]);
  });

  it('era già arrivato con altre scelte: si aggiorna quello, non se ne fa un altro', async () => {
    const b = backend((r) =>
      r.valori?.lavoro
        ? { data: riga({ visibile: false, versione: 'v2' }), error: null }
        : { data: riga(), error: null },
    );
    b.invio.scegli(foto);
    const l = await pubblicaLavoro(b.client, b.invio, foto, { ...dati, visibile: false }, 'r1');
    expect(l.versione).toBe('v2');
    expect(b.salvati()[1]).toMatchObject({
      lavoro: 'l1',
      visibile: false,
      versione: '2026-12-12T10:00:00.123456+00:00',
    });
  });

  it('l’aggiornamento dopo la riga si perde: riprovando si finisce, senza un secondo file', async () => {
    let aggiorna: Esito = reteCaduta;
    const b = backend((r) => (r.valori?.lavoro ? aggiorna : { data: riga(), error: null }));
    b.invio.scegli(foto);
    const scelte = { ...dati, visibile: false };
    await expect(pubblicaLavoro(b.client, b.invio, foto, scelte, 'r1')).rejects.toBeTruthy();
    aggiorna = { data: riga({ visibile: false }), error: null };
    await pubblicaLavoro(b.client, b.invio, foto, scelte, 'r1');
    b.invio.chiudi();
    expect(b.caricati()).toHaveLength(1);
    expect(b.cancellati()).toEqual([]);
  });

  it('file scaduto: si rimanda con un nome nuovo, una volta sola', async () => {
    const b = backend((r) =>
      r.valori?.file === file(1)
        ? rifiuto('file_mancante')
        : { data: riga({ file: file(2) }), error: null },
    );
    b.invio.scegli(foto);
    expect((await pubblicaLavoro(b.client, b.invio, foto, dati, 'r1')).file).toBe(file(2));
    expect(b.cancellati()).toEqual([file(1)]);

    const mai = backend(() => rifiuto('file_mancante'));
    mai.invio.scegli(foto);
    await expect(pubblicaLavoro(mai.client, mai.invio, foto, dati, 'r2')).rejects.toBeTruthy();
    expect(mai.salvati()).toHaveLength(2);
  });

  it('rifiuto sicuro dopo che si è usciti: il file si cancella', async () => {
    const b = backend(() => rifiuto('categoria_non_valida'));
    b.invio.scegli(foto);
    const p = pubblicaLavoro(b.client, b.invio, foto, dati, 'r1');
    b.invio.chiudi();
    await expect(p).rejects.toBeTruthy();
    expect(b.cancellati()).toEqual([file(1)]);
  });
});

describe('a modulo chiuso', () => {
  it('una foto preparata dopo l’uscita non parte', async () => {
    const b = backend(() => reteCaduta);
    b.invio.chiudi();
    b.invio.scegli(foto);
    b.invio.parti();
    expect(b.invio.stato()).toBe('fermo');
    await expect(b.invio.arrivata()).rejects.toBeTruthy();
    expect(b.cancellati()).toEqual([]);
  });
});

describe('togliere', () => {
  const tolto = { id: 'l1', file: 'lavori/a.webp', foto: 'lavori/a.webp' };

  it('cancella subito i file detti dal database, riprovando una volta', async () => {
    let volta = 0;
    const { client, chiamate } = clientFinto({
      'rpc:togli_lavoro': { data: { file: ['lavori/a.webp', 'lavori/b.webp'] }, error: null },
      'storage:remove': () => (++volta === 1 ? reteCaduta : { data: [], error: null }),
    });
    expect(await togliLavoro(client, tolto)).toEqual([]);
    const rimossi = chiamate.filter((c) => c.tabella === 'storage:remove');
    expect(rimossi.map((c) => c.argomenti[1])).toEqual([
      ['lavori/a.webp', 'lavori/b.webp'],
      ['lavori/a.webp', 'lavori/b.webp'],
    ]);
  });

  it('se la prima risposta si era persa la seconda è vuota: cancella il file che conosce', async () => {
    const { client, chiamate } = clientFinto({
      'rpc:togli_lavoro': { data: { file: [] }, error: null },
      'storage:remove': { data: [], error: null },
    });
    expect(await togliLavoro(client, tolto)).toEqual([]);
    expect(chiamate[1]?.argomenti[1]).toEqual(['lavori/a.webp']);
  });

  it('se i file non si cancellano dice quali restano', async () => {
    const { client } = clientFinto({
      'rpc:togli_lavoro': { data: { file: ['lavori/a.webp'] }, error: null },
      'storage:remove': reteCaduta,
    });
    expect(await togliLavoro(client, tolto)).toEqual(['lavori/a.webp']);
  });
});

describe('leggere', () => {
  it('salta le righe rovinate, tiene i microsecondi, cancella solo gli orfani della sua cartella', async () => {
    const { client, chiamate } = clientFinto({
      'rpc:salone_lavori': {
        data: {
          lavori: [
            riga(),
            null,
            'x',
            riga({ id: 'l2', file: null }),
            riga({ id: 'l3', altezza: 0 }),
          ],
          dopo: { creato_il: 'x', id: 'l1' },
          totale: 40,
          orfani: ['lavori/vecchio.webp', 'barbieri/luigi.webp', 7],
        },
        error: null,
      },
      'storage:remove': { data: [], error: null },
    });
    const p = await leggiLavori(client, null);
    expect(p.lavori.map((l) => [l.id, l.versione])).toEqual([
      ['l1', '2026-12-12T10:00:00.123456+00:00'],
    ]);
    expect(p.dopo).toEqual({ creato_il: 'x', id: 'l1' });
    expect(chiamate.find((c) => c.tabella === 'storage:remove')?.argomenti[1]).toEqual([
      'lavori/vecchio.webp',
    ]);
  });

  it('risposta illeggibile: errore, non un elenco vuoto', async () => {
    const { client } = clientFinto({ 'rpc:salone_lavori': { data: null, error: null } });
    await expect(leggiLavori(client, null)).rejects.toThrow();
  });

  it('categorie rovinate saltate', async () => {
    const { client } = clientFinto({
      'rpc:salone_categorie': {
        data: { lavori: [{ id: 'c1', nome: 'Barba', attiva: true, versione: 'v', usata: 2 }, {}] },
        error: null,
      },
    });
    expect(await leggiCategorie(client)).toEqual({
      lavori: [{ id: 'c1', nome: 'Barba', attiva: true, versione: 'v', usata: 2 }],
      vetrina: [],
    });
  });
});

describe('cache e testi', () => {
  const lavoro = (id: string, altro: Partial<LavoroSalone> = {}): LavoroSalone => ({
    id,
    file: 'lavori/a.webp',
    foto: 'lavori/a.webp',
    larghezza: 1,
    altezza: 1,
    categoriaId: 'c1',
    categoria: 'Barba',
    barbiereId: null,
    barbiere: null,
    persona: 'nessuno',
    consensoIl: null,
    consensoDa: null,
    visibile: true,
    creatoIl: '2026-12-12T23:30:00Z',
    versione: 'v1',
    ...altro,
  });
  const pagine = {
    pageParams: [null, null],
    pages: [
      { lavori: [lavoro('a'), lavoro('b')], dopo: 1, totale: 3 },
      { lavori: [lavoro('b'), lavoro('c')], dopo: null, totale: 3 },
    ],
  };

  it('nuovo in cima, cambiato al suo posto, tolto ovunque; i doppi contano una volta', () => {
    expect(unisciLavori(pagine.pages).map((l) => l.id)).toEqual(['a', 'b', 'c']);
    const piu = conLavoro(pagine, lavoro('z'));
    expect(unisciLavori(piu.pages).map((l) => l.id)).toEqual(['z', 'a', 'b', 'c']);
    expect(piu.pages[0]?.totale).toBe(4);
    const cambiato = conLavoro(pagine, lavoro('c', { visibile: false }));
    expect(unisciLavori(cambiato.pages)[2]).toMatchObject({ id: 'c', visibile: false });
    expect(cambiato.pages[0]?.totale).toBe(3);
    const meno = senzaLavoro(pagine, 'b');
    expect(unisciLavori(meno.pages).map((l) => l.id)).toEqual(['a', 'c']);
    expect(meno.pages[0]?.totale).toBe(2);
    expect(senzaLavoro(pagine, 'mai')).toBe(pagine);
  });

  it('la data è quella del salone; il permesso dice chi e quando', () => {
    expect(descrizioneLavoro(lavoro('a', { visibile: false }), 'Europe/Rome')).toBe(
      'Barba, 13 dicembre 2026, nascosto',
    );
    expect(descrizioneLavoro(lavoro('a', { barbiere: 'Andrea' }), null)).toBe('Barba, Andrea');
    const si = lavoro('a', { persona: 'consenso', consensoIl: '2026-12-12T10:00:00Z' });
    expect(testoPermesso(si, 'Europe/Rome')).toBe('Permesso segnato il 12 dicembre 2026.');
    expect(testoPermesso({ ...si, consensoDa: 'Luigi' }, 'Europe/Rome')).toMatch(/ da Luigi\.$/);
    expect(testoPermesso(lavoro('a'), 'Europe/Rome')).toBeNull();
  });

  it('ogni errore ha il suo posto; quello sconosciuto non promette niente', () => {
    expect(erroreContenuto({ code: 'P0001', hint: 'permesso_mancante' })).toMatchObject({
      campo: 'permesso',
    });
    expect(erroreContenuto({ code: 'P0001', hint: 'contenuto_cambiato' }).azione).toBe('ricarica');
    expect(erroreContenuto({ code: '42501' }).azione).toBe('avviso');
    expect(erroreContenuto({ message: 'Failed to fetch' }).azione).toBe('incerto');
  });
});
