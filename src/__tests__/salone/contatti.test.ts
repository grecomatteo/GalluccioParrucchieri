import {
  collegamentiContatti,
  daRigaContatti,
  indirizzoCompleto,
  telefonoLeggibile,
  type RigaContatti,
} from '@/lib/salone';

const vuota: RigaContatti = {
  indirizzo: null,
  citta: null,
  telefono: null,
  whatsapp: null,
  instagram: null,
  latitudine: null,
  longitudine: null,
};

const completa: RigaContatti = {
  indirizzo: 'Via di Prova 1',
  citta: '00000 Città di Prova',
  telefono: '+390000000000',
  whatsapp: '+390000000001',
  instagram: 'salone.di.prova',
  latitudine: 41.9,
  longitudine: 12.5,
};

describe('contatti del salone', () => {
  it('costruisce solo collegamenti https e tel', () => {
    const c = collegamentiContatti(daRigaContatti(completa), 'android');
    expect(c).toEqual({
      whatsapp: 'https://wa.me/390000000001',
      telefono: 'tel:+390000000000',
      mappa:
        'https://www.google.com/maps/search/?api=1&query=Via%20di%20Prova%201%2C%2000000%20Citt%C3%A0%20di%20Prova',
      instagram: 'https://instagram.com/salone.di.prova',
    });
    for (const url of Object.values(c)) expect(url).toMatch(/^(https:\/\/|tel:\+)/);
  });

  it('su iPhone apre Mappe di Apple sull’indirizzo, senza coordinate che spostano il punto (P2)', () => {
    expect(collegamentiContatti(daRigaContatti(completa), 'ios').mappa).toBe(
      'https://maps.apple.com/?q=Via%20di%20Prova%201%2C%2000000%20Citt%C3%A0%20di%20Prova',
    );
  });

  it('senza indirizzo usa le coordinate', () => {
    const soloPunto = daRigaContatti({ ...completa, indirizzo: null, citta: null });
    expect(collegamentiContatti(soloPunto, 'android').mappa).toBe(
      'https://www.google.com/maps/search/?api=1&query=41.9%2C12.5',
    );
    expect(collegamentiContatti(soloPunto, 'ios').mappa).toBe(
      'https://maps.apple.com/?q=41.9%2C12.5',
    );
  });

  it('sul sito usa Google Maps', () => {
    expect(collegamentiContatti(daRigaContatti(completa), 'web').mappa).toContain(
      'https://www.google.com/maps/',
    );
  });

  it('senza contatti non mostra nessuna tessera', () => {
    expect(collegamentiContatti(daRigaContatti(vuota), 'ios')).toEqual({});
    expect(indirizzoCompleto(daRigaContatti(vuota))).toBeNull();
  });

  it('con contatti parziali mostra solo quelli che ci sono', () => {
    const c = collegamentiContatti(
      daRigaContatti({ ...vuota, indirizzo: 'Via Roma 1' }),
      'android',
    );
    expect(Object.keys(c)).toEqual(['mappa']);
    expect(c.mappa).toContain('Via%20Roma%201');
  });

  it('scarta valori non validi invece di aprire un collegamento strano', () => {
    const contatti = daRigaContatti({
      ...vuota,
      telefono: '0612345678',
      whatsapp: '+39 06 1234',
      instagram: 'salone/../admin',
      latitudine: 91,
      longitudine: 12,
    });
    expect(contatti).toMatchObject({
      telefono: null,
      whatsapp: null,
      instagram: null,
      posizione: null,
    });
    expect(daRigaContatti({ ...vuota, instagram: '.salone' }).instagram).toBeNull();
    expect(daRigaContatti({ ...vuota, instagram: '@salone' }).instagram).toBe('salone');
    expect(daRigaContatti({ ...vuota, latitudine: 41 }).posizione).toBeNull();
  });

  it('tratta i testi di soli spazi come mancanti', () => {
    expect(daRigaContatti({ ...vuota, indirizzo: '   ', citta: ' Roma ' })).toMatchObject({
      indirizzo: null,
      citta: 'Roma',
    });
  });
});

describe('telefonoLeggibile', () => {
  it.each([
    ['+393331234567', '+39 333 123 4567'],
    ['+39333123456', '+39 333 123 456'],
    ['+390612345678', '+39 0612345678'],
    ['+41791234567', '+41791234567'],
  ])('%s → %s', (numero, atteso) => {
    expect(telefonoLeggibile(numero)).toBe(atteso);
  });
});
