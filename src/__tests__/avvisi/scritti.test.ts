// Avvisi scritti a mano: lettura, limiti dentro e un passo fuori, momento nel fuso del salone, parole.
import {
  alleOre,
  comeArriva,
  daRigaScritto,
  erroreScritto,
  giaSalvato,
  primaMattina,
  programmatiDa,
  ritmoAvvisi,
  staPerPartire,
  testoDestinatari,
  testoRigaScritto,
  validaScritto,
  valoriScritto,
  type AvvisoScritto,
  type ValoriScritto,
} from '@/lib/gestionale';

const fuso = 'Europe/Rome';
const adesso = new Date('2026-12-26T10:00:00Z'); // le 11 in salone
const riga = {
  id: 'a1',
  titolo: 'Novità in vetrina',
  testo: 'Sono arrivate le cere nuove.',
  azione: 'vetrina',
  email: false,
  a_chi: 'tutti',
  settimane: null,
  barbiere_id: null,
  barbiere: null,
  invia_il: '2026-12-28T09:00:00.123456+00:00',
  stato: 'programmato',
  inviati: 0,
  saltati: 0,
  concluso_il: null,
  versione: 'v1',
};
const letto = (p: object = {}) => daRigaScritto({ ...riga, ...p }) as AvvisoScritto;
const nuovo: ValoriScritto = {
  ...valoriScritto(null, fuso, adesso),
  titolo: 'Novità in vetrina',
  testo: 'Sono arrivate le cere nuove.',
};
const valida = (p: Partial<ValoriScritto>, base: AvvisoScritto | null = null, ora = adesso) =>
  validaScritto(
    base,
    { ...(base ? valoriScritto(base, fuso, ora) : nuovo), ...p },
    fuso,
    ora,
    'r1',
  );

beforeEach(() => jest.useFakeTimers({ now: adesso }));
afterEach(() => jest.useRealTimers());

describe('lettura', () => {
  it('salta le righe rovinate e tiene le altre', () => {
    const rovinate = [
      null,
      'x',
      { ...riga, id: null },
      { ...riga, stato: 'altro' },
      { ...riga, a_chi: 'vip' },
      { ...riga, invia_il: 'domani' },
      { ...riga, versione: null },
    ];
    expect(programmatiDa([...rovinate, riga]).map((a) => a.id)).toEqual(['a1']);
    expect(programmatiDa(undefined)).toEqual([]);
  });
});

describe('controlli prima di partire', () => {
  it('un avviso nuovo parte di base domani alle 10 e porta la richiesta', () => {
    expect(valida({}).dati).toMatchObject({
      id: null,
      inviaIl: '2026-12-27T09:00:00.000Z',
      richiesta: 'r1',
      versione: null,
    });
  });

  it.each([
    [9 * 60 - 1, false],
    [9 * 60, true],
    [20 * 60 + 30, true],
    [20 * 60 + 31, false],
  ])('ora %i: %s', (ora, bene) => {
    expect(valida({ ora }).errori === null).toBe(bene);
  });

  it.each([
    ['2', false],
    ['3', true],
    ['40', true],
    ['41', false],
    ['', false],
    ['5,5', false],
    ['-5', false],
  ])('settimane "%s": %s', (settimane, bene) => {
    expect(valida({ gruppo: 'assenti', settimane }).errori === null).toBe(bene);
  });

  it('il gruppo scelto manda solo i suoi dati', () => {
    expect(valida({ gruppo: 'tutti', settimane: '5', barbiere: 'b1' }).dati?.aChi).toEqual({
      gruppo: 'tutti',
      settimane: null,
      barbiere: null,
    });
    expect(valida({ gruppo: 'barbiere' }).errori?.barbiere).toBe('Scegli di quale barbiere.');
  });

  it('un momento passato non parte, uno di oggi più tardi sì', () => {
    expect(valida({ giorno: '2026-12-26', ora: 10 * 60 }).errori?.quando).toMatch(/già passato/);
    expect(valida({ giorno: '2026-12-26', ora: 11 * 60 }).errori?.quando).toMatch(/già passato/);
    expect(valida({ giorno: '2026-12-26', ora: 11 * 60 + 15 }).errori).toBeNull();
  });

  it('"Adesso" guarda l’ora tra cinque minuti', () => {
    const alle = (iso: string) => valida({ subito: true }, null, new Date(iso)).errori?.quando;
    expect(alle('2026-12-26T07:54:00Z')).toMatch(/A quest’ora no/);
    expect(alle('2026-12-26T07:55:00Z')).toBeUndefined();
    expect(alle('2026-12-26T19:25:00Z')).toBeUndefined();
    expect(alle('2026-12-26T19:26:00Z')).toMatch(/A quest’ora no/);
    expect(valida({ subito: true }).dati?.inviaIl).toBeNull();
  });

  it('alle 20:30 contano anche i secondi, e un avviso ormai vicino non si cambia più', () => {
    const tardi = new Date('2026-12-26T19:25:12Z');
    expect(valida({ subito: true }, null, tardi).errori?.quando).toMatch(/A quest’ora no/);
    const ultimo = letto({ invia_il: '2026-12-26T19:30:00Z' });
    expect(valida({ titolo: 'Altro titolo' }, ultimo, tardi).errori?.quando).toMatch(
      /troppo tardi per cambiarlo/,
    );
    const prima = new Date('2026-12-26T19:24:00Z');
    expect(valida({ titolo: 'Altro titolo' }, ultimo, prima).errori).toBeNull();
  });

  it.each([
    ['2026-12-26T06:00:00Z', '2026-12-26'],
    ['2026-12-26T20:00:00Z', '2026-12-27'],
    ['2026-12-31T22:30:00Z', '2027-01-01'],
  ])('fuori orario propone le 9 del primo giorno buono (%s)', (ora, giorno) => {
    expect(primaMattina(new Date(ora), fuso)).toMatchObject({ giorno, ora: 540 });
    expect(primaMattina(adesso, fuso)).toBeNull();
  });

  it('"domani" è giusto anche nelle notti del cambio dell’ora', () => {
    const domani = (iso: string) => valoriScritto(null, fuso, new Date(iso)).giorno;
    expect(domani('2027-03-27T22:30:00Z')).toBe('2027-03-28');
    expect(domani('2026-10-24T22:15:00Z')).toBe('2026-10-26');
  });

  it('segue l’ora legale: le 10 dopo il cambio sono le 8 UTC', () => {
    expect(valida({ giorno: '2027-03-29' }).dati?.inviaIl).toBe('2027-03-29T08:00:00.000Z');
    expect(valida({ giorno: '2027-03-27' }).dati?.inviaIl).toBe('2027-03-27T09:00:00.000Z');
  });

  it('cambiando solo il testo il momento torna uguale, microsecondi compresi', () => {
    expect(valida({ titolo: 'Altro titolo' }, letto()).dati).toMatchObject({
      id: 'a1',
      inviaIl: riga.invia_il,
      richiesta: null,
      versione: 'v1',
    });
  });
});

describe('risposta persa su una modifica', () => {
  const dati = (p: Partial<ValoriScritto>, base = letto()) => {
    const d = valida(p, base).dati;
    if (!d) throw new Error('non valido');
    return d;
  };
  it('riconosce il proprio salvataggio, non quello di prima', () => {
    const d = dati({ titolo: 'Altro titolo' });
    expect(giaSalvato(letto({ titolo: 'Altro titolo', versione: 'v2' }), d)).toBe(true);
    expect(giaSalvato(letto(), d)).toBe(false);
  });
  it('rimandato e non arrivato: sta ancora per partire, quindi non è salvato', () => {
    const vicino = letto({ invia_il: '2026-12-26T10:03:00Z' });
    expect(giaSalvato(vicino, dati({ giorno: '2026-12-30' }, vicino))).toBe(false);
  });
  it('il database ha spostato avanti un avviso ormai vicino: è salvato', () => {
    const vicino = letto({ invia_il: '2026-12-26T10:03:00Z' });
    const d = dati({ titolo: 'Altro titolo' }, vicino);
    const dopo = letto({ titolo: 'Altro titolo', invia_il: '2026-12-26T10:05:00Z' });
    expect(giaSalvato(dopo, d)).toBe(true);
  });
});

describe('parole', () => {
  it('ogni stato ha la sua riga', () => {
    const testo = (p: object) => testoRigaScritto(letto(p), fuso, adesso);
    expect(testo({})).toBe('Lun 28 dicembre, 10:00 · a tutti');
    expect(testo({ invia_il: '2027-01-04T09:00:00Z', a_chi: 'assenti', settimane: 5 })).toBe(
      'Lun 4 gennaio 2027, 10:00 · a chi manca da 5 settimane',
    );
    expect(testo({ stato: 'in_invio' })).toBe('In invio · a tutti');
    const fine = { concluso_il: '2026-12-20T09:00:00Z' };
    expect(testo({ ...fine, stato: 'inviato', inviati: 1 })).toBe(
      'Inviato a 1 cliente · Dom 20 dicembre',
    );
    expect(testo({ ...fine, stato: 'annullato' })).toBe('Annullato · Dom 20 dicembre');
    expect(testo({ ...fine, stato: 'annullato', inviati: 80 })).toBe(
      'Fermato dopo 80 clienti · Dom 20 dicembre',
    );
    expect(testo({ ...fine, stato: 'non_inviato' })).toBe('Non inviato · Dom 20 dicembre');
    expect(alleOre(new Date('2026-12-26T10:00:00Z'), fuso)).toBe('alle 11:00');
  });

  it('conta: nessuno, uno, tutti al limite, email che non bastano', () => {
    const conto = {
      destinatari: 0,
      conNotifica: 0,
      soloEmail: 0,
      emailInTempo: 0,
      giaAlLimite: 0,
      senzaConsenso: 0,
    };
    const tutti = { gruppo: 'tutti', settimane: null, barbiere: null } as const;
    expect(testoDestinatari(conto, tutti, false, 2)).toMatch(/^Adesso non lo riceve nessuno/);
    expect(testoDestinatari({ ...conto, destinatari: 1, conNotifica: 1 }, tutti, false, 2)).toBe(
      'Adesso lo riceve 1 cliente.',
    );
    expect(testoDestinatari({ ...conto, giaAlLimite: 40 }, tutti, false, 2)).toMatch(
      /40 hanno già avuto 2 avvisi in 30 giorni e lo saltano\.$/,
    );
    const email = { ...conto, destinatari: 100, conNotifica: 40, soloEmail: 50, emailInTempo: 20 };
    expect(testoDestinatari(email, tutti, true, 2)).toBe(
      'Adesso lo ricevono 100 clienti. 40 con una notifica. 50 solo per email, ma ne partono in tempo 20. 10 solo aprendo l’app.',
    );
  });

  it('la conferma dice anche quante email partono, se sono accese', () => {
    const conto = {
      destinatari: 5,
      conNotifica: 3,
      soloEmail: 2,
      emailInTempo: 2,
      giaAlLimite: 0,
      senzaConsenso: 1,
    };
    expect(comeArriva(conto, true)).toBe('3 con una notifica. 2 per email.');
    expect(comeArriva({ ...conto, emailInTempo: 1 }, true)).toBe(
      '3 con una notifica. 2 solo per email, ma ne partono in tempo 1.',
    );
    expect(comeArriva(conto, false)).toBe('3 con una notifica.');
    expect(comeArriva({ ...conto, conNotifica: 0, soloEmail: 0 }, true)).toBe(
      'Nessuno con una notifica.',
    );
  });

  it('rilegge spesso solo quando qualcosa si muove', () => {
    expect(ritmoAvvisi({ programmati: [] })).toBe(false);
    expect(ritmoAvvisi({ programmati: [letto()] })).toBeGreaterThanOrEqual(3_600_000);
    // Tra venti minuti: si rilegge quando comincia a essere vicino.
    const dopo = letto({ invia_il: '2026-12-26T10:20:00Z' });
    expect(ritmoAvvisi({ programmati: [letto(), dopo] })).toBe(14 * 60_000 + 1000);
    const vicino = letto({ invia_il: '2026-12-26T10:06:00Z' });
    expect(staPerPartire(vicino, adesso)).toBe(true);
    expect(ritmoAvvisi({ programmati: [vicino] })).toBe(15_000);
    expect(
      ritmoAvvisi({ programmati: [letto({ stato: 'in_invio', invia_il: riga.invia_il })] }),
    ).toBe(15_000);
    const lungo = letto({ stato: 'in_invio', invia_il: '2026-12-26T09:00:00Z' });
    expect(ritmoAvvisi({ programmati: [lungo] })).toBe(60_000);
  });

  it('gli errori del database vanno al posto giusto', () => {
    const e = (hint: string) => erroreScritto({ code: 'P0001', hint });
    expect(e('ora_non_valida')).toMatchObject({ azione: 'campo', campo: 'quando' });
    expect(e('barbiere_non_valido')).toMatchObject({ azione: 'campo', campo: 'barbiere' });
    expect(e('contenuto_cambiato').azione).toBe('ricarica');
    expect(e('troppi_avvisi').azione).toBe('avviso');
    expect(erroreScritto(new TypeError('Network request failed')).azione).toBe('incerto');
    // Un errore tecnico con un codice non dice niente dei tentativi di prima.
    for (const code of ['57014', '40P01', '53300', 'PGRST003']) {
      expect(erroreScritto({ code }).azione).toBe('incerto');
    }
  });
});
