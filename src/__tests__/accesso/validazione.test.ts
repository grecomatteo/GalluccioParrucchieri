import {
  erroreDataNascita,
  erroreEtaMinima,
  byteUtf8,
  formattaData,
  leggiData,
  validaPassword,
  validaRegistrazione,
} from '@/lib/accesso/validazione';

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

  it('rifiuta oltre 72 byte, il limite di Auth, contando i byte e non i caratteri', () => {
    expect(validaPassword('a1' + 'x'.repeat(70))).toBeNull();
    expect(validaPassword('a1' + 'x'.repeat(71))).toMatch(/troppo lunga/);
    // 36 "è" sono 36 caratteri ma 72 byte: con le cifre si passa il limite.
    expect(validaPassword('è'.repeat(36) + '1')).toMatch(/troppo lunga/);
    expect(validaPassword('✂️'.repeat(5) + 'a1')).toBeNull();
  });

  it('conta i byte come UTF-8', () => {
    for (const testo of ['', 'abc', 'Niccolò', '日本', '💈✂️']) {
      expect(byteUtf8(testo)).toBe(new TextEncoder().encode(testo).length);
    }
  });
});

describe('leggiData, confini', () => {
  it('accetta chi compie 14 anni oggi e non chi li compie domani, nel giorno italiano', () => {
    // 10/12 alle 00:30 in Italia sono ancora le 23:30 del 9/12 in UTC.
    const mezzanotteItaliana = new Date('2026-12-09T23:30:00Z');
    expect(leggiData('10/12/2012', mezzanotteItaliana, 'Europe/Rome')).toBe('2012-12-10');
    expect(leggiData('11/12/2012', mezzanotteItaliana, 'Europe/Rome')).toBeNull();
    expect(leggiData('10/12/2012', mezzanotteItaliana, 'UTC')).toBeNull();
  });

  it('nato il 29 febbraio: 14 anni dal primo marzo se l’anno non è bisestile', () => {
    expect(leggiData('29/02/2012', new Date('2026-02-28T12:00:00Z'))).toBeNull();
    expect(leggiData('29/02/2012', new Date('2026-03-01T12:00:00Z'))).toBe('2012-02-29');
    expect(leggiData('28/02/2014', new Date('2028-02-29T12:00:00Z'))).toBe('2014-02-28');
    expect(leggiData('01/03/2014', new Date('2028-02-29T12:00:00Z'))).toBeNull();
  });

  it('dice perché: sotto i 14 anni, nel futuro o nata oggi', () => {
    const errore = (testo: string) => erroreDataNascita(testo, 'formato', oggi);
    expect(errore('10/12/2016')).toBe(erroreEtaMinima);
    expect(errore('10/12/2026')).toBe(erroreEtaMinima);
    expect(errore('11/12/2026')).toMatch(/futuro/);
    expect(errore('10/12/2012')).toBeNull();
  });

  it('accetta il 29 febbraio solo negli anni bisestili', () => {
    expect(leggiData('29/02/2000', oggi)).toBe('2000-02-29');
    expect(leggiData('29/02/1900', oggi)).toBeNull();
    expect(leggiData('29/02/2023', oggi)).toBeNull();
  });

  it('accetta il primo giorno ammesso dal database e niente prima', () => {
    expect(leggiData('01/01/1900', oggi)).toBe('1900-01-01');
    expect(leggiData('31/12/1899', oggi)).toBeNull();
  });

  it('rifiuta giorni e mesi zero, cifre in più e caratteri strani', () => {
    for (const testo of [
      '00/05/1990',
      '12/00/1990',
      '012/05/1990',
      '12/05/01990',
      '1٢/05/1990',
      '12.05.1990',
    ]) {
      expect(leggiData(testo, oggi)).toBeNull();
    }
  });
});

describe('formattaData', () => {
  it('mette le barre mentre si scrivono le cifre', () => {
    expect(formattaData('1')).toBe('1');
    expect(formattaData('12')).toBe('12');
    expect(formattaData('120')).toBe('12/0');
    expect(formattaData('1205')).toBe('12/05');
    expect(formattaData('120519')).toBe('12/05/19');
    expect(formattaData('12051990')).toBe('12/05/1990');
  });

  it('tiene solo le cifre e al massimo otto', () => {
    expect(formattaData('12/05/1990')).toBe('12/05/1990');
    expect(formattaData('12-05-1990')).toBe('12/05/1990');
    expect(formattaData('120519901')).toBe('12/05/1990');
    expect(formattaData('ab')).toBe('');
  });

  it('cancellando la barra non la rimette subito', () => {
    // Da "12/0" si cancella lo 0: resta "12/", e un'altra cancellazione dà "12".
    expect(formattaData('12/')).toBe('12/');
    expect(formattaData('12/05/')).toBe('12/05/');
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
    expect(esito.errori.accettaTermini).toMatch(/accetta i termini/);
  });

  it('la data di nascita non è obbligatoria: vuota (o solo spazi) diventa null', () => {
    for (const dataNascita of ['', '   ']) {
      const esito = validaRegistrazione({ ...valida, dataNascita }, oggi);
      expect(esito.errori).toEqual({});
      expect(esito.dati?.dataNascita).toBeNull();
    }
  });

  it('una data scritta ma sbagliata resta un errore', () => {
    for (const dataNascita of ['12/05', '31/02/1990', '12/05/2030', 'ieri']) {
      const esito = validaRegistrazione({ ...valida, dataNascita }, oggi);
      expect(esito.dati).toBeNull();
      expect(esito.errori.dataNascita).toBeDefined();
    }
  });

  it('una data a metà scritta dalla tastiera con le barre in fondo è un errore, non vuota', () => {
    expect(
      validaRegistrazione({ ...valida, dataNascita: '12/' }, oggi).errori.dataNascita,
    ).toBeDefined();
  });

  it('non rende obbligatorio il consenso alle promozioni', () => {
    expect(validaRegistrazione({ ...valida, consensoPromozioni: false }, oggi).dati).not.toBeNull();
    expect(
      validaRegistrazione({ ...valida, consensoPromozioni: true }, oggi).dati?.consensoPromozioni,
    ).toBe(true);
  });
});

describe('erroreDataNascita: dice cosa correggere', () => {
  const oggi = new Date(2026, 11, 11, 12);
  const formato = 'Scrivi la data come GG/MM/AAAA.';

  it.each([
    ['09/03/2001', null],
    ['11/12/2012', null],
    ['12/12/2012', erroreEtaMinima],
    ['11/12/2026', erroreEtaMinima],
    ['9-3-2001', formato],
    ['', formato],
    ['31/02/2000', 'Questa data non esiste: controlla giorno e mese.'],
    ['29/02/2025', 'Questa data non esiste: controlla giorno e mese.'],
    ['00/01/2000', 'Questa data non esiste: controlla giorno e mese.'],
    ['12/12/2026', 'La data di nascita non può essere nel futuro.'],
    ['01/01/2099', 'La data di nascita non può essere nel futuro.'],
    ['31/12/1899', "Controlla l'anno di nascita."],
  ])('%s → %s', (testo, atteso) => {
    expect(erroreDataNascita(testo, formato, oggi)).toBe(atteso);
  });

  it('la registrazione usa la frase giusta per una data futura', () => {
    const esito = validaRegistrazione(
      {
        nome: 'Anna',
        cognome: 'Bianchi',
        email: 'anna@esempio.it',
        password: 'password1',
        dataNascita: '01/01/2030',
        accettaTermini: true,
        consensoPromozioni: false,
      },
      oggi,
    );
    expect(esito.errori.dataNascita).toBe('La data di nascita non può essere nel futuro.');
  });
});
