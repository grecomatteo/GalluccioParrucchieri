import { dataPerIlCampo, validaDatiPersonali } from '@/lib/profilo/validazione';

const oggi = new Date('2026-12-10T12:00:00Z');
const base = { nome: ' Marco ', cognome: 'Rossi', dataNascita: '', telefono: '' };

describe('dati personali', () => {
  it('accetta data e telefono vuoti (non obbligatori)', () => {
    expect(validaDatiPersonali(base, oggi)).toEqual({
      dati: { nome: 'Marco', cognome: 'Rossi', dataNascita: null, telefono: null },
      errori: {},
    });
  });

  it('converte la data e pulisce il telefono', () => {
    const esito = validaDatiPersonali(
      { ...base, dataNascita: '09/03/2001', telefono: ' +39 333  123 4567 ' },
      oggi,
    );
    expect(esito.dati).toMatchObject({ dataNascita: '2001-03-09', telefono: '+39 333 123 4567' });
  });

  it('segnala ogni campo che non va', () => {
    const esito = validaDatiPersonali(
      { nome: ' ', cognome: 'x'.repeat(81), dataNascita: '31/02/2000', telefono: '333-abc' },
      oggi,
    );
    expect(esito.dati).toBeNull();
    expect(Object.keys(esito.errori).sort()).toEqual([
      'cognome',
      'dataNascita',
      'nome',
      'telefono',
    ]);
  });

  it('rifiuta date future, prima del 1900 e telefoni con troppe poche cifre', () => {
    for (const dataNascita of ['11/12/2026', '31/12/1899', '1/1/99']) {
      expect(validaDatiPersonali({ ...base, dataNascita }, oggi).errori.dataNascita).toBeTruthy();
    }
    for (const telefono of ['+ 1 2', '12345', '+39'.padEnd(22, '1')]) {
      expect(validaDatiPersonali({ ...base, telefono }, oggi).errori.telefono).toBeTruthy();
    }
  });

  it('scrive la data salvata come la legge il cliente', () => {
    expect(dataPerIlCampo('2001-03-09')).toBe('09/03/2001');
    expect(dataPerIlCampo(null)).toBe('');
    expect(dataPerIlCampo('ieri')).toBe('');
  });
});
