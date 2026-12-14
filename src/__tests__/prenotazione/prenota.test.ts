import { prenota, prenotaConChiunque } from '@/lib/prenotazione';

import { clientFinto, type Richiesta } from '@/aiuti-test/client-supabase-finto';

const inizio = new Date('2026-12-15T08:00:00Z');
const preso = {
  code: '23P01',
  message: 'conflicting key value violates exclusion constraint "niente_sovrapposizioni"',
};
const mio = {
  code: '23P01',
  message: 'conflicting key value violates exclusion constraint "niente_sovrapposizioni_cliente"',
};

describe('prenota', () => {
  it('manda barbiere, servizio e solo l’inizio, mai il prezzo', async () => {
    let valori: Richiesta['valori'];
    const { client } = clientFinto({
      appuntamenti: (r) => {
        valori = r.valori;
        return { data: { id: 'a1' }, error: null };
      },
    });
    expect(await prenota(client, { servizio: 's1', barbiere: 'b1', inizio })).toBe('a1');
    expect(valori).toEqual({
      barbiere_id: 'b1',
      servizio_id: 's1',
      periodo: '[2026-12-15T08:00:00.000Z,)',
    });
  });

  it('un rifiuto del server arriva alla schermata', async () => {
    const { client } = clientFinto({ appuntamenti: { data: null, error: preso } });
    await expect(prenota(client, { servizio: 's1', barbiere: 'b1', inizio })).rejects.toBe(preso);
  });
});

describe('prenota con "Chiunque"', () => {
  function clientCon(esiti: Record<string, unknown>) {
    const provati: string[] = [];
    const { client } = clientFinto({
      appuntamenti: (r) => {
        const barbiere = String(r.valori?.barbiere_id);
        provati.push(barbiere);
        const errore = esiti[barbiere];
        return errore
          ? { data: null, error: errore }
          : { data: { id: `a-${barbiere}` }, error: null };
      },
    });
    return { client, provati };
  }

  it('se il primo barbiere viene preso, prova il successivo', async () => {
    const { client, provati } = clientCon({ b1: preso });
    const esito = await prenotaConChiunque(client, {
      servizio: 's',
      inizio,
      barbieri: ['b1', 'b2'],
    });
    expect(esito).toEqual({ id: 'a-b2', barbiere: 'b2' });
    expect(provati).toEqual(['b1', 'b2']);
  });

  it('con lascia_buco (0040) prova il successivo: con lui resterebbe un buco, con l’altro no', async () => {
    const buco = {
      code: 'P0001',
      hint: 'lascia_buco',
      message: 'Questo orario non è più disponibile',
    };
    const { client, provati } = clientCon({ b1: buco });
    const esito = await prenotaConChiunque(client, {
      servizio: 's',
      inizio,
      barbieri: ['b1', 'b2'],
    });
    expect(esito).toEqual({ id: 'a-b2', barbiere: 'b2' });
    expect(provati).toEqual(['b1', 'b2']);
  });

  it('con il 23P01 del cliente si ferma subito', async () => {
    const { client, provati } = clientCon({ b1: mio });
    await expect(
      prenotaConChiunque(client, { servizio: 's', inizio, barbieri: ['b1', 'b2'] }),
    ).rejects.toBe(mio);
    expect(provati).toEqual(['b1']);
  });

  it('con un altro errore (limite, rete) non prova altri barbieri', async () => {
    const limite = { code: 'P0001', hint: 'troppe_modifiche' };
    const { client, provati } = clientCon({ b1: limite });
    await expect(
      prenotaConChiunque(client, { servizio: 's', inizio, barbieri: ['b1', 'b2'] }),
    ).rejects.toBe(limite);
    expect(provati).toEqual(['b1']);
  });

  it('se tutti vengono presi restituisce l’ultimo 23P01', async () => {
    const { client, provati } = clientCon({ b1: preso, b2: preso });
    await expect(
      prenotaConChiunque(client, { servizio: 's', inizio, barbieri: ['b1', 'b2'] }),
    ).rejects.toBe(preso);
    expect(provati).toEqual(['b1', 'b2']);
  });

  it('senza barbieri è un errore, non una richiesta', async () => {
    const { client, provati } = clientCon({});
    await expect(
      prenotaConChiunque(client, { servizio: 's', inizio, barbieri: [] }),
    ).rejects.toThrow();
    expect(provati).toEqual([]);
  });
});
