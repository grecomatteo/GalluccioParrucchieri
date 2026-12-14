import {
  giornoEMese,
  limitiRegole,
  nomeInstagram,
  numeroInternazionale,
  oraDelGiorno,
  posizioneDaTesto,
  rigaPulita,
  testoGiornoEMese,
  testoPosizione,
  validaContatti,
  validaRegole,
  type ContattiGrezzi,
  type RegoleGrezze,
} from '@/lib/gestionale';

const contattiVuoti: ContattiGrezzi = {
  indirizzo: '',
  citta: '',
  telefono: '',
  whatsapp: '',
  instagram: '',
  posizione: '',
  patronoNome: '',
  patronoGiorno: '',
};

const regole: RegoleGrezze = {
  passoMinuti: '15',
  giorniPrenotabili: '60',
  minutiPreavviso: '30',
  oreLimiteModifica: '3',
  maxModificheGiornaliere: '10',
  oraPromemoriaGiornoPrima: '18:00',
  minutiPromemoriaPrima: '60',
};

// Gli stessi controlli del database (0013): ogni valore che l'app accetta, il database lo accetta.
const E164 = /^\+[1-9][0-9]{7,14}$/;
const INSTAGRAM = (t: string) => /^[A-Za-z0-9._]{1,30}$/.test(t) && !/^\.|\.$|\.\./.test(t);

describe('numeri di telefono', () => {
  it.each([
    ['333 123 4567', '+393331234567'],
    ['+39 333 123 4567', '+393331234567'],
    ['0039 333-123-4567', '+393331234567'],
    ['(089) 123.4567', '+390891234567'],
    ['081/123 4567', '+390811234567'],
    ['+44 20 7946 0958', '+442079460958'],
    ['\u00a0333\u00a01234567 ', '+393331234567'],
  ])('"%s" diventa %s', (scritto, atteso) => {
    expect(numeroInternazionale(scritto)).toBe(atteso);
    expect(atteso).toMatch(E164);
  });

  it('vuoto è "nessun numero"', () => {
    expect(numeroInternazionale('  ')).toBeNull();
  });

  it.each(['12ab', '+0123456789', '+39', '123', '+3933312345678901234', '1234567890', '++39333'])(
    'rifiuta "%s"',
    (scritto) => {
      expect(numeroInternazionale(scritto)).toBeUndefined();
    },
  );

  // Il prefisso scritto senza "+" non diventa un numero valido ma sbagliato ("+3939…").
  it.each(['39 333 123 4567', '393331234567', '33312345678901', '0123', '44 20 7946 0958'])(
    'senza prefisso e lunghezza non italiana: chiede il prefisso ("%s")',
    (scritto) => {
      expect(numeroInternazionale(scritto)).toBeUndefined();
    },
  );

  it.each([
    ['333 123 456', '+39333123456'],
    ['06 123456', '+3906123456'],
    ['0828 1234567', '+3908281234567'],
  ])('cellulari e fissi italiani di ogni lunghezza: "%s" diventa %s', (scritto, atteso) => {
    expect(numeroInternazionale(scritto)).toBe(atteso);
    expect(atteso).toMatch(E164);
  });
});

describe('Instagram', () => {
  it.each([
    ['galluccioparrucchieri', 'galluccioparrucchieri'],
    ['@galluccio.parrucchieri', 'galluccio.parrucchieri'],
    ['https://www.instagram.com/galluccio_parrucchieri/?hl=it', 'galluccio_parrucchieri'],
    ['instagram.com/salone', 'salone'],
    ['https://m.instagram.com/salone/', 'salone'],
    [' @salone ', 'salone'],
  ])('"%s" diventa %s', (scritto, atteso) => {
    expect(nomeInstagram(scritto)).toBe(atteso);
    expect(INSTAGRAM(atteso)).toBe(true);
  });

  it.each(['.salone', 'salone.', 'sal..one', 'nome con spazi', 'a'.repeat(31), '@', 'è-salone'])(
    'rifiuta "%s"',
    (scritto) => {
      expect(nomeInstagram(scritto)).toBeUndefined();
    },
  );

  it.each([
    'https://www.instagram.com/p/C1a2b3c4d5e/',
    'instagram.com/reel/C1a2b3c4d5e',
    'https://instagram.com/stories/salone/123',
  ])('il collegamento a un post, un reel o una storia non è un profilo: "%s"', (scritto) => {
    expect(nomeInstagram(scritto)).toBeUndefined();
  });
});

describe('posizione sulla mappa', () => {
  it('legge le coordinate copiate da Google Maps', () => {
    expect(posizioneDaTesto('40.78123, 14.63745')).toEqual({
      latitudine: 40.78123,
      longitudine: 14.63745,
    });
    expect(posizioneDaTesto('-33.8688;151.2093')).toEqual({
      latitudine: -33.8688,
      longitudine: 151.2093,
    });
    expect(posizioneDaTesto('40.7 14.6')).toEqual({ latitudine: 40.7, longitudine: 14.6 });
  });

  it.each([
    ['40.78123° N, 14.63745° E', 40.78123, 14.63745],
    ['40,78123° N, 14,63745° E', 40.78123, 14.63745],
    ['33.8688° S 151.2093° E', -33.8688, 151.2093],
    ['40.4168 N, 3.7038 O', 40.4168, -3.7038],
    ['40.7128°N 74.0060°W', 40.7128, -74.006],
  ])('legge le coordinate con i punti cardinali (Mappe di Apple): "%s"', (scritto, lat, lon) => {
    expect(posizioneDaTesto(scritto)).toEqual({ latitudine: lat, longitudine: lon });
  });

  it('vuota è "nessuna posizione", e il testo torna uguale', () => {
    expect(posizioneDaTesto('')).toBeNull();
    expect(testoPosizione(null, null)).toBe('');
    expect(posizioneDaTesto(testoPosizione(40.78123, 14.63745))).toEqual({
      latitudine: 40.78123,
      longitudine: 14.63745,
    });
  });

  it.each([
    '91, 10',
    '10, 181',
    '40,7, 14,6',
    'Via Roma',
    '40.7',
    'NaN, NaN',
    'Infinity, 1',
    '91° N, 10° E',
    '-40.7° N, 14.6° E',
    '40.7° E, 14.6° N',
  ])('rifiuta "%s"', (scritto) => {
    expect(posizioneDaTesto(scritto)).toBeUndefined();
  });
});

describe('righe di testo', () => {
  it('un indirizzo incollato su due righe diventa una riga sola, senza invisibili', () => {
    expect(rigaPulita('Via Vanvitelli 2\n84085\u200b Mercato\u2028San Severino\u202e')).toBe(
      'Via Vanvitelli 2 84085 Mercato San Severino',
    );
    expect(rigaPulita(' \t\u200b ')).toBeNull();
  });
});

describe('validaContatti', () => {
  it('tutto vuoto è ammesso: un contatto vuoto non compare', () => {
    expect(validaContatti(contattiVuoti)).toEqual({
      valori: {
        indirizzo: null,
        citta: null,
        telefono: null,
        whatsapp: null,
        instagram: null,
        latitudine: null,
        longitudine: null,
        patronoNome: null,
        patronoGiorno: null,
        patronoMese: null,
      },
      errori: null,
    });
  });

  it('ogni campo sbagliato ha il suo errore', () => {
    const esito = validaContatti({
      indirizzo: 'a'.repeat(201),
      citta: 'b'.repeat(81),
      telefono: '12ab',
      whatsapp: '+0',
      instagram: 'sal..one',
      posizione: '200, 200',
      patronoNome: 'S'.repeat(61),
      patronoGiorno: '31/04',
    });
    expect(esito.valori).toBeNull();
    expect(Object.keys(esito.errori ?? {}).sort()).toEqual(
      [
        'citta',
        'indirizzo',
        'instagram',
        'patronoGiorno',
        'patronoNome',
        'posizione',
        'telefono',
        'whatsapp',
      ].sort(),
    );
  });

  it('ai limiti esatti passa', () => {
    const esito = validaContatti({
      ...contattiVuoti,
      indirizzo: 'a'.repeat(200),
      citta: 'b'.repeat(80),
    });
    expect(esito.errori).toBeNull();
  });
});

describe('santo patrono', () => {
  it.each([
    ['19/09', { giorno: 19, mese: 9 }],
    ['19/9', { giorno: 19, mese: 9 }],
    ['1.5', { giorno: 1, mese: 5 }],
    ['29/02', { giorno: 29, mese: 2 }],
    ['31-12', { giorno: 31, mese: 12 }],
  ])('"%s" si legge', (scritto, atteso) => {
    expect(giornoEMese(scritto)).toEqual(atteso);
    expect(giornoEMese(testoGiornoEMese(atteso.giorno, atteso.mese))).toEqual(atteso);
  });

  it.each(['30/02', '31/04', '0/5', '12/13', '19 settembre', '19/09/2027'])(
    'rifiuta "%s"',
    (scritto) => {
      expect(giornoEMese(scritto)).toBeUndefined();
    },
  );

  it('senza data il campo è vuoto, anche se la risposta non ha le colonne', () => {
    expect(testoGiornoEMese(null, null)).toBe('');
    expect(testoGiornoEMese(undefined as never, undefined as never)).toBe('');
    expect(testoPosizione(undefined as never, undefined as never)).toBe('');
  });

  it('nome e giorno insieme, o nessuno dei due (vincolo patrono_completo)', () => {
    const conNome = validaContatti({ ...contattiVuoti, patronoNome: 'San Matteo' });
    expect(conNome.errori?.patronoGiorno).toMatch(/anche il giorno/);
    const conGiorno = validaContatti({ ...contattiVuoti, patronoGiorno: '21/09' });
    expect(conGiorno.errori?.patronoNome).toMatch(/anche il nome/);
    expect(
      validaContatti({ ...contattiVuoti, patronoNome: ' San Matteo ', patronoGiorno: '21/9' })
        .valori,
    ).toMatchObject({ patronoNome: 'San Matteo', patronoGiorno: 21, patronoMese: 9 });
  });
});

describe('validaRegole', () => {
  it('i valori di partenza passano', () => {
    expect(validaRegole(regole)).toEqual({
      valori: {
        passoMinuti: 15,
        giorniPrenotabili: 60,
        minutiPreavviso: 30,
        oreLimiteModifica: 3,
        maxModificheGiornaliere: 10,
        oraPromemoriaGiornoPrima: '18:00',
        minutiPromemoriaPrima: 60,
      },
      errori: null,
    });
  });

  it('il limite di disdetta vuoto vuol dire "fino all\'inizio"', () => {
    expect(validaRegole({ ...regole, oreLimiteModifica: ' ' }).valori?.oreLimiteModifica).toBe(
      null,
    );
  });

  it.each(Object.entries(limitiRegole))(
    '%s: i limiti del database sono dentro, un passo fuori no',
    (nome, { min, max }) => {
      const campo = nome as keyof typeof limitiRegole;
      // Il preavviso più lungo ha bisogno di abbastanza giorni prenotabili.
      const base = { ...regole, giorniPrenotabili: '365' };
      expect(validaRegole({ ...base, [campo]: String(min) }).errori).toBeNull();
      expect(validaRegole({ ...base, [campo]: String(max) }).errori).toBeNull();
      if (min > 0)
        expect(validaRegole({ ...base, [campo]: String(min - 1) }).errori).toHaveProperty(campo);
      expect(validaRegole({ ...base, [campo]: String(max + 1) }).errori).toHaveProperty(campo);
    },
  );

  it.each(['abc', '-5', '1.5', '1e3', ''])('rifiuta "%s" nei numeri', (scritto) => {
    expect(validaRegole({ ...regole, passoMinuti: scritto }).errori).toHaveProperty('passoMinuti');
  });

  it('il preavviso deve stare dentro i giorni prenotabili (vincolo del database)', () => {
    const esito = validaRegole({ ...regole, giorniPrenotabili: '1', minutiPreavviso: '1440' });
    expect(esito.errori?.minutiPreavviso).toMatch(/meno dei giorni/);
    expect(
      validaRegole({ ...regole, giorniPrenotabili: '1', minutiPreavviso: '1439' }).errori,
    ).toBeNull();
  });

  it.each([
    ['18', '18:00'],
    ['8.30', '08:30'],
    ['0730', '07:30'],
    ['23:59', '23:59'],
    ['0:00', '00:00'],
  ])('l\'ora "%s" diventa %s', (scritto, atteso) => {
    expect(oraDelGiorno(scritto)).toBe(atteso);
  });

  it.each(['24:00', '18:60', '18:5', 'sei', '', '-1'])('rifiuta l\'ora "%s"', (scritto) => {
    expect(oraDelGiorno(scritto)).toBeNull();
    expect(validaRegole({ ...regole, oraPromemoriaGiornoPrima: scritto }).errori).toHaveProperty(
      'oraPromemoriaGiornoPrima',
    );
  });
});
