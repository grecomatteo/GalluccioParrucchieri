import { erroreDiPrenotazione, orarioPresoDaAltri } from '@/lib/prenotazione';

const p0001 = (hint: string) => ({ code: 'P0001', hint, message: 'Messaggio del server' });

describe('errori di prenotazione', () => {
  it('23P01 sul vincolo del barbiere: orario preso da un altro', () => {
    const e = {
      code: '23P01',
      message: 'conflicting key value violates exclusion constraint "niente_sovrapposizioni"',
    };
    expect(erroreDiPrenotazione(e)).toMatchObject({
      azione: 'orario_preso',
      titolo: 'Questo orario è appena stato preso',
    });
    expect(orarioPresoDaAltri(e)).toBe(true);
  });

  it('lascia_buco (0040): orario preso, e con "Chiunque" si prova il barbiere dopo', () => {
    expect(erroreDiPrenotazione(p0001('lascia_buco'))).toMatchObject({ azione: 'orario_preso' });
    expect(orarioPresoDaAltri(p0001('lascia_buco'))).toBe(true);
    expect(orarioPresoDaAltri(p0001('fuori_orario'))).toBe(false);
  });

  it('23P01 sul vincolo del cliente: è un suo appuntamento, non si provano altri barbieri', () => {
    const e = {
      code: '23P01',
      message:
        'conflicting key value violates exclusion constraint "niente_sovrapposizioni_cliente"',
    };
    expect(erroreDiPrenotazione(e)).toMatchObject({
      azione: 'tuo_appuntamento',
      codice: 'niente_sovrapposizioni_cliente',
    });
    expect(orarioPresoDaAltri(e)).toBe(false);
  });

  it('il nome del vincolo si legge anche dai dettagli', () => {
    const e = { code: '23P01', message: 'x', details: 'vincolo niente_sovrapposizioni_cliente' };
    expect(erroreDiPrenotazione(e).azione).toBe('tuo_appuntamento');
  });

  it.each([
    ['fuori_orario', 'orario_preso'],
    ['chiuso', 'orario_preso'],
    ['lascia_buco', 'orario_preso'],
    ['troppo_presto', 'orario_preso'],
    ['nel_passato', 'orario_preso'],
    ['orario_non_valido', 'orario_preso'],
    ['troppo_avanti', 'orario_preso'],
    ['stesso_orario', 'orario_preso'],
    ['gia_prenotato', 'tuo_appuntamento'],
    ['servizio_non_disponibile', 'scegli_di_nuovo'],
    ['oltre_limite', 'contatti'],
    ['troppe_modifiche', 'contatti'],
    ['non_trovato', 'ricarica'],
    ['non_annullabile', 'ricarica'],
    ['appuntamento_cambiato', 'ricarica'],
    ['parametri_non_validi', 'ricarica'],
  ])('hint %s → %s, con un testo italiano', (hint, azione) => {
    const esito = erroreDiPrenotazione(p0001(hint));
    expect(esito.azione).toBe(azione);
    expect(esito.codice).toBe(hint);
    expect(esito.titolo.length).toBeGreaterThan(5);
    expect(esito.titolo).not.toContain(hint);
  });

  it('un hint sconosciuto dà il messaggio generico, senza mostrarlo', () => {
    const esito = erroreDiPrenotazione(p0001('codice_del_futuro'));
    expect(esito).toMatchObject({ azione: 'generico', codice: 'codice_del_futuro' });
    expect(esito.testo).not.toContain('codice_del_futuro');
  });

  it('rete assente o tempo scaduto', () => {
    expect(erroreDiPrenotazione({ message: 'TypeError: Network request failed' }).azione).toBe(
      'rete',
    );
    expect(
      erroreDiPrenotazione({ name: 'TempoScaduto', message: 'TempoScaduto: 20s' }).azione,
    ).toBe('rete');
  });

  it('un 23P01 senza nome del vincolo non si indovina: generico, e "Chiunque" si ferma', () => {
    const e = { code: '23P01', message: 'conflicting key value violates exclusion constraint' };
    expect(erroreDiPrenotazione(e).azione).toBe('generico');
    expect(orarioPresoDaAltri(e)).toBe(false);
  });

  it.each(['PGRST301', 'PGRST303'])(
    'token non valido o scaduto (%s): si torna all’accesso',
    (code) => {
      expect(erroreDiPrenotazione({ code, message: 'JWT expired' })).toMatchObject({
        azione: 'accesso',
        codice: code,
      });
    },
  );

  it('sessione scaduta (42501): si torna all’accesso', () => {
    expect(erroreDiPrenotazione({ code: '42501', message: 'Accesso richiesto' }).azione).toBe(
      'accesso',
    );
  });

  it('null o valori strani non fanno cadere l’app', () => {
    expect(erroreDiPrenotazione(null).azione).toBe('generico');
    expect(erroreDiPrenotazione('stringa').azione).toBe('generico');
    expect(orarioPresoDaAltri(undefined)).toBe(false);
  });
});
