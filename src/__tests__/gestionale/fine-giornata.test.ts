import {
  avvisoGiornate,
  confermaGiornata,
  contoFineGiornata,
  correggiPresenza,
  daJsonFineGiornata,
  daJsonGiornate,
  daMandare,
  erroreDelSalone,
  giornataFinita,
  leggiFineGiornata,
  testoConto,
  testoCorrezione,
  testoEsitoConferma,
  testoGiorniRimasti,
  testoSaltati,
  venuto,
  type RigaFineGiornata,
} from '@/lib/gestionale';
import { clientFinto } from '@/aiuti-test/client-supabase-finto';

const giorno = '2026-12-10';
const rigaJson = (campi: Record<string, unknown> = {}) => ({
  id: 'a1',
  inizio: '2026-12-10T14:00:00+00:00',
  fine: '2026-12-10T14:30:00+00:00',
  barbiere_id: 'b1',
  barbiere: 'Luigi',
  cliente_id: 'c1',
  cliente: 'Giuseppe M.',
  servizio: 'Taglio',
  stato: 'prenotato',
  confermato: false,
  prende_timbro: true,
  carta_piena: false,
  versione: '2026-12-01T10:00:00.123456+00:00',
  ...campi,
});
const giornataJson = (appuntamenti: unknown[], campi: Record<string, unknown> = {}) => ({
  giorno,
  si_puo: true,
  giorni_rimasti: 7,
  non_iniziati: 0,
  appuntamenti,
  ...campi,
});
const righe = (...campi: Record<string, unknown>[]): RigaFineGiornata[] =>
  daJsonFineGiornata(giornataJson(campi.map((c, i) => rigaJson({ id: `a${i + 1}`, ...c })))).righe;

describe('lettura della fine giornata', () => {
  it('legge le righe e tiene la versione com è arrivata (microsecondi compresi)', () => {
    const g = daJsonFineGiornata(giornataJson([rigaJson()], { non_iniziati: 3 }));
    expect(g).toMatchObject({ giorno, siPuo: true, giorniRimasti: 7, nonIniziati: 3 });
    expect(g.righe[0]).toMatchObject({
      id: 'a1',
      cliente: 'Giuseppe M.',
      prendeTimbro: true,
      versione: '2026-12-01T10:00:00.123456+00:00',
    });
  });

  it('una riga rovinata si scarta, nessuna leggibile è un guasto, nessuna riga è un giorno vuoto', () => {
    expect(
      daJsonFineGiornata(giornataJson([rigaJson(), rigaJson({ stato: 'altro' })])).righe,
    ).toHaveLength(1);
    expect(() => daJsonFineGiornata(giornataJson([rigaJson({ inizio: 'ieri' })]))).toThrow();
    expect(() => daJsonFineGiornata({ appuntamenti: [] })).toThrow();
    expect(daJsonFineGiornata(giornataJson([])).righe).toEqual([]);
  });

  it('una data che non esiste non arriva al server', async () => {
    const { client, chiamate } = clientFinto({});
    await expect(leggiFineGiornata(client, '2026-02-31')).rejects.toMatchObject({
      hint: 'parametri_non_validi',
    });
    expect(chiamate).toEqual([]);
  });

  it('legge i giorni da confermare e quelli oltre il limite', () => {
    const g = daJsonGiornate({
      giornate: [
        { giorno: '2026-12-09', da_confermare: 2, giorni_rimasti: 6 },
        { giorno: 'boh', da_confermare: 2, giorni_rimasti: 6 },
      ],
      oltre_limite: [
        { appuntamento_id: 'x', inizio: '2026-11-20T09:00:00Z', cliente: null, cliente_id: null },
      ],
    });
    expect(g.giornate).toEqual([{ giorno: '2026-12-09', daConfermare: 2, giorniRimasti: 6 }]);
    expect(g.oltreLimite).toEqual([
      { id: 'x', inizio: '2026-11-20T09:00:00Z', cliente: null, clienteId: null },
    ]);
    expect(() => daJsonGiornate(null)).toThrow();
  });
});

describe('chi è venuto', () => {
  it('parte da venuto per chi è prenotato e da non venuto per chi è già segnato', () => {
    const [a, b] = righe({}, { stato: 'mancato' });
    expect(venuto(a!, {})).toBe(true);
    expect(venuto(b!, {})).toBe(false);
    expect(venuto(a!, { a1: false })).toBe(false);
    expect(venuto(b!, { a2: true })).toBe(true);
  });

  it('conta i timbri senza le carte piene, i non venuti e chi non ha carta', () => {
    const r = righe(
      {},
      {},
      { prende_timbro: false, carta_piena: true },
      { stato: 'mancato' },
      { prende_timbro: false, cliente_id: null, cliente: null },
      { confermato: true, stato: 'svolto' },
    );
    const conto = contoFineGiornata(r, {});
    expect(conto).toEqual({ timbri: 2, cartaPiena: 1, senzaTimbro: 1, nonVenuti: 1, totale: 5 });
    expect(testoConto(conto)).toBe('2 timbri · 1 carta piena · 1 senza timbro · 1 non venuto');
  });

  it('testi al singolare, al plurale e senza zeri inutili', () => {
    const zero = { timbri: 0, cartaPiena: 0, senzaTimbro: 0, nonVenuti: 0, totale: 0 };
    expect(testoConto({ ...zero, timbri: 1, totale: 1 })).toBe('1 timbro');
    expect(testoConto({ ...zero, cartaPiena: 2, nonVenuti: 3, totale: 5 })).toBe(
      '2 carte piene · 3 non venuti',
    );
    expect(testoConto(zero)).toBe('');
  });

  it('manda solo le righe da confermare, divise per scelta', () => {
    const r = righe({}, {}, { stato: 'mancato' }, { confermato: true, stato: 'svolto' });
    expect(daMandare(r, { a2: false })).toEqual({ venuti: ['a1'], nonVenuti: ['a2', 'a3'] });
  });
});

describe('avviso dei giorni da confermare', () => {
  const g = (d: string, daConfermare: number, giorniRimasti: number) => ({
    giorno: d,
    daConfermare,
    giorniRimasti,
  });

  it('niente se non c è niente, e oggi solo quando è finito', () => {
    expect(avvisoGiornate([], giorno, false)).toBeNull();
    expect(avvisoGiornate([g(giorno, 3, 7)], giorno, false)).toBeNull();
    expect(avvisoGiornate([g(giorno, 3, 7)], giorno, true)).toEqual({
      giorno,
      testo: 'Oggi: 3 da confermare',
      scadenza: null,
      apri: 'Apri: Oggi: 3 da confermare',
    });
  });

  it('un giorno passato, e i giorni che restano solo da 2 in giù', () => {
    expect(avvisoGiornate([g('2026-12-09', 2, 6)], giorno, false)).toEqual({
      giorno: '2026-12-09',
      testo: 'Mercoledì 9: 2 da confermare',
      scadenza: null,
      apri: 'Apri: Mercoledì 9: 2 da confermare',
    });
    expect(avvisoGiornate([g('2026-12-05', 2, 2)], giorno, false)?.scadenza).toBe(
      'Restano 2 giorni per confermare.',
    );
    expect(testoGiorniRimasti(1)).toBe('Resta 1 giorno per confermare.');
    expect(testoGiorniRimasti(0)).toBe('Ultimo giorno per confermare.');
    expect(testoGiorniRimasti(3)).toBeNull();
  });

  it('più giorni: il numero, e si apre il più vecchio', () => {
    expect(
      avvisoGiornate(
        [g('2026-12-03', 1, 0), g('2026-12-08', 1, 5), g(giorno, 4, 7)],
        giorno,
        false,
      ),
    ).toEqual({
      giorno: '2026-12-03',
      testo: '2 giorni da confermare',
      scadenza: 'Giovedì 3: ultimo giorno per confermare.',
      apri: 'Apri giovedì 3. 2 giorni da confermare',
    });
  });

  it('con un giorno scelto in agenda si apre quello, se è da confermare', () => {
    const tre = [g(giorno, 4, 7), g('2026-12-08', 1, 5), g('2026-12-03', 1, 0)];
    const apre = (scelto: string | null | undefined, oggiFinita = false) =>
      avvisoGiornate(tre, giorno, oggiFinita, scelto)?.giorno;
    expect(apre('2026-12-08')).toBe('2026-12-08');
    // La scadenza resta quella del più vecchio, e dice di quale giorno parla.
    expect(avvisoGiornate(tre, giorno, false, '2026-12-08')).toMatchObject({
      testo: '2 giorni da confermare',
      scadenza: 'Giovedì 3: ultimo giorno per confermare.',
      apri: 'Apri martedì 8. 2 giorni da confermare',
    });
    // Oggi solo a giornata finita; un giorno già confermato, futuro o nessuno: il più vecchio.
    expect(apre(giorno)).toBe('2026-12-03');
    expect(apre(giorno, true)).toBe(giorno);
    for (const altro of ['2026-12-07', '2027-01-04', null, undefined])
      expect(apre(altro)).toBe('2026-12-03');
    // Uno solo da confermare: è quello, qualunque sia il giorno scelto.
    expect(avvisoGiornate([g('2026-12-03', 1, 0)], giorno, false, '2026-12-08')?.giorno).toBe(
      '2026-12-03',
    );
  });

  it('oggi è finito quando nessuno deve cominciare e chi è prenotato ha finito', () => {
    const dati = (campi = {}) => daJsonFineGiornata(giornataJson([rigaJson()], campi));
    const alle = (ora: string) => new Date(`2026-12-10T${ora}:00Z`).getTime();
    expect(giornataFinita(dati(), alle('14:29'))).toBe(false);
    expect(giornataFinita(dati(), alle('14:30'))).toBe(true);
    expect(giornataFinita(dati({ non_iniziati: 1 }), alle('15:00'))).toBe(false);
    expect(giornataFinita(undefined, alle('15:00'))).toBe(false);
  });
});

describe('conferma e correzione', () => {
  it('manda le liste e legge l esito', async () => {
    const { client, chiamate } = clientFinto({
      'rpc:conferma_giornata': {
        data: {
          venuti: 2,
          non_venuti: 1,
          timbri: 1,
          premi: 1,
          carta_piena: 1,
          restano: 0,
          saltati: [{ id: 'z', motivo: 'annullato' }],
        },
        error: null,
      },
    });
    const esito = await confermaGiornata(client, { giorno, venuti: ['a', 'z'], nonVenuti: ['b'] });
    expect(chiamate[0]?.argomenti).toEqual([{ giorno, venuti: ['a', 'z'], non_venuti: ['b'] }]);
    expect(esito).toEqual({
      venuti: 2,
      nonVenuti: 1,
      timbri: 1,
      premi: 1,
      cartaPiena: 1,
      restano: 0,
      saltati: [{ id: 'z', motivo: 'annullato' }],
    });
    expect(testoEsitoConferma(esito)).toBe(
      '1 timbro · 1 premio pronto · 1 carta piena · 1 non venuto',
    );
  });

  it('dice chi è rimasto fuori e perché; la ripetizione di una conferma arrivata non è un errore', () => {
    const nomi = { a: 'Paolo G.', b: 'Luca B.' };
    expect(testoSaltati([{ id: 'a', motivo: 'annullato' }], nomi)).toEqual([
      'Paolo G.: annullato nel frattempo',
    ]);
    expect(testoSaltati([{ id: 'x', motivo: 'motivo_nuovo' }], nomi)).toEqual([
      'Cliente: cambiato nel frattempo',
    ]);
    expect(
      testoSaltati(
        [
          { id: 'a', motivo: 'gia_confermato' },
          { id: 'b', motivo: 'gia_confermato' },
        ],
        nomi,
      ),
    ).toEqual(['2 erano già confermati']);
  });

  it('corregge con la versione letta e dice cosa è successo al timbro', async () => {
    const { client, chiamate } = clientFinto({
      'rpc:salone_correggi_presenza': {
        data: { timbro: 'tolto', versione: '2026-12-10T20:00:00+00:00' },
        error: null,
      },
    });
    const p = { id: 'a1', venuto: false, versione: '2026-12-01T10:00:00.123456+00:00', giorno };
    expect(await correggiPresenza(client, p)).toEqual({
      timbro: 'tolto',
      versione: '2026-12-10T20:00:00+00:00',
    });
    expect(chiamate[0]?.argomenti).toEqual([
      { appuntamento_id: 'a1', venuto: false, versione: p.versione },
    ]);
    expect(testoCorrezione('Paolo G.', false, 'tolto')).toBe(
      'Paolo G.: segnato come non venuto, timbro tolto.',
    );
    expect(testoCorrezione('Paolo G.', false, 'consumato')).toBe(
      'Paolo G.: segnato come non venuto. Il timbro resta: il premio è già stato usato.',
    );
    expect(testoCorrezione('Paolo G.', true, 'carta_piena')).toBe(
      'Paolo G.: segnato come venuto. La carta è piena, niente timbro.',
    );
  });

  it('un appuntamento senza cliente non dà timbri, e il testo lo dice', () => {
    expect(testoCorrezione('Cliente', true, 'nessuno', true)).toBe(
      'Cliente: segnato come venuto. Qui non c’è più il cliente, quindi niente timbro: se gli spetta, aggiungilo dalla sua scheda.',
    );
    // Il timbro dato prima di perdere il cliente si toglie ancora, e chi manca non ne aspetta uno.
    expect(testoCorrezione('Cliente', false, 'tolto', true)).toBe(
      'Cliente: segnato come non venuto, timbro tolto.',
    );
    expect(testoCorrezione('Cliente', false, 'nessuno', true)).toBe(
      'Cliente: segnato come non venuto.',
    );
  });

  it('una risposta illeggibile è un errore, non una conferma a zero', async () => {
    const { client } = clientFinto({ 'rpc:conferma_giornata': { data: null, error: null } });
    await expect(
      confermaGiornata(client, { giorno, venuti: ['a'], nonVenuti: [] }),
    ).rejects.toThrow();
  });

  it('i rifiuti nuovi hanno un testo', () => {
    for (const hint of ['oltre_limite', 'non_tuo', 'gia_confermato']) {
      expect(erroreDelSalone({ code: 'P0001', hint })).toMatchObject({
        azione: 'ricarica',
        codice: hint,
      });
    }
  });
});
