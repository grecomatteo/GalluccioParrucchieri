// Le letture di "I nostri lavori", il posto delle foto nella griglia e i testi.
import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import type { ClientSupabase } from '@/lib/supabase';
import {
  descrizioneFoto,
  disponiInColonne,
  giornoInFrase,
  leggiLavoriPubblici,
  leggiLavoro,
  testoPrenotaCon,
  unisciPagine,
  type Lavoro,
} from '@/lib/salone/lavori';
import { vociFiltro } from '@/lib/salone/righe';

const riga = (altro: Record<string, unknown> = {}) => ({
  id: 'l1',
  tipo: 'foto',
  file: 'lavori/a.webp',
  copertina: null,
  larghezza: 1080,
  altezza: 1440,
  categoria: 'Sfumature',
  barbiere_id: 'b1',
  barbiere: 'Andrea',
  creato_il: '2026-12-12T10:00:00+00:00',
  ...altro,
});
const client = (data: unknown, error: unknown = null, chiave = 'rpc:elenco_lavori') =>
  clientFinto({ [chiave]: { data, error } });
const nessuno = { categoria: null, barbiere: null };

describe('elenco', () => {
  it('legge lavori, filtri e da dove continuare', async () => {
    const { client: c, chiamate } = client({
      lavori: [riga()],
      dopo: { t: 'x' },
      categorie: [{ id: 'c1', nome: 'Sfumature' }],
      barbieri: [{ id: 'b1', nome: 'Andrea' }],
    });
    const pagina = await leggiLavoriPubblici(c, { categoria: 'c1', barbiere: null }, { t: 'y' });
    expect(pagina.lavori).toEqual([
      {
        id: 'l1',
        foto: 'lavori/a.webp',
        larghezza: 1080,
        altezza: 1440,
        categoria: 'Sfumature',
        barbiere: { id: 'b1', nome: 'Andrea' },
        creatoIl: '2026-12-12T10:00:00+00:00',
      },
    ]);
    expect(pagina.dopo).toEqual({ t: 'x' });
    expect(pagina.categorie).toEqual([{ id: 'c1', nome: 'Sfumature' }]);
    // Un filtro spento non si manda: il database userebbe un valore vuoto.
    expect(JSON.stringify(chiamate)).toContain('"categoria":"c1"');
    expect(JSON.stringify(chiamate)).not.toContain('"barbiere"');
  });

  it('salta le righe rovinate e mostra un video con la copertina', async () => {
    const { client: c } = client({
      lavori: [
        riga({ id: 'v', tipo: 'video', file: 'lavori/v.mp4', copertina: 'lavori/v.jpg' }),
        riga({ id: 'senza-misure', larghezza: 0 }),
        riga({ id: 'senza-foto', file: null }),
        riga({ id: 'nan', altezza: Number.NaN }),
        riga({ id: 'senza-nome', barbiere: null }),
        null,
        'rotta',
      ],
      dopo: null,
      categorie: null,
      barbieri: null,
    });
    const { lavori, categorie } = await leggiLavoriPubblici(c, nessuno, null);
    expect(lavori.map((l) => l.id)).toEqual(['v', 'senza-nome']);
    expect(lavori[0]?.foto).toBe('lavori/v.jpg');
    expect(lavori[1]?.barbiere).toBeNull();
    expect(categorie).toEqual([]);
  });

  it.each([null, [], { lavori: 'no' }])('una risposta illeggibile è un errore: %j', async (r) => {
    await expect(leggiLavoriPubblici(client(r).client, nessuno, null)).rejects.toThrow();
  });

  it('un errore del database arriva a chi legge', async () => {
    const { client: c } = client(null, new Error('rotto'));
    await expect(leggiLavoriPubblici(c, nessuno, null)).rejects.toThrow('rotto');
  });

  it('un lavoro arrivato in due pagine conta una volta, nel posto di prima', () => {
    const l = (id: string) => ({ id }) as Lavoro;
    const pagina = (lavori: Lavoro[]) => ({ lavori, dopo: null, categorie: [], barbieri: [] });
    expect(
      unisciPagine([pagina([l('a'), l('b')]), pagina([l('b'), l('c')])]).map((x) => x.id),
    ).toEqual(['a', 'b', 'c']);
  });

  it('i filtri senza nome o id si saltano', () => {
    expect(vociFiltro([{ id: 'a', nome: 'A' }, { id: 'b' }, null, 3])).toEqual([
      { id: 'a', nome: 'A' },
    ]);
  });
});

describe('un lavoro solo', () => {
  const singolo = (altro: Record<string, unknown> = {}) => ({
    id: 'l1',
    file: 'lavori/a.webp',
    copertina: null,
    larghezza: 900,
    altezza: 900,
    creato_il: '2026-12-12T10:00:00+00:00',
    categoria_id: 'c2',
    barbieri: { id: 'b1', nome: 'Andrea', attivo: true },
    ...altro,
  });
  const leggi = (data: unknown) =>
    leggiLavoro(
      clientFinto({
        lavori: { data, error: null },
        categorie: { data: [{ id: 'c2', nome: 'Barba' }], error: null },
      }).client as ClientSupabase,
      'l1',
    );

  it('porta tipo e barbiere', async () => {
    expect(await leggi(singolo())).toMatchObject({
      categoria: 'Barba',
      barbiere: { id: 'b1', nome: 'Andrea' },
    });
  });

  it('chi non lavora più in salone non si nomina', async () => {
    const senza = await leggi(singolo({ barbieri: { id: 'b1', nome: 'Andrea', attivo: false } }));
    expect(senza?.barbiere).toBeNull();
    expect((await leggi(singolo({ barbieri: null })))?.barbiere).toBeNull();
  });

  it('tolto o nascosto: null', async () => {
    expect(await leggi(null)).toBeNull();
  });
});

describe('griglia sfalsata', () => {
  const foto = (larghezza: number, altezza: number) => ({ larghezza, altezza });
  const misure = { colonne: 2, larghezza: 208, spazio: 8 };

  it('la foto va nella colonna più corta', () => {
    const { posti, altezza } = disponiInColonne(
      [foto(1, 1), foto(3, 4), foto(1, 1), foto(1, 1)],
      misure,
    );
    expect(posti.map((p) => p.colonna)).toEqual([0, 1, 0, 1]);
    expect(posti[1]).toEqual({ colonna: 1, x: 108, y: 0, larghezza: 100, altezza: 133 });
    expect(posti[2]?.y).toBe(108);
    expect(altezza).toBe(241);
  });

  it('una pagina in più non sposta le foto già messe, e niente si sovrappone', () => {
    const tante = Array.from({ length: 60 }, (_, n) => foto(800 + ((n * 137) % 900), 1000));
    const prime = disponiInColonne(tante.slice(0, 24), { ...misure, colonne: 3 }).posti;
    const tutte = disponiInColonne(tante, { ...misure, colonne: 3 }).posti;
    expect(tutte.slice(0, 24)).toEqual(prime);
    for (const colonna of [0, 1, 2]) {
      const sue = tutte.filter((p) => p.colonna === colonna);
      sue.slice(1).forEach((p, n) => {
        const sopra = sue[n]!;
        expect(p.y).toBe(sopra.y + sopra.altezza + 8);
      });
    }
  });

  it('strisce e panorami si tagliano, senza foto è alta zero', () => {
    const { posti } = disponiInColonne([foto(100, 5000), foto(5000, 100)], misure);
    expect(posti.map((p) => p.altezza)).toEqual([150, 67]);
    expect(disponiInColonne([], misure)).toEqual({ posti: [], altezza: 0 });
  });

  it('con misure impossibili non esce mai un numero rotto', () => {
    const { posti } = disponiInColonne([foto(1, 1)], { colonne: 0, larghezza: -5, spazio: 8 });
    expect(posti[0]).toEqual({ colonna: 0, x: 0, y: 0, larghezza: 0, altezza: 0 });
  });
});

describe('testi', () => {
  const lavoro = {
    categoria: 'Sfumature',
    barbiere: { id: 'b', nome: 'Andrea' },
    creatoIl: '2026-12-11T23:30:00Z',
  } as Lavoro;

  it('la descrizione dice tipo, barbiere e giorno nel fuso del salone', () => {
    expect(descrizioneFoto(lavoro, 'Europe/Rome')).toBe('Sfumature, Andrea, 12 dicembre 2026');
    expect(descrizioneFoto({ ...lavoro, barbiere: null }, null)).toBe('Sfumature');
    expect(giornoInFrase('rotta', 'Europe/Rome')).toBeNull();
  });

  it('"Prenota con" solo se si sa con chi', () => {
    expect(testoPrenotaCon('Andrea')).toBe('Prenota con Andrea');
    expect(testoPrenotaCon(null)).toBe('Prenota un taglio');
  });
});
