import { leggiProfilo } from '@/lib/profilo';
import { leggiBarbieri, leggiProssimoAppuntamento, leggiSalone } from '@/lib/salone';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';

const impostazioni = {
  fuso_orario: 'Europe/Rome',
  indirizzo: 'Via di Prova 1',
  citta: null,
  telefono: '+390000000000',
  whatsapp: null,
  instagram: null,
  latitudine: null,
  longitudine: null,
};

describe('lettura del salone', () => {
  it("legge contatti, fuso e l'orario del salone dei prossimi giorni", async () => {
    const { client, chiamate } = clientFinto({
      impostazioni_salone: { data: impostazioni, error: null },
      'rpc:orari_salone': {
        data: [{ giorno: '2026-12-15', giorno_settimana: 2, inizio: '09:00:00', fine: '13:00:00' }],
        error: null,
      },
    });
    const salone = await leggiSalone(client);
    expect(salone.fuso).toBe('Europe/Rome');
    expect(salone.contatti).toMatchObject({
      indirizzo: 'Via di Prova 1',
      telefono: '+390000000000',
    });
    expect(salone.orari).toEqual([{ giorno_settimana: 2, inizio: '09:00:00', fine: '13:00:00' }]);
    expect(chiamate).toContainEqual({
      tabella: 'rpc:orari_salone',
      metodo: 'rpc',
      argomenti: [undefined],
    });
  });

  it('senza rete restituisce l’errore, così la sezione mostra "Riprova"', async () => {
    const rete = new TypeError('Network request failed');
    const { client } = clientFinto({
      impostazioni_salone: { data: null, error: rete },
      'rpc:orari_salone': { data: [], error: null },
    });
    await expect(leggiSalone(client)).rejects.toBe(rete);
  });

  it('senza la riga delle impostazioni è un errore, non un salone vuoto', async () => {
    const { client } = clientFinto({
      impostazioni_salone: { data: null, error: null },
      'rpc:orari_salone': { data: [], error: null },
    });
    await expect(leggiSalone(client)).rejects.toThrow('Impostazioni del salone mancanti');
  });
});

describe('lettura dei barbieri', () => {
  it('chiede solo gli attivi in ordine, senza specialità, e scarta i nomi vuoti', async () => {
    const { client, chiamate } = clientFinto({
      barbieri: {
        data: [
          { id: '1', nome: ' Luigi ', foto_percorso: 'barbieri/a.webp' },
          { id: '2', nome: '  ', foto_percorso: null },
        ],
        error: null,
      },
    });
    expect(await leggiBarbieri(client)).toEqual([
      { id: '1', nome: 'Luigi', fotoPercorso: 'barbieri/a.webp' },
    ]);
    // Matteo (11/12/2026): le specialità dei barbieri non si mostrano, quindi non si leggono.
    expect(chiamate).toContainEqual({
      tabella: 'barbieri',
      metodo: 'select',
      argomenti: ['id, nome, foto_percorso'],
    });
    expect(chiamate).toContainEqual({
      tabella: 'barbieri',
      metodo: 'eq',
      argomenti: ['attivo', true],
    });
    expect(chiamate).toContainEqual({
      tabella: 'barbieri',
      metodo: 'order',
      argomenti: ['ordine'],
    });
  });
});

describe('lettura del prossimo appuntamento', () => {
  const adesso = new Date('2026-12-10T16:45:00Z');

  it('chiede i propri appuntamenti prenotati non ancora finiti', async () => {
    const { client, chiamate } = clientFinto({ appuntamenti: { data: [], error: null } });
    expect(await leggiProssimoAppuntamento(client, 'u1', adesso)).toBeNull();
    const filtri = chiamate.filter((c) => c.tabella === 'appuntamenti');
    expect(filtri).toContainEqual({
      tabella: 'appuntamenti',
      metodo: 'eq',
      argomenti: ['cliente_id', 'u1'],
    });
    expect(filtri).toContainEqual({
      tabella: 'appuntamenti',
      metodo: 'eq',
      argomenti: ['stato', 'prenotato'],
    });
    expect(filtri).toContainEqual({
      tabella: 'appuntamenti',
      metodo: 'not',
      argomenti: ['periodo', 'sl', '[2026-12-10T16:45:00.000Z,2026-12-10T16:45:00.000Z]'],
    });
  });

  it('resta finché non è finito e salta le righe illeggibili', async () => {
    const { client } = clientFinto({
      appuntamenti: {
        data: [
          { id: 'rotto', periodo: 'empty', prezzo_centesimi: 0, servizi: null, barbieri: null },
          {
            id: 'in-corso',
            periodo: '["2026-12-10 16:30:00+00","2026-12-10 17:00:00+00")',
            prezzo_centesimi: 2800,
            servizi: null,
            barbieri: { nome: 'Luigi' },
          },
        ],
        error: null,
      },
    });
    expect(await leggiProssimoAppuntamento(client, 'u1', adesso)).toMatchObject({
      id: 'in-corso',
      servizio: null,
      barbiere: 'Luigi',
    });
  });

  it('un appuntamento appena finito non compare', async () => {
    const { client } = clientFinto({
      appuntamenti: {
        data: [
          {
            id: 'finito',
            periodo: '["2026-12-10 16:15:00+00","2026-12-10 16:45:00+00")',
            prezzo_centesimi: 1800,
            servizi: { nome: 'Taglio' },
            barbieri: { nome: 'Dario' },
          },
        ],
        error: null,
      },
    });
    expect(await leggiProssimoAppuntamento(client, 'u1', adesso)).toBeNull();
  });
  it('se nessuna riga si legge è un errore, non "nessun appuntamento"', async () => {
    const { client } = clientFinto({
      appuntamenti: {
        data: [
          { id: 'a', periodo: 'empty', prezzo_centesimi: 0, servizi: null, barbieri: null },
          { id: 'b', periodo: null, prezzo_centesimi: 0, servizi: null, barbieri: null },
        ],
        error: null,
      },
    });
    await expect(leggiProssimoAppuntamento(client, 'u1', adesso)).rejects.toThrow();
  });
});

describe('lettura del profilo', () => {
  it('legge il proprio profilo e toglie gli spazi dal nome', async () => {
    const { client, chiamate } = clientFinto({
      profili: {
        data: {
          nome: ' Marco ',
          cognome: 'Rossi',
          data_nascita: null,
          telefono: null,
          consenso_promozioni: false,
          consenso_promozioni_il: null,
          creato_il: '2026-12-01T10:00:00Z',
        },
        error: null,
      },
    });
    expect(await leggiProfilo(client, 'u1')).toMatchObject({ nome: 'Marco', dataNascita: null });
    expect(chiamate).toContainEqual({ tabella: 'profili', metodo: 'eq', argomenti: ['id', 'u1'] });
  });

  it('un account senza profilo restituisce null', async () => {
    const { client } = clientFinto({ profili: { data: null, error: null } });
    expect(await leggiProfilo(client, 'u1')).toBeNull();
  });
});
