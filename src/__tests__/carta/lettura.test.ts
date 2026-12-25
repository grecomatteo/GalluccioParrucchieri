import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import {
  contaTimbri,
  fraseCarta,
  frasePiena,
  leggiCarta,
  leggiMiaCarta,
  leggiRegoleCarta,
  loSconto,
  quandoTaglio,
  rigaConfermaCarta,
  scontoMostrato,
  timbriMostrati,
  timbriNuovi,
  scontoAppenaUsato,
  type Carta,
} from '@/lib/carta';
import { leggiVisti, scriviVisti } from '@/lib/carta/visti';

const testo = 'su un prodotto a scelta tra quelli in salone';
const json = (p: Record<string, unknown> = {}) => ({
  numero: 482,
  timbri: 8,
  timbri_totali: 10,
  sconto_percento: 20,
  premio_testo: testo,
  premi_pronti: [],
  ultimo_uso: null,
  timbri_ricevuti: 28,
  adesso: '2026-12-09T10:00:00Z',
  ...p,
});
const pronto = (p: Record<string, unknown> = {}) => ({
  id: 'p1',
  sconto_percento: 15,
  testo: 'su uno shampoo',
  pronto_il: '2026-12-01T18:00:00Z',
  ...p,
});
const carta = (p: Record<string, unknown> = {}) => leggiCarta(json(p)) as Carta;

describe('leggere la carta', () => {
  it('prende numero, timbri, sconto e timbri ricevuti in tutto', () => {
    expect(carta()).toEqual({
      numero: 482,
      timbri: 8,
      totale: 10,
      sconto: { sconto: 20, testo },
      pronti: [],
      ricevuti: 28,
      ultimoUso: null,
    });
  });

  it('dice se tra due letture lo sconto è stato usato, non se è stato tolto', () => {
    const uso = { usato_il: '2026-12-09T10:00:00Z', sconto_percento: 15 };
    const prima = carta({ premi_pronti: [pronto(), pronto({ id: 'p2' })] });
    const resta = { premi_pronti: [pronto({ id: 'p2' })] };
    expect(scontoAppenaUsato(prima, carta({ ...resta, ultimo_uso: uso }))).toBe(true);
    expect(scontoAppenaUsato(prima, carta(resta))).toBe(false);
    expect(scontoAppenaUsato(prima, prima)).toBe(false);
    // Un uso di mesi fa non c'entra con lo sconto tolto adesso.
    const conUso = carta({ premi_pronti: [pronto()], ultimo_uso: uso });
    expect(scontoAppenaUsato(conUso, carta({ ultimo_uso: uso }))).toBe(false);
    expect(scontoAppenaUsato(carta(), carta({ ultimo_uso: uso }))).toBe(false);
  });

  it.each([
    ['niente', null],
    ['un elenco', [json()]],
    ['timbri negativi', json({ timbri: -1 })],
    ['timbri a metà', json({ timbri: 2.5 })],
    ['timbri come testo', json({ timbri: '8' })],
    ['zero timbri per lo sconto', json({ timbri_totali: 0 })],
    ['sconto oltre il 100%', json({ sconto_percento: 120 })],
    ['sconto senza testo', json({ premio_testo: '  ' })],
    ['numero mancante', json({ numero: null })],
    ['sconti pronti mancanti', json({ premi_pronti: undefined })],
    ['uno sconto pronto rovinato', json({ premi_pronti: [pronto(), pronto({ testo: null })] })],
  ])('%s: la carta non si legge, mai con numeri inventati', (_, valore) => {
    expect(leggiCarta(valore)).toBeNull();
  });

  it('una carta illeggibile è un errore, come un rifiuto del server', async () => {
    const rotta = clientFinto({ 'rpc:mia_carta': { data: { numero: 1 }, error: null } });
    await expect(leggiMiaCarta(rotta.client)).rejects.toThrow('carta illeggibile');
    const rifiuto = { code: '42501' };
    const chiusa = clientFinto({ 'rpc:mia_carta': { data: null, error: rifiuto } });
    await expect(leggiMiaCarta(chiusa.client)).rejects.toBe(rifiuto);
  });

  it('con uno sconto pronto la carta è piena e vale lo sconto promesso allora', () => {
    const piena = carta({ timbri: 0, premi_pronti: [pronto()] });
    expect(timbriMostrati(piena)).toBe(10);
    expect(scontoMostrato(piena)).toMatchObject({ sconto: 15, testo: 'su uno shampoo' });
    expect(timbriMostrati(carta())).toBe(8);
  });

  it('le regole per i termini arrivano dalle impostazioni; rovinate sono un errore', async () => {
    const riga = { carta_timbri: 8, carta_sconto_percento: 11, carta_premio_testo: testo };
    const buone = clientFinto({ impostazioni_salone: { data: riga, error: null } });
    expect(await leggiRegoleCarta(buone.client)).toEqual({
      totale: 8,
      sconto: { sconto: 11, testo },
    });
    const vuote = clientFinto({ impostazioni_salone: { data: null, error: null } });
    await expect(leggiRegoleCarta(vuote.client)).rejects.toThrow('regole illeggibili');
  });
});

describe('timbri nuovi dall’ultima visita', () => {
  it('sono la differenza tra ricevuti e visti, mai più di quelli sulla carta', () => {
    expect(timbriNuovi(carta(), 26)).toBe(2);
    expect(timbriNuovi(carta(), 28)).toBe(0);
    expect(timbriNuovi(carta({ timbri: 1 }), 20)).toBe(1);
  });

  it('la carta che si riempie dall’ultima visita: il timbro batte lo stesso', () => {
    const piena = carta({ timbri: 0, timbri_ricevuti: 30, premi_pronti: [pronto()] });
    expect(timbriNuovi(piena, 29)).toBe(1);
  });

  it('prima visita o timbri tolti dal salone: nessuno', () => {
    expect(timbriNuovi(carta(), null)).toBe(0);
    expect(timbriNuovi(carta(), 40)).toBe(0);
  });

  it('il numero salvato vale solo per il suo account e solo se è intero', () => {
    expect(leggiVisti(scriviVisti('u1', 28), 'u1')).toBe(28);
    expect(leggiVisti(scriviVisti('u1', 28), 'u2')).toBeNull();
    for (const rotto of [null, '', '{', 'null', '28', '{"utente":"u1","ricevuti":"28"}']) {
      expect(leggiVisti(rotto, 'u1')).toBeNull();
    }
  });
});

describe('le frasi', () => {
  it('dicono quanto manca, al singolare e al plurale', () => {
    expect(fraseCarta(carta())).toBe(`Ancora 2 timbri e hai il 20% di sconto ${testo}.`);
    expect(fraseCarta(carta({ timbri: 9 }))).toMatch(/^Ancora 1 timbro e hai/);
    expect(fraseCarta(carta({ timbri: 0 }))).toMatch(/^Ancora 10 timbri e hai/);
    expect(rigaConfermaCarta(carta({ timbri: 9 }))).toBe('Ancora 1 timbro allo sconto.');
    expect(rigaConfermaCarta(carta())).toBe('Ancora 2 timbri allo sconto.');
    expect(contaTimbri(1)).toBe('1 timbro');
  });

  it('a carta piena dicono lo sconto pronto, anche due', () => {
    const uno = carta({ timbri: 0, premi_pronti: [pronto()] });
    expect(fraseCarta(uno)).toBe('Hai il 15% di sconto su uno shampoo. Usalo in salone.');
    expect(rigaConfermaCarta(uno)).toBe('Hai uno sconto pronto: usalo in salone.');
    expect(frasePiena(uno)).toMatch(/Finché non usi lo sconto, i nuovi tagli non danno timbri\.$/);
    const due = carta({ timbri: 0, premi_pronti: [pronto(), pronto({ id: 'p2' })] });
    expect(fraseCarta(due)).toBe(
      'Hai 2 sconti pronti. Il primo è il 15% di sconto su uno shampoo.',
    );
    expect(frasePiena(due)).toMatch(/Finché non usi gli sconti/);
  });

  it('"l’8%" e "l’11%", ma "il 18%"', () => {
    expect([8, 11, 18, 20].map((n) => loSconto({ sconto: n, testo: 'su tutto' }))).toEqual([
      'l’8% di sconto su tutto.',
      'l’11% di sconto su tutto.',
      'il 18% di sconto su tutto.',
      'il 20% di sconto su tutto.',
    ]);
  });

  it('il giorno del taglio è quello del salone, con l’anno solo se è un altro', () => {
    const adesso = new Date('2026-12-09T10:00:00Z');
    const giorno = (iso: string) =>
      quandoTaglio(new Date(iso), 'Europe/Rome', adesso).replaceAll('\u00a0', ' ');
    expect(giorno('2026-11-19T10:00:00Z')).toBe('Gio 19 nov');
    // A Roma è già il primo gennaio 2026.
    expect(giorno('2025-12-31T23:30:00Z')).toBe('Gio 1 gen');
    expect(giorno('2025-12-31T10:00:00Z')).toBe('Mer 31 dic 2025');
  });
});
