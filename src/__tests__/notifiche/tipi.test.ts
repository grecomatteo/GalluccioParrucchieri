import {
  datiNotifica,
  dimenticaEsitiMostrati,
  mostraInPrimoPiano,
  percorsoDellaNotifica,
  ricordaEsitoMostrato,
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
