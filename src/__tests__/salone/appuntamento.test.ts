import {
  cosaAppuntamento,
  daRigaAppuntamento,
  leggiIstante,
  leggiPeriodo,
  prezzoBreve,
} from '@/lib/salone';

describe('prossimo appuntamento', () => {
  it('legge il periodo come lo scrive Postgres', () => {
    expect(leggiPeriodo('["2026-12-10 16:30:00+00","2026-12-10 17:00:00+00")')).toEqual({
      inizio: new Date('2026-12-10T16:30:00Z'),
      fine: new Date('2026-12-10T17:00:00Z'),
    });
    expect(leggiPeriodo('[2026-12-10T16:30:00.123456+01:00,2026-12-10T17:00:00+0100)')).toEqual({
      inizio: new Date('2026-12-10T15:30:00.123Z'),
      fine: new Date('2026-12-10T16:00:00Z'),
    });
  });

  it('rifiuta periodi illeggibili, vuoti o rovesciati', () => {
    for (const periodo of [
      null,
      42,
      '',
      'empty',
      '[,)',
      '["2026-12-10 17:00:00+00","2026-12-10 16:00:00+00")',
    ]) {
      expect(leggiPeriodo(periodo)).toBeNull();
    }
    expect(leggiIstante('ieri')).toBeNull();
  });

  const riga = {
    id: 'a1',
    periodo: '["2026-12-10 16:30:00+00","2026-12-10 17:00:00+00")',
    prezzo_centesimi: 2800,
    servizi: { nome: 'Sfumatura + barba', attivo: true },
    barbieri: { nome: 'Luigi' },
  };

  it('legge servizio, barbiere e se il servizio si prenota ancora', () => {
    const app = daRigaAppuntamento(riga);
    expect(app).toMatchObject({ inizio: new Date('2026-12-10T16:30:00Z'), servizioAttivo: true });
    expect(app && cosaAppuntamento(app)).toBe('Sfumatura + barba con Luigi');
  });

  it('servizio disattivato o nascosto dalla RLS: non si sposta dall’app', () => {
    const spento = daRigaAppuntamento({ ...riga, servizi: { nome: 'Sfumatura', attivo: false } });
    expect(spento?.servizioAttivo).toBe(false);
    expect(daRigaAppuntamento({ ...riga, servizi: null })?.servizioAttivo).toBe(false);
  });

  it('con barbiere o servizio disattivati usa un ripiego, mai un vuoto', () => {
    const senzaNomi = daRigaAppuntamento({ ...riga, servizi: null, barbieri: null });
    expect(senzaNomi && cosaAppuntamento(senzaNomi)).toBe('Il tuo appuntamento');
    const senzaBarbiere = daRigaAppuntamento({ ...riga, barbieri: { nome: '  ' } });
    expect(senzaBarbiere && cosaAppuntamento(senzaBarbiere)).toBe('Sfumatura + barba');
  });

  it('scrive il prezzo breve senza decimali inutili', () => {
    expect(prezzoBreve(2800)).toBe('28€');
    expect(prezzoBreve(1250)).toBe('12,50€');
    expect(prezzoBreve(0)).toBeUndefined();
    expect(prezzoBreve(Number.NaN)).toBeUndefined();
  });
});
