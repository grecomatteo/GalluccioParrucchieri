import {
  datiNotifica,
  dimenticaEsitiMostrati,
  mostraInPrimoPiano,
  percorsoDellaNotifica,
  ricordaEsitoMostrato,
  ricordaStaffSulTelefono,
} from '@/lib/notifiche/tipi';

const ID = 'c0000000-0000-4000-8000-000000000001';

beforeEach(() => dimenticaEsitiMostrati());

describe('dati della notifica', () => {
  it('riconosce i tipi del postino e apre il dettaglio', () => {
    expect(datiNotifica({ tipo: 'confermata', appuntamento_id: ID })).toEqual({
      tipo: 'confermata',
      appuntamentoId: ID,
    });
    expect(percorsoDellaNotifica({ tipo: 'promemoria_ora_prima', appuntamento_id: ID })).toBe(
      `/appuntamenti/${ID}`,
    );
    // Maiuscole: lo stesso uuid, scritto in minuscolo nel percorso.
    expect(percorsoDellaNotifica({ tipo: 'spostata', appuntamento_id: ID.toUpperCase() })).toBe(
      `/appuntamenti/${ID}`,
    );
  });

  it('ignora tipi sconosciuti, id malformati e tutto ciò che non è un oggetto', () => {
    for (const data of [
      null,
      undefined,
      'confermata',
      42,
      [],
      {},
      { tipo: 'promozione', appuntamento_id: ID },
      { tipo: 'Confermata', appuntamento_id: ID },
      { tipo: 'confermata' },
      { tipo: 'confermata', appuntamento_id: 'chiunque' },
      { tipo: 'confermata', appuntamento_id: '../../profilo' },
      { tipo: 'confermata', appuntamento_id: [ID] },
      { tipo: 'confermata', appuntamento_id: 7 },
      { tipo: 'confermata', appuntamento_id: `${ID}/../x` },
    ]) {
      expect(percorsoDellaNotifica(data)).toBeNull();
    }
  });

  it('un campo in più (per esempio un percorso) non conta: si apre solo il dettaglio', () => {
    expect(
      percorsoDellaNotifica({ tipo: 'disdetta', appuntamento_id: ID, url: 'https://altro.it' }),
    ).toBe(`/appuntamenti/${ID}`);
  });
});

describe('in primo piano', () => {
  const adesso = Date.UTC(2026, 11, 12, 10, 0);

  it('non mostra l’esito appena visto in app, per cinque minuti', () => {
    ricordaEsitoMostrato([ID], adesso);
    expect(mostraInPrimoPiano({ tipo: 'confermata', appuntamento_id: ID }, adesso + 1000)).toBe(
      false,
    );
    expect(
      mostraInPrimoPiano({ tipo: 'confermata', appuntamento_id: ID }, adesso + 5 * 60_000 + 1),
    ).toBe(true);
  });

  it('mostra sempre promemoria, avvisi del salone, altri appuntamenti e dati strani', () => {
    ricordaEsitoMostrato([ID], adesso);
    expect(mostraInPrimoPiano({ tipo: 'promemoria_ora_prima', appuntamento_id: ID }, adesso)).toBe(
      true,
    );
    expect(mostraInPrimoPiano({ tipo: 'annullata_dal_salone', appuntamento_id: ID }, adesso)).toBe(
      true,
    );
    expect(
      mostraInPrimoPiano({ tipo: 'annullata_per_chiusura', appuntamento_id: ID }, adesso),
    ).toBe(true);
    expect(mostraInPrimoPiano({ tipo: 'serie_creata', appuntamento_id: ID }, adesso)).toBe(true);
    expect(percorsoDellaNotifica({ tipo: 'serie_fermata', appuntamento_id: ID })).toBe(
      `/appuntamenti/${ID}`,
    );
    expect(
      mostraInPrimoPiano(
        { tipo: 'confermata', appuntamento_id: 'c0000000-0000-4000-8000-000000000002' },
        adesso,
      ),
    ).toBe(true);
    expect(mostraInPrimoPiano({ qualcosa: 1 }, adesso)).toBe(true);
  });
});

describe('avvisi dello staff', () => {
  const adesso = Date.UTC(2026, 11, 12, 10, 0);
  const tipi = ['staff_nuova', 'staff_spostata', 'staff_disdetta'];

  it('per lo staff aprono l agenda sull appuntamento e si mostrano con l app aperta', () => {
    ricordaStaffSulTelefono(true);
    for (const tipo of tipi) {
      expect(percorsoDellaNotifica({ tipo, appuntamento_id: ID })).toBe(`/agenda?apri=${ID}`);
      expect(mostraInPrimoPiano({ tipo, appuntamento_id: ID }, adesso)).toBe(true);
    }
  });

  it('su un telefono dove ora c è un cliente si ignorano: niente banner, il tocco non apre niente', () => {
    ricordaStaffSulTelefono(false);
    for (const tipo of tipi) {
      expect(percorsoDellaNotifica({ tipo, appuntamento_id: ID })).toBeNull();
      expect(mostraInPrimoPiano({ tipo, appuntamento_id: ID }, adesso)).toBe(false);
    }
    // I messaggi del cliente restano com'erano.
    expect(percorsoDellaNotifica({ tipo: 'confermata', appuntamento_id: ID })).toBe(
      `/appuntamenti/${ID}`,
    );
  });

  it('un id malformato in un avviso dello staff non apre niente nemmeno per lo staff', () => {
    ricordaStaffSulTelefono(true);
    expect(percorsoDellaNotifica({ tipo: 'staff_nuova', appuntamento_id: '../x' })).toBeNull();
    expect(percorsoDellaNotifica({ tipo: 'staff_nuova', appuntamento_id: ID, apri: 'x' })).toBe(
      `/agenda?apri=${ID}`,
    );
  });
});

describe('messaggi senza appuntamento', () => {
  const giornata = { tipo: 'fine_giornata', giornata: '2027-01-12' };
  const premio = { tipo: 'premio_pronto' };

  it('la carta piena apre la carta, e si mostra con l app aperta', () => {
    expect(datiNotifica(premio)).toEqual(premio);
    expect(percorsoDellaNotifica(premio, false)).toBe('/carta');
    expect(mostraInPrimoPiano(premio)).toBe(true);
    // Campi in più non contano; chi è dello staff nel gestionale non ha la carta.
    expect(percorsoDellaNotifica({ ...premio, appuntamento_id: ID, url: '/x' }, false)).toBe(
      '/carta',
    );
    expect(percorsoDellaNotifica(premio, true)).toBeNull();
  });

  it('la fine giornata apre quel giorno, solo per lo staff', () => {
    expect(datiNotifica(giornata)).toEqual(giornata);
    expect(percorsoDellaNotifica(giornata, true)).toBe('/agenda/fine-giornata?giorno=2027-01-12');
    expect(percorsoDellaNotifica(giornata, false)).toBeNull();
    expect(mostraInPrimoPiano(giornata, undefined, true)).toBe(true);
    expect(mostraInPrimoPiano(giornata, undefined, false)).toBe(false);
  });

  it('una giornata falsa non apre niente', () => {
    for (const falsa of [
      undefined,
      null,
      '',
      '2027-02-30',
      '2027-13-01',
      '12/01/2027',
      '2027-01-12T10:00:00Z',
      '2027-01-12&apri=x',
      '../../profilo',
      ['2027-01-12'],
      20270112,
    ]) {
      expect(percorsoDellaNotifica({ tipo: 'fine_giornata', giornata: falsa }, true)).toBeNull();
    }
  });
});

describe('avviso del salone', () => {
  const avviso = { tipo: 'avviso', avviso_id: ID };

  it('apre il suo dettaglio al cliente, niente dove ora c è lo staff', () => {
    ricordaStaffSulTelefono(false);
    expect(percorsoDellaNotifica(avviso)).toBe(`/i-tuoi-avvisi/${ID}`);
    expect(mostraInPrimoPiano(avviso, 0)).toBe(true);
    ricordaStaffSulTelefono(true);
    expect(percorsoDellaNotifica(avviso)).toBeNull();
    ricordaStaffSulTelefono(false);
  });

  it.each([[undefined], [7], ['../profilo'], ['']])('un id rovinato non apre niente: %j', (id) => {
    expect(percorsoDellaNotifica({ tipo: 'avviso', avviso_id: id })).toBeNull();
  });
});
