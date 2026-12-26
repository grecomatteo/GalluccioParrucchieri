// I prodotti della vetrina senza schermata: prezzo al litro e al chilo, quantità scritta a mano,
// il file della foto (nuova, cambiata, risposta persa), righe rovinate, cache.
import { clientFinto, type Esito, type Richiesta } from '@/aiuti-test/client-supabase-finto';
import {
  conProdotto,
  descrizioneProdotto,
  erroreContenuto,
  InvioFoto,
  leggiQuantita,
  leggiVetrina,
  mandaProdotto,
  togliProdotto,
  type FotoScelta,
  type ProdottoSalone,
} from '@/lib/gestionale';
import { prezzoPerUnita, testoQuantita } from '@/lib/salone/vetrina';

let mockN = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: () => `0000000${++mockN}-0000-4000-8000-000000000000`,
}));

const foto: FotoScelta = {
  uri: 'file:///cera.webp',
  formato: 'webp',
  larghezza: 900,
  altezza: 900,
};
const file = (n: number) => `prodotti/0000000${n}000040008000000000000000.webp`;
const riga = (altro: Record<string, unknown> = {}) => ({
  id: 'p1',
  foto: file(1),
  larghezza: 900,
  altezza: 900,
  nome: 'Cera opaca',
  descrizione: 'Tenuta forte',
  prezzo_centesimi: 1400,
  quantita: 100,
  unita: 'ml',
  categoria_id: 'r1',
  categoria: 'Capelli',
  visibile: true,
  ordine: 1,
  versione: 'v1',
  ...altro,
});
const dati = {
  nome: 'Cera opaca',
  descrizione: 'Tenuta forte',
  prezzoCentesimi: 1400,
  quantita: 100,
  unita: 'ml' as const,
  categoriaId: 'r1',
  visibile: true,
};
const gia: ProdottoSalone = {
  id: 'p1',
  foto: 'prodotti/vecchia.webp',
  larghezza: 900,
  altezza: 900,
  categoria: 'Capelli',
  versione: 'v1',
  ...dati,
};
const ok = (altro: Record<string, unknown> = {}): Esito => ({
  data: { ...riga(altro), file_da_togliere: altro.file_da_togliere ?? null },
  error: null,
});
const rifiuto = (hint: string): Esito => ({
  data: null,
  error: { code: 'P0001', hint, message: hint },
});
const reteCaduta: Esito = { data: null, error: { message: 'Failed to fetch', code: '' } };

function backend(salva: (r: Richiesta) => Esito, altre: Record<string, Esito> = {}) {
  const finto = clientFinto({
    'rpc:salva_prodotto': salva,
    'storage:upload': { data: {}, error: null },
    'storage:remove': { data: [], error: null },
    ...altre,
  });
  const invio = new InvioFoto(() => finto.client, 'prodotti');
  invio.scegli(foto);
  const di = (tabella: string) => finto.chiamate.filter((c) => c.tabella === tabella);
  return {
    ...finto,
    nuova: { invio, foto, richiesta: 'q1' },
    invio,
    caricati: () => di('storage:upload').map((c) => c.argomenti[1]),
    cancellati: () => di('storage:remove').flatMap((c) => c.argomenti[1] as string[]),
    salvati: () => di('rpc:salva_prodotto').map((c) => c.argomenti[0] as Record<string, unknown>),
  };
}

beforeEach(() => {
  mockN = 0;
  jest.spyOn(global, 'fetch').mockResolvedValue({
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
  } as unknown as Response);
});
afterEach(() => jest.useRealTimers());

/** Le riprove automatiche aspettano: qui il tempo passa subito. */
async function conTempo<T>(promessa: Promise<T>): Promise<T | { errore: unknown }> {
  const esito = promessa.catch((errore: unknown) => ({ errore }));
  await jest.advanceTimersByTimeAsync(30_000);
  return esito;
}

describe('prezzo per unità e quantità', () => {
  const s = (t: string | null) => t?.replace(/\u00a0/g, ' ') ?? null;

  it('al litro e al chilo, mai a pezzo o con numeri senza senso', () => {
    expect(s(prezzoPerUnita(1400, 100, 'ml'))).toBe('140 €/l');
    expect(s(prezzoPerUnita(990, 75, 'g'))).toBe('132 €/kg');
    expect(s(prezzoPerUnita(1250, 150, 'ml'))).toBe('83,33 €/l');
    expect(s(prezzoPerUnita(99999, 0.01, 'g'))).toBe('99.999.000 €/kg');
    expect(prezzoPerUnita(500, null, 'pezzo')).toBeNull();
    for (const strana of [0, -5, NaN, null]) expect(prezzoPerUnita(1400, strana, 'ml')).toBeNull();
    expect(prezzoPerUnita(0, 100, 'ml')).toBeNull();
  });

  it('la quantità come si scrive a mano', () => {
    const casi: [string, number | null][] = [
      ['100', 100],
      ['75,5', 75.5],
      ['75.5', 75.5],
      [' 1.000 ', 1000],
      ['1.250,5', 1250.5],
      ['99999,99', 99999.99],
      ['100000', null],
      ['0', null],
      ['0,00', null],
      ['-5', null],
      ['1,234', null],
      ['100 ml', null],
      ['1e3', null],
      ['', null],
    ];
    for (const [scritto, atteso] of casi)
      expect([scritto, leggiQuantita(scritto)]).toEqual([scritto, atteso]);
    expect(s(testoQuantita(75.5, 'g'))).toBe('75,5 g');
    expect(testoQuantita(null, 'pezzo')).toBeNull();
  });
});

describe('leggere', () => {
  it('salta le righe rovinate e cancella gli orfani, solo quelli dei prodotti', async () => {
    const b = backend(() => reteCaduta, {
      'rpc:salone_vetrina': {
        data: {
          prodotti: [riga(), riga({ id: 'x', unita: 'litri' }), riga({ foto: null }), null, 3],
          orfani: [file(9), 'lavori/a.webp', 7],
        },
        error: null,
      },
    });
    const prodotti = await leggiVetrina(b.client);
    expect(prodotti.map((p) => p.id)).toEqual(['p1']);
    expect(b.cancellati()).toEqual([file(9)]);
    expect(descrizioneProdotto({ ...prodotti[0]!, visibile: false }).replace(/\u00a0/g, ' ')).toBe(
      'Cera opaca, 14 €, Capelli, nascosto',
    );
  });

  it('una risposta senza elenco è un errore, non una vetrina vuota', async () => {
    const b = backend(() => reteCaduta, { 'rpc:salone_vetrina': { data: {}, error: null } });
    await expect(leggiVetrina(b.client)).rejects.toThrow('illeggibile');
  });
});

describe('prodotto nuovo', () => {
  it('risposta persa: stessa richiesta e stesso file, poi si aggiorna quello che è cambiato', async () => {
    jest.useFakeTimers();
    let volta = 0;
    const b = backend((r) => {
      volta += 1;
      if (volta <= 3) return reteCaduta;
      return r.valori?.prodotto ? ok({ nome: 'Cera lucida', versione: 'v2' }) : ok();
    });
    await conTempo(mandaProdotto(b.client, dati, null, b.nuova));
    b.invio.chiudi();
    expect(b.cancellati()).toEqual([]);
    b.invio.apri();
    const salvato = await conTempo(
      mandaProdotto(b.client, { ...dati, nome: ' Cera  lucida' }, null, b.nuova),
    );
    expect(salvato).toMatchObject({ nome: 'Cera lucida', versione: 'v2' });
    expect(b.caricati()).toHaveLength(1);
    expect(b.salvati().map((s) => s.richiesta)).toEqual(['q1', 'q1', 'q1', 'q1', undefined]);
    expect(b.salvati()[4]).toMatchObject({ prodotto: 'p1', versione: 'v1', foto: file(1) });
  });

  it('spazi in più nel nome: il server li toglie e non serve un secondo salvataggio', async () => {
    const b = backend(() => ok());
    await mandaProdotto(b.client, { ...dati, nome: '  Cera   opaca ' }, null, b.nuova);
    expect(b.salvati()).toHaveLength(1);
  });

  it('rifiutato: il file resta finché si corregge e si cancella uscendo', async () => {
    const b = backend(() => rifiuto('prezzo_non_valido'));
    await expect(mandaProdotto(b.client, dati, null, b.nuova)).rejects.toBeTruthy();
    expect(b.cancellati()).toEqual([]);
    b.invio.chiudi();
    expect(b.cancellati()).toEqual([file(1)]);
  });

  it('file scaduto: si rimanda da solo con un altro nome', async () => {
    let volta = 0;
    const b = backend(() => (++volta === 1 ? rifiuto('file_mancante') : ok({ foto: file(2) })));
    await mandaProdotto(b.client, dati, null, b.nuova);
    expect(b.caricati()).toEqual([file(1), file(2)]);
  });
});

describe('prodotto cambiato', () => {
  it('senza toccare la foto: niente caricamenti, con la versione letta', async () => {
    const b = backend(() => ok());
    await mandaProdotto(b.client, { ...dati, quantita: null, unita: 'pezzo' }, gia, null);
    expect(b.caricati()).toEqual([]);
    expect(b.salvati()[0]).toMatchObject({
      prodotto: 'p1',
      foto: 'prodotti/vecchia.webp',
      quantita: null,
      unita: 'pezzo',
      versione: 'v1',
    });
    expect(b.salvati()[0]).not.toHaveProperty('richiesta');
  });

  it('un’altra foto: la vecchia si cancella dopo la riga', async () => {
    const b = backend(() => ok({ file_da_togliere: 'prodotti/vecchia.webp' }));
    await mandaProdotto(b.client, dati, gia, b.nuova);
    b.invio.chiudi();
    expect(b.cancellati()).toEqual(['prodotti/vecchia.webp']);
  });

  it('risposta persa con un’altra foto: quel file non si cancella più, nemmeno dopo un rifiuto', async () => {
    let volta = 0;
    const b = backend(() => (++volta === 1 ? reteCaduta : rifiuto('nome_non_valido')));
    await expect(mandaProdotto(b.client, dati, gia, b.nuova)).rejects.toBeTruthy();
    // La riga potrebbe indicarlo già: cancellarlo lascerebbe un prodotto senza foto.
    await expect(mandaProdotto(b.client, dati, gia, b.nuova)).rejects.toBeTruthy();
    b.invio.chiudi();
    expect(b.cancellati()).toEqual([]);
    expect(b.salvati()).toHaveLength(2);
    expect(b.caricati()).toHaveLength(1);
  });

  it('una modifica con la risposta persa non si ripete da sola', async () => {
    const b = backend(() => reteCaduta);
    await expect(mandaProdotto(b.client, dati, gia, null)).rejects.toBeTruthy();
    expect(b.salvati()).toHaveLength(1);
  });
});

it('tolto: il suo file si cancella, anche se la prima risposta si era persa', async () => {
  const risposta: Esito = { data: { file: [file(1)] }, error: null };
  const b = backend(() => reteCaduta, { 'rpc:togli_prodotto': risposta });
  const tolto = { id: 'p1', foto: file(1) };
  await togliProdotto(b.client, tolto);
  expect(b.cancellati()).toEqual([file(1)]);
  risposta.data = { file: [] };
  await togliProdotto(b.client, tolto);
  expect(b.cancellati()).toEqual([file(1), file(1)]);
});

it('in cache: uno nuovo va in fondo, uno cambiato resta al suo posto', () => {
  const altro = { ...gia, id: 'p2' };
  expect(conProdotto([gia], altro).map((p) => p.id)).toEqual(['p1', 'p2']);
  expect(conProdotto([gia, altro], { ...gia, nome: 'X' }).map((p) => p.nome)).toEqual([
    'X',
    'Cera opaca',
  ]);
});

it('ogni rifiuto dei prodotti va sotto il suo campo', () => {
  const errore = (hint: string) => erroreContenuto({ code: 'P0001', hint });
  expect(errore('prezzo_non_valido')).toMatchObject({ azione: 'campo', campo: 'prezzo' });
  expect(errore('quantita_non_valida')).toMatchObject({ azione: 'campo', campo: 'quantita' });
  expect(errore('descrizione_non_valida')).toMatchObject({ azione: 'campo', campo: 'descrizione' });
  expect(errore('troppi_prodotti').azione).toBe('avviso');
});
