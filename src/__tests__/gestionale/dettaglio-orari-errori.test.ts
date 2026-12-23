import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import {
  daJsonDettaglio,
  datiVecchi,
  erroreDelSalone,
  leggiDettaglio,
  leggiOrariLiberiSalone,
  rifiutoLocale,
} from '@/lib/gestionale';

const id = '7d1f0a52-3c1e-4c55-9d0b-2f7a1e6b9c10';

function dettaglio(campi: Record<string, unknown> = {}) {
  return {
    id,
    barbiere_id: 'b1',
    barbiere: 'Luigi',
    servizio_id: 's1',
    servizio: 'Taglio',
    prezzo_centesimi: 2000,
    inizio: '2026-12-10T16:30:00+00:00',
    fine: '2026-12-10T17:00:00+00:00',
    stato: 'prenotato',
    motivo_annullamento: null,
    annullato_il: null,
    creato_il: '2026-12-01T10:00:00+00:00',
    aggiornato_il: '2026-12-02T18:04:05.123456+00:00',
    serie_id: null,
    fuori_orario: false,
    fuori_orario_ok: false,
    cliente: {
      tipo: 'app',
      id: 'c1',
      nome: 'Franco',
      cognome: 'Pace',
      telefono: '+393331234567',
      cliente_dal: '2023-05-01T10:00:00+00:00',
      tagli: 14,
      mancati: 0,
    },
    storico: [
      {
        quando: '2026-12-02T18:04:05+00:00',
        azione: 'spostato',
        autore: 'staff',
        chi: 'Dario R.',
        prima: {
          barbiere: 'Marco',
          servizio: 'Taglio',
          inizio: '2026-12-09T16:30:00+00:00',
          stato: 'prenotato',
        },
        dopo: {
          barbiere: 'Luigi',
          servizio: 'Taglio',
          inizio: '2026-12-10T16:30:00+00:00',
          stato: 'prenotato',
        },
      },
      { quando: 'ieri', azione: 'creato', autore: 'cliente', dopo: {} },
    ],
    ...campi,
  };
}

describe('daJsonDettaglio', () => {
  it('tiene la versione con i microsecondi, esattamente come l’ha scritta il server', () => {
    expect(daJsonDettaglio(dettaglio()).versione).toBe('2026-12-02T18:04:05.123456+00:00');
  });

  it('legge cliente, conteggi e storico (le voci rovinate si scartano)', () => {
    const d = daJsonDettaglio(dettaglio());
    expect(d.cliente).toEqual({
      tipo: 'app',
      id: 'c1',
      nome: 'Franco',
      cognome: 'Pace',
      telefono: '+393331234567',
      clienteDal: new Date('2023-05-01T10:00:00Z'),
      tagli: 14,
      mancati: 0,
    });
    expect(d.storico).toHaveLength(1);
    expect(d.storico[0]).toMatchObject({ azione: 'spostato', chi: 'Dario R.' });
    expect(d.storico[0]?.prima?.barbiere).toBe('Marco');
  });

  it('cliente senza app senza telefono e cliente anonimo', () => {
    const senza = daJsonDettaglio(
      dettaglio({
        cliente: {
          tipo: 'senza_app',
          id: 'k1',
          nome: 'Antonio',
          cognome: null,
          telefono: null,
          tagli: 3,
          mancati: -1,
        },
      }),
    );
    expect(senza.cliente).toMatchObject({
      tipo: 'senza_app',
      telefono: null,
      tagli: 3,
      mancati: 0,
    });
    expect(daJsonDettaglio(dettaglio({ cliente: { tipo: 'anonimo' } })).cliente).toEqual({
      tipo: 'anonimo',
    });
    // Un tipo che l'app non conosce non diventa un cliente con dati inventati.
    expect(daJsonDettaglio(dettaglio({ cliente: { tipo: 'vip', id: 'x' } })).cliente).toEqual({
      tipo: 'anonimo',
    });
  });

  it('legge il fisso (cadenza e giorno); uno rovinato o assente è null', () => {
    expect(daJsonDettaglio(dettaglio()).serie).toBeNull();
    const fisso = { id: 'f1', ogni_settimane: 2, giorno_settimana: 4, ora: '17:30' };
    expect(daJsonDettaglio(dettaglio({ serie_id: 'f1', serie: fisso })).serie).toMatchObject({
      ogniSettimane: 2,
      giornoSettimana: 4,
    });
    for (const rotto of [{ ...fisso, ogni_settimane: 0 }, { ...fisso, giorno_settimana: 8 }, 'x']) {
      expect(daJsonDettaglio(dettaglio({ serie_id: 'f1', serie: rotto })).serie).toBeNull();
    }
  });

  it.each([
    ['senza versione', { aggiornato_il: null }],
    ['versione rovinata', { aggiornato_il: 'adesso' }],
    ['stato sconosciuto', { stato: 'sospeso' }],
    ['fine prima dell’inizio', { fine: '2026-12-10T16:00:00+00:00' }],
  ])('%s: guasto, mai un dettaglio da cui modificare alla cieca', (_n, campi) => {
    expect(() => daJsonDettaglio(dettaglio(campi))).toThrow();
  });
});

describe('leggiDettaglio', () => {
  it('chiede l’appuntamento per id', async () => {
    const finto = clientFinto({ 'rpc:appuntamento_salone': { data: dettaglio(), error: null } });
    await leggiDettaglio(finto.client, id.toUpperCase());
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({ appuntamento_id: id });
  });

  it.each(['', 'nuovo', '1; drop table appuntamenti', `${id}x`])(
    'id malformato (%s): non_trovato senza partire',
    async (malformato) => {
      const finto = clientFinto({});
      await expect(leggiDettaglio(finto.client, malformato)).rejects.toMatchObject({
        hint: 'non_trovato',
      });
      expect(finto.chiamate).toHaveLength(0);
    },
  );
});

describe('leggiOrariLiberiSalone', () => {
  const richiesta = { servizio: 's1', barbiere: 'b1', giorno: '2026-12-10' };

  it('manda ignora per lo spostamento e chiede ordine e limite', async () => {
    const finto = clientFinto({
      'rpc:orari_liberi_salone': {
        data: [
          { barbiere_id: 'b1', inizio: '2026-12-10T09:00:00+00:00' },
          { barbiere_id: 'b1', inizio: 'rovinato' },
        ],
        error: null,
      },
    });
    const orari = await leggiOrariLiberiSalone(finto.client, { ...richiesta, ignora: id });
    expect(orari).toEqual([
      { barbiereId: 'b1', inizio: new Date('2026-12-10T09:00:00Z'), lasciaBuco: false },
    ]);
    expect(finto.chiamate[0]?.argomenti[0]).toEqual({ ...richiesta, ignora: id });
    expect(finto.chiamate[0]?.catena).toEqual([
      ['order', ['inizio']],
      ['limit', [1000]],
    ]);
  });

  it('lascia_buco (0040): solo un true vero segna il buco', async () => {
    const finto = clientFinto({
      'rpc:orari_liberi_salone': {
        data: [
          { barbiere_id: 'b1', inizio: '2026-12-10T09:00:00+00:00', lascia_buco: true },
          { barbiere_id: 'b1', inizio: '2026-12-10T09:15:00+00:00', lascia_buco: false },
          { barbiere_id: 'b1', inizio: '2026-12-10T09:30:00+00:00', lascia_buco: 'true' },
          { barbiere_id: 'b1', inizio: '2026-12-10T09:45:00+00:00', lascia_buco: null },
        ],
        error: null,
      },
    });
    const orari = await leggiOrariLiberiSalone(finto.client, richiesta);
    expect(orari.map((o) => o.lasciaBuco)).toEqual([true, false, false, false]);
  });

  it('una risposta piena (1000 righe, forse tagliata) è un errore, non una griglia a metà', async () => {
    const piena = Array.from({ length: 1000 }, (_, i) => ({
      barbiere_id: 'b1',
      inizio: new Date(Date.parse('2026-12-10T00:00:00Z') + i * 60_000).toISOString(),
    }));
    const finto = clientFinto({ 'rpc:orari_liberi_salone': { data: piena, error: null } });
    await expect(leggiOrariLiberiSalone(finto.client, richiesta)).rejects.toThrow('piena');
  });

  it('giorno impossibile: rifiutato prima di partire', async () => {
    const finto = clientFinto({});
    await expect(
      leggiOrariLiberiSalone(finto.client, { ...richiesta, giorno: '2026-02-30' }),
    ).rejects.toMatchObject({ hint: 'parametri_non_validi' });
    expect(finto.chiamate).toHaveLength(0);
  });
});

describe('erroreDelSalone', () => {
  const p = (hint: string) => ({ code: 'P0001', hint, message: 'testo del server' });

  it.each([
    ['fuori_orario', 'conferma_fuori_orario'],
    ['chiuso', 'scegli_orario'],
    ['nel_passato', 'scegli_orario'],
    ['orario_non_valido', 'scegli_orario'],
    ['servizio_non_disponibile', 'scegli_di_nuovo'],
    ['telefono_esistente', 'telefono_esistente'],
    ['appuntamento_cambiato', 'ricarica'],
    ['non_modificabile', 'ricarica'],
    ['non_trovato', 'ricarica'],
    ['parametri_non_validi', 'ricarica'],
    ['gia_iniziato', 'gia_iniziato'],
    ['non_ancora_iniziato', 'non_ancora_iniziato'],
  ])('%s → %s, con il codice per i log e mai il testo del server', (hint, azione) => {
    const e = erroreDelSalone(p(hint));
    expect(e).toMatchObject({ azione, codice: hint });
    expect(e.titolo).not.toContain('testo del server');
    expect(e.testo).not.toContain('testo del server');
  });

  it('usa i nomi quando ci sono', () => {
    expect(erroreDelSalone(p('fuori_orario'), { barbiere: 'Luigi' }).titolo).toBe(
      'È fuori dall’orario di Luigi',
    );
    expect(erroreDelSalone(p('chiuso'), { barbiere: 'Marco' }).titolo).toBe(
      'Marco è assente in quell’orario',
    );
    expect(
      erroreDelSalone(
        {
          code: '23P01',
          message:
            'conflicting key value violates exclusion constraint "niente_sovrapposizioni_cliente"',
        },
        { cliente: 'Franco' },
      ),
    ).toMatchObject({
      azione: 'cliente_occupato',
      titolo: 'Franco ha già un appuntamento a quell’ora',
    });
  });

  it('23P01 della scheda (cliente senza app, 0050): il cliente è occupato, non l’orario', () => {
    expect(
      erroreDelSalone(
        {
          code: '23P01',
          message:
            'conflicting key value violates exclusion constraint "niente_sovrapposizioni_scheda"',
        },
        { cliente: 'Franco P.' },
      ),
    ).toMatchObject({
      azione: 'cliente_occupato',
      titolo: 'Franco P. ha già un appuntamento a quell’ora',
      codice: 'niente_sovrapposizioni_scheda',
    });
    // Un nome che comincia allo stesso modo ma non è un vincolo nostro: non si indovina.
    expect(
      erroreDelSalone({ code: '23P01', message: 'constraint "niente_sovrapposizioni_altro"' }),
    ).toMatchObject({ azione: 'scegli_orario', codice: '23P01' });
  });

  it('23P01 del barbiere o senza nome: orario preso', () => {
    expect(
      erroreDelSalone({
        code: '23P01',
        message: 'violates exclusion constraint "niente_sovrapposizioni"',
      }),
    ).toMatchObject({ azione: 'scegli_orario', codice: 'niente_sovrapposizioni' });
    expect(erroreDelSalone({ code: '23P01' })).toMatchObject({
      azione: 'scegli_orario',
      codice: '23P01',
    });
  });

  it('42501 "Solo il salone": il ruolo è cambiato; token scaduto: accesso', () => {
    expect(erroreDelSalone({ code: '42501', message: 'Solo il salone' }).azione).toBe('ruolo');
    expect(erroreDelSalone({ code: 'PGRST303' }).azione).toBe('accesso');
  });

  it('rete, rifiuto senza rete prima di partire, sconosciuti', () => {
    expect(erroreDelSalone({ message: 'Network request failed' }).azione).toBe('rete');
    // Safari.
    expect(erroreDelSalone({ message: 'TypeError: Load failed' }).azione).toBe('rete');
    expect(erroreDelSalone(rifiutoLocale('senza_rete', 'Senza rete')).azione).toBe('rete');
    expect(erroreDelSalone(p('hint_nuovo'))).toMatchObject({
      azione: 'generico',
      codice: 'hint_nuovo',
    });
    expect(erroreDelSalone(undefined).azione).toBe('generico');
  });

  it('datiVecchi: dopo questi errori si rilegge', () => {
    expect(datiVecchi(p('appuntamento_cambiato'))).toBe(true);
    expect(datiVecchi({ code: '23P01' })).toBe(true);
    expect(datiVecchi(p('fuori_orario'))).toBe(false);
    expect(datiVecchi({ message: 'Network request failed' })).toBe(false);
  });
});
