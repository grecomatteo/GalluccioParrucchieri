import { leggiData, validaPassword, validaRegistrazione } from '@/lib/accesso/validazione';

const oggi = new Date('2026-12-10T12:00:00Z');

const valida = {
  nome: ' Anna ',
  cognome: 'Rossi',
  email: ' Anna.Rossi@Example.com ',
  password: 'forbici2026',
  dataNascita: '12/05/1990',
  accettaTermini: true,
  consensoPromozioni: false,
};

describe('leggiData', () => {
  it('legge una data scritta come GG/MM/AAAA', () => {
    expect(leggiData('12/05/1990', oggi)).toBe('1990-05-12');
    expect(leggiData('1/2/2000', oggi)).toBe('2000-02-01');
  });

  it('rifiuta date impossibili, future o troppo vecchie', () => {
    expect(leggiData('31/02/1990', oggi)).toBeNull();
    expect(leggiData('12/05/2030', oggi)).toBeNull();
    expect(leggiData('12/05/1899', oggi)).toBeNull();
    expect(leggiData('1990-05-12', oggi)).toBeNull();
    expect(leggiData('', oggi)).toBeNull();
  });
});

describe('validaPassword', () => {
  it('chiede almeno 8 caratteri con lettere e numeri, come il server', () => {
    expect(validaPassword('forbici2026')).toBeNull();
    expect(validaPassword('corta1')).toMatch(/8 caratteri/);
    expect(validaPassword('sololettere')).toMatch(/lettere e numeri/);
    expect(validaPassword('12345678')).toMatch(/lettere e numeri/);
  });
});

describe('validaRegistrazione', () => {
  it('restituisce i dati puliti quando è tutto giusto', () => {
    const esito = validaRegistrazione(valida, oggi);

    expect(esito.errori).toEqual({});
    expect(esito.dati).toEqual({
      nome: 'Anna',
      cognome: 'Rossi',
      email: 'anna.rossi@example.com',
      password: 'forbici2026',
      dataNascita: '1990-05-12',
      consensoPromozioni: false,
    });
  });

  it('segnala ogni campo sbagliato con un messaggio in italiano', () => {
    const esito = validaRegistrazione(
      {
        nome: ' ',
        cognome: '',
        email: 'anna@',
        password: 'abc',
        dataNascita: '40/40/1990',
        accettaTermini: false,
        consensoPromozioni: true,
      },
      oggi,
    );

    expect(esito.dati).toBeNull();
    expect(Object.keys(esito.errori).sort()).toEqual(
      ['accettaTermini', 'cognome', 'dataNascita', 'email', 'nome', 'password'].sort(),
    );
    expect(esito.errori.accettaTermini).toMatch(/informativa/);
  });

  it('non rende obbligatorio il consenso alle promozioni', () => {
    expect(validaRegistrazione({ ...valida, consensoPromozioni: false }, oggi).dati).not.toBeNull();
    expect(
      validaRegistrazione({ ...valida, consensoPromozioni: true }, oggi).dati?.consensoPromozioni,
    ).toBe(true);
  });
});
