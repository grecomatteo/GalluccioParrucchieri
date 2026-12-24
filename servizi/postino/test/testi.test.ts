import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allOra,
  finoAl,
  giorno,
  quando,
  testoPush,
  TIPI_NOTIFICA,
  testoEmailGiornata,
  testoGiornata,
  testoPremio,
} from '../src/testi.ts';

const ROMA = 'Europe/Rome';
const d = (iso: string) => new Date(iso);

test('oggi, domani e date lontane nel fuso del salone', () => {
  const adesso = d('2026-12-11T09:00:00Z'); // venerdì 11 dicembre, 10:00 a Roma
  assert.equal(quando(d('2026-12-11T16:30:00Z'), adesso, ROMA), 'oggi alle 17:30');
  assert.equal(quando(d('2026-12-12T16:30:00Z'), adesso, ROMA), 'domani alle 17:30');
  assert.equal(quando(d('2026-12-15T09:05:00Z'), adesso, ROMA), 'martedì 15 dicembre alle 10:05');
});

test('dopo la mezzanotte di Roma ma prima di quella di UTC, è già il giorno dopo', () => {
  const adesso = d('2026-12-11T23:30:00Z'); // 00:30 di sabato 12 a Roma
  assert.equal(giorno(d('2026-12-12T16:30:00Z'), adesso, ROMA), 'oggi');
  assert.equal(giorno(d('2026-12-13T08:00:00Z'), adesso, ROMA), 'domani');
});

test("ora legale: sabato per la domenica del cambio, l'ora resta quella locale", () => {
  // Domenica 29 marzo 2026 si passa all'ora legale: le 17:30 locali sono le 15:30 UTC.
  const adesso = d('2026-03-28T17:00:00Z'); // sabato, 18:00 a Roma (promemoria del giorno prima)
  assert.equal(quando(d('2026-03-29T15:30:00Z'), adesso, ROMA), 'domani alle 17:30');
  // Domenica 25 ottobre 2026 si torna all'ora solare: le 17:30 locali sono le 16:30 UTC.
  const sabato = d('2026-10-24T16:00:00Z');
  assert.equal(quando(d('2026-10-25T16:30:00Z'), sabato, ROMA), 'domani alle 17:30');
});

test('un altro anno si scrive per intero', () => {
  const adesso = d('2026-12-30T10:00:00Z');
  assert.equal(quando(d('2027-01-04T08:00:00Z'), adesso, ROMA), 'lunedì 4 gennaio 2027 alle 9:00');
});

test("all'una, alle undici, a mezzanotte", () => {
  assert.equal(allOra(d('2026-12-11T00:30:00Z'), ROMA), "all'1:30");
  assert.equal(allOra(d('2026-12-11T10:00:00Z'), ROMA), "all'11:00");
  assert.equal(allOra(d('2026-12-10T23:00:00Z'), ROMA), 'alle 0:00');
});

test('un salone in un altro fuso usa il suo', () => {
  const adesso = d('2026-12-11T09:00:00Z');
  assert.equal(quando(d('2026-12-11T22:30:00Z'), adesso, 'America/New_York'), 'oggi alle 17:30');
});

test('i testi di ogni tipo', () => {
  const adesso = d('2026-12-11T09:00:00Z');
  const base = {
    inizio: d('2026-12-12T16:30:00Z'),
    servizio: 'Taglio',
    barbiere: 'Luigi',
    fusoOrario: ROMA,
  };
  const testi = Object.fromEntries(
    TIPI_NOTIFICA.map((tipo) => [tipo, testoPush({ ...base, tipo }, adesso)]),
  );
  assert.deepEqual(testi, {
    confermata: {
      titolo: 'Prenotazione confermata',
      corpo: 'Taglio con Luigi, domani alle 17:30.',
    },
    spostata: {
      titolo: 'Appuntamento spostato',
      corpo: 'Taglio con Luigi, ora è domani alle 17:30.',
    },
    disdetta: {
      titolo: 'Appuntamento disdetto',
      corpo: 'Hai disdetto: Taglio con Luigi, domani alle 17:30.',
    },
    annullata_dal_salone: {
      titolo: "Il salone ha annullato l'appuntamento",
      corpo: "Taglio con Luigi, domani alle 17:30. Apri l'app per scegliere un altro orario.",
    },
    annullata_per_chiusura: {
      titolo: 'Appuntamento annullato',
      corpo:
        "Domani Luigi non c'è: salta il tuo appuntamento delle 17:30 (Taglio). Riprenota dall'app o chiamaci.",
    },
    modificata_dal_salone: {
      titolo: "Il salone ha cambiato l'appuntamento",
      corpo: 'Taglio con Luigi, domani alle 17:30.',
    },
    promemoria_giorno_prima: { titolo: 'Ci vediamo domani', corpo: 'Taglio con Luigi alle 17:30.' },
    promemoria_ora_prima: { titolo: 'Ci vediamo domani', corpo: 'Taglio con Luigi alle 17:30.' },
    staff_nuova: { titolo: 'Nuova prenotazione', corpo: 'Un cliente, domani alle 17:30, Taglio.' },
    staff_spostata: { titolo: 'Spostato da Un cliente', corpo: 'Taglio, ora è domani alle 17:30.' },
    staff_disdetta: { titolo: 'Disdetto da Un cliente', corpo: 'Taglio, domani alle 17:30.' },
    serie_creata: {
      titolo: 'Appuntamento fisso',
      corpo: 'Ogni sabato alle 17:30 con Luigi (Taglio). Il primo: domani.',
    },
    serie_cambiata: {
      titolo: 'Appuntamento fisso cambiato',
      corpo: 'Ora è ogni sabato alle 17:30 con Luigi (Taglio). Il primo: domani.',
    },
    serie_fermata: {
      titolo: 'Appuntamento fisso finito',
      corpo:
        "Il salone ha tolto il tuo appuntamento fisso con Luigi (ogni sabato alle 17:30), da domani in poi. Per prenotare apri l'app o chiamaci.",
    },
  });
});

test('appuntamento fisso: cadenza, fine nello stesso anno o in un altro, ora legale', () => {
  const adesso = d('2026-12-11T09:00:00Z');
  const base = {
    tipo: 'serie_creata' as const,
    inizio: d('2026-12-17T11:30:00Z'),
    servizio: 'Taglio',
    barbiere: 'Luigi',
    fusoOrario: ROMA,
  };
  assert.equal(
    testoPush({ ...base, serie: { ogniSettimane: 1, finoAl: '2027-06-24' } }, adesso).corpo,
    'Ogni giovedì alle 12:30 con Luigi (Taglio), fino al 24 giugno 2027. Il primo: giovedì 17 dicembre.',
  );
  assert.equal(
    testoPush(
      { ...base, tipo: 'serie_cambiata', serie: { ogniSettimane: 2, finoAl: '2026-12-31' } },
      adesso,
    ).corpo,
    'Ora è ogni 2 settimane, il giovedì alle 12:30 con Luigi (Taglio), fino al 31 dicembre. Il primo: giovedì 17 dicembre.',
  );
  // In estate l'ora UTC è un'altra, quella del salone no.
  assert.equal(
    testoPush(
      {
        ...base,
        inizio: d('2027-06-24T10:30:00Z'),
        serie: { ogniSettimane: 1, finoAl: '2027-06-24' },
      },
      adesso,
    ).corpo,
    'Ogni giovedì alle 12:30 con Luigi (Taglio), fino al 24 giugno 2027. Il primo: giovedì 24 giugno 2027.',
  );
});

test("elisioni: all'8, all'11, all'1, anche nella fine dell'appuntamento fisso", () => {
  const adesso = d('2026-12-11T09:00:00Z');
  const ora = (iso: string) => allOra(d(iso), ROMA);
  assert.equal(ora('2026-12-17T00:30:00Z'), "all'1:30");
  assert.equal(ora('2026-12-17T07:00:00Z'), "all'8:00");
  assert.equal(ora('2026-12-17T10:15:00Z'), "all'11:15");
  assert.equal(ora('2026-12-17T08:00:00Z'), 'alle 9:00');
  assert.equal(ora('2026-12-17T17:00:00Z'), 'alle 18:00');
  assert.equal(finoAl('2027-06-11', adesso, ROMA), "all'11 giugno 2027");
  assert.equal(finoAl('2027-06-08', adesso, ROMA), "all'8 giugno 2027");
  assert.equal(finoAl('2027-06-01', adesso, ROMA), "all'1 giugno 2027");
  assert.equal(finoAl('2026-12-31', adesso, ROMA), 'al 31 dicembre');
  assert.equal(finoAl('2027-01-18', adesso, ROMA), 'al 18 gennaio 2027');
});

test('appuntamento fisso tolto: la frase regge anche ogni più settimane', () => {
  const adesso = d('2026-12-11T09:00:00Z');
  assert.equal(
    testoPush(
      {
        tipo: 'serie_fermata',
        inizio: d('2026-12-17T10:00:00Z'),
        servizio: 'Taglio',
        barbiere: 'Luigi',
        fusoOrario: ROMA,
        serie: { ogniSettimane: 2, finoAl: '2027-06-11' },
      },
      adesso,
    ).corpo,
    "Il salone ha tolto il tuo appuntamento fisso con Luigi (ogni 2 settimane, il giovedì all'11:00), da giovedì 17 dicembre in poi. Per prenotare apri l'app o chiamaci.",
  );
});

test('notifiche ai barbieri: nome breve del cliente, senza il nome del barbiere', () => {
  const adesso = d('2026-12-11T09:00:00Z');
  const base = {
    inizio: d('2026-12-17T16:30:00Z'),
    servizio: 'Sfumatura + barba',
    barbiere: 'Luigi',
    fusoOrario: ROMA,
    cliente: 'Marco R.',
  };
  assert.deepEqual(testoPush({ ...base, tipo: 'staff_nuova' }, adesso), {
    titolo: 'Nuova prenotazione',
    corpo: 'Marco R., giovedì 17 dicembre alle 17:30, Sfumatura + barba.',
  });
  assert.equal(
    testoPush({ ...base, tipo: 'staff_spostata' }, adesso).titolo,
    'Spostato da Marco R.',
  );
  assert.equal(
    testoPush({ ...base, tipo: 'staff_disdetta' }, adesso).titolo,
    'Disdetto da Marco R.',
  );
  for (const tipo of ['staff_nuova', 'staff_spostata', 'staff_disdetta'] as const) {
    assert.doesNotMatch(JSON.stringify(testoPush({ ...base, tipo }, adesso)), /Luigi/);
    assert.match(
      JSON.stringify(testoPush({ ...base, cliente: '   ', tipo }, adesso)),
      /Un cliente/,
    );
  }
});

test('nessun testo supera i limiti del servizio push, anche con nomi lunghi', () => {
  const adesso = d('2026-12-11T09:00:00Z');
  for (const tipo of TIPI_NOTIFICA) {
    const t = testoPush(
      {
        tipo,
        inizio: d('2027-02-01T08:00:00Z'),
        servizio: 'S'.repeat(80),
        barbiere: 'B'.repeat(60),
        fusoOrario: ROMA,
      },
      adesso,
    );
    assert.ok(Buffer.byteLength(JSON.stringify(t)) < 1000);
  }
});

test("chiusura: all'una, giorno lontano, mai il motivo", () => {
  const adesso = d('2026-12-11T09:00:00Z');
  const t = testoPush(
    {
      tipo: 'annullata_per_chiusura',
      inizio: d('2026-12-17T00:30:00Z'),
      servizio: 'Sfumatura + barba',
      barbiere: 'Luigi',
      fusoOrario: ROMA,
    },
    adesso,
  );
  assert.equal(
    t.corpo,
    "Giovedì 17 dicembre Luigi non c'è: salta il tuo appuntamento dell'1:30 (Sfumatura + barba). Riprenota dall'app o chiamaci.",
  );
});

// Messaggi senza appuntamento (migrazione 0065). Girano anche con il server in quattro fusi.
test('la carta è piena: il numero di timbri è quello della carta', () => {
  assert.deepEqual(testoPremio(10), {
    titolo: 'La carta è piena',
    corpo:
      'Hai completato i 10 timbri. Finché non la usi in salone, i nuovi tagli non danno timbri.',
  });
});

test('la giornata da confermare: oggi, ieri dopo mezzanotte, uno e tanti', () => {
  const base = { giornata: '2027-01-12', daConfermare: 12, fusoOrario: ROMA };
  assert.deepEqual(testoGiornata(base, d('2027-01-12T18:30:00Z')), {
    titolo: 'Chi è venuto oggi?',
    corpo: 'Hai 12 appuntamenti da confermare.',
  });
  // 23:59 e 00:00 di Roma, d'inverno; mezzanotte di una notte d'estate.
  assert.equal(testoGiornata(base, d('2027-01-12T22:59:00Z')).titolo, 'Chi è venuto oggi?');
  assert.equal(testoGiornata(base, d('2027-01-12T23:00:00Z')).titolo, 'Chi è venuto ieri?');
  assert.equal(
    testoGiornata({ ...base, giornata: '2027-07-01' }, d('2027-07-01T22:00:00Z')).titolo,
    'Chi è venuto ieri?',
  );
  assert.equal(
    testoGiornata({ ...base, daConfermare: 1 }, d('2027-01-12T18:30:00Z')).corpo,
    'Hai 1 appuntamento da confermare.',
  );
});

test("l'email della giornata ha la data completa e il sito solo se c'è", () => {
  const t = testoEmailGiornata({ giornata: '2027-01-12', daConfermare: 12, sito: null });
  assert.equal(t.oggetto, 'Da confermare: martedì 12 gennaio 2027');
  assert.equal(t.apertura, 'ci sono 12 appuntamenti di martedì 12 gennaio 2027 da confermare.');
  assert.doesNotMatch(t.chiusura, / o su /);
  const uno = testoEmailGiornata({ giornata: '2027-02-28', daConfermare: 1, sito: 'https://x.it' });
  assert.match(uno.apertura, /^c'è 1 appuntamento di domenica 28 febbraio 2027/);
  assert.match(uno.chiusura, /nell'app o su https:\/\/x\.it:/);
});
