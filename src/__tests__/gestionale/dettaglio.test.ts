// I testi e le azioni del dettaglio dell'agenda (schermata 26): conteggi del cliente, orari nel
// fuso del salone (oggi, domani, un altro anno), fisso, storico e quali azioni si offrono adesso.
import {
  anticipoNonVenuto,
  azioniDettaglio,
  collegamentiCliente,
  fissoTesto,
  fraseStorico,
  nomeCliente,
  prossimoCambio,
  quandoTesto,
  rigaCliente,
  statoDettaglio,
  type ClienteDettaglio,
  type DettaglioAppuntamento,
  type VoceStorico,
} from '@/lib/gestionale';

const fuso = 'Europe/Rome';
// Giovedì 10 dicembre 2026, 11:40 a Roma.
const adesso = new Date('2026-12-10T10:40:00Z');

const app: ClienteDettaglio = {
  tipo: 'app',
  id: 'c1',
  nome: 'Marco',
  cognome: 'Rossi',
  telefono: '+393331234567',
  clienteDal: new Date('2023-05-01T10:00:00Z'),
  tagli: 14,
  mancati: 0,
};

function dettaglio(campi: Partial<DettaglioAppuntamento> = {}): DettaglioAppuntamento {
  return {
    id: 'a1',
    barbiereId: 'b1',
    barbiere: 'Luigi',
    servizioId: 's1',
    servizio: 'Sfumatura + barba',
    prezzoCentesimi: 2800,
    inizio: new Date('2026-12-10T16:30:00Z'),
    fine: new Date('2026-12-10T17:30:00Z'),
    stato: 'prenotato',
    motivo: null,
    annullatoIl: null,
    creatoIl: null,
    versione: '2026-12-02T18:04:05.123456+00:00',
    serieId: null,
    serie: null,
    fuoriOrario: false,
    fuoriOrarioOk: false,
    cliente: app,
    confermato: false,
    carta: null,
    storico: [],
    ...campi,
  };
}

describe('cliente', () => {
  it('nome e riga per un cliente dell’app, uno senza app e uno anonimo', () => {
    expect(nomeCliente(app)).toBe('Marco Rossi');
    expect(rigaCliente(app, fuso)).toBe('Cliente dal 2023 · 14 tagli · mai mancato');
    expect(rigaCliente({ ...app, tagli: 1, mancati: 2 }, fuso)).toBe(
      'Cliente dal 2023 · 1 taglio · mancato 2 volte',
    );
    expect(rigaCliente({ ...app, clienteDal: null, tagli: 0, mancati: 1 }, fuso)).toBe(
      'Cliente · nessun taglio · mancato 1 volta',
    );
    const senza: ClienteDettaglio = { ...app, tipo: 'senza_app', cognome: null, tagli: 3 };
    expect(nomeCliente(senza)).toBe('Marco');
    expect(rigaCliente(senza, fuso)).toBe('Senza app · 3 tagli');
    expect(nomeCliente({ tipo: 'anonimo' })).toBe('Cliente');
    expect(rigaCliente({ tipo: 'anonimo' }, fuso)).toBe('Dati del cliente non più disponibili');
  });

  it('"Cliente dal" segue il fuso del salone: il 31 dicembre alle 23:30 UTC è già l’anno dopo', () => {
    expect(rigaCliente({ ...app, clienteDal: new Date('2022-12-31T23:30:00Z') }, fuso)).toMatch(
      /^Cliente dal 2023/,
    );
  });
});

describe('quandoTesto', () => {
  it('oggi, domani, ieri, un giorno della settimana e un altro anno', () => {
    const fine = (d: Date) => new Date(d.getTime() + 60 * 60 * 1000);
    const oggi = new Date('2026-12-10T16:30:00Z');
    expect(quandoTesto(oggi, fine(oggi), fuso, adesso)).toBe('Oggi · 17:30 – 18:30');
    const domani = new Date('2026-12-11T08:00:00Z');
    expect(quandoTesto(domani, fine(domani), fuso, adesso)).toBe('Domani · 9:00 – 10:00');
    const ieri = new Date('2026-12-09T08:00:00Z');
    expect(quandoTesto(ieri, fine(ieri), fuso, adesso)).toBe('Ieri · 9:00 – 10:00');
    const avanti = new Date('2026-12-17T08:00:00Z');
    expect(quandoTesto(avanti, fine(avanti), fuso, adesso)).toBe('Gio 17 dic · 9:00 – 10:00');
    const anno = new Date('2027-01-07T08:00:00Z');
    expect(quandoTesto(anno, fine(anno), fuso, adesso)).toBe('Gio 7 gen 2027 · 9:00 – 10:00');
  });

  it('a mezzanotte nel fuso del salone, non in UTC', () => {
    // 23:30 UTC del 10 è già l'11 a Roma: "Domani", non "Oggi".
    const tardi = new Date('2026-12-10T23:30:00Z');
    expect(quandoTesto(tardi, new Date('2026-12-11T00:00:00Z'), fuso, adesso)).toBe(
      'Domani · 0:30 – 1:00',
    );
  });
});

it('fisso: ogni settimana o ogni n settimane', () => {
  expect(fissoTesto({ ogniSettimane: 1, giornoSettimana: 4 })).toBe('Ogni giovedì');
  expect(fissoTesto({ ogniSettimane: 2, giornoSettimana: 1 })).toBe('Ogni 2 settimane, il lunedì');
});

describe('statoDettaglio', () => {
  it.each([
    [{ stato: 'annullato', motivo: 'salone' }, 'Annullato dal salone'],
    [{ stato: 'annullato', motivo: 'disdetta_cliente' }, 'Disdetto dal cliente'],
    [{ stato: 'annullato', motivo: 'chiusura' }, 'Annullato per una chiusura'],
    [{ stato: 'annullato', motivo: 'nuovo_motivo' }, 'Annullato dal salone'],
    [{ stato: 'mancato' }, 'Non venuto'],
    [{ stato: 'svolto' }, 'Fatto'],
    [{ inizio: new Date('2026-12-10T10:00:00Z') }, 'In corso'],
    [
      { inizio: new Date('2026-12-10T08:00:00Z'), fine: new Date('2026-12-10T09:00:00Z') },
      'Passato',
    ],
    [{}, null],
  ] as [Partial<DettaglioAppuntamento>, string | null][])('%j → %s', (campi, atteso) => {
    expect(statoDettaglio(dettaglio(campi), adesso)).toBe(atteso);
  });
});

describe('azioniDettaglio', () => {
  it('futuro: contatti, sposta e annulla; "non venuto" solo da un’ora prima', () => {
    expect(azioniDettaglio(dettaglio(), adesso)).toEqual({
      contatti: true,
      modifica: true,
      nonVenuto: false,
      eraVenuto: false,
      correggi: false,
    });
    const traPoco = dettaglio({ inizio: new Date(adesso.getTime() + anticipoNonVenuto) });
    expect(azioniDettaglio(traPoco, adesso).nonVenuto).toBe(true);
    const unMinutoPrima = dettaglio({
      inizio: new Date(adesso.getTime() + anticipoNonVenuto + 60_000),
    });
    expect(azioniDettaglio(unMinutoPrima, adesso).nonVenuto).toBe(false);
  });

  it('iniziato: niente sposta né annulla, sì "non venuto"', () => {
    const iniziato = dettaglio({ inizio: adesso, fine: new Date(adesso.getTime() + 3_600_000) });
    expect(azioniDettaglio(iniziato, adesso)).toMatchObject({ modifica: false, nonVenuto: true });
  });

  it('non venuto: "Era venuto" e i contatti; annullato e fatto: niente', () => {
    expect(azioniDettaglio(dettaglio({ stato: 'mancato' }), adesso)).toEqual({
      contatti: true,
      modifica: false,
      nonVenuto: false,
      eraVenuto: true,
      correggi: false,
    });
    for (const stato of ['annullato', 'svolto'] as const) {
      expect(azioniDettaglio(dettaglio({ stato }), adesso)).toEqual({
        contatti: false,
        modifica: false,
        nonVenuto: false,
        eraVenuto: false,
        correggi: false,
      });
    }
  });

  it('senza telefono o anonimo: niente contatti', () => {
    expect(
      azioniDettaglio(dettaglio({ cliente: { ...app, telefono: null } }), adesso).contatti,
    ).toBe(false);
    expect(azioniDettaglio(dettaglio({ cliente: { tipo: 'anonimo' } }), adesso)).toMatchObject({
      contatti: false,
      modifica: true,
    });
  });

  it('prossimoCambio: un’ora prima, l’inizio, la fine, poi più niente', () => {
    const d = dettaglio();
    expect(prossimoCambio(d, adesso)).toEqual(new Date('2026-12-10T15:30:00Z'));
    expect(prossimoCambio(d, new Date('2026-12-10T16:00:00Z'))).toEqual(d.inizio);
    expect(prossimoCambio(d, new Date('2026-12-10T17:00:00Z'))).toEqual(d.fine);
    expect(prossimoCambio(d, new Date('2026-12-10T18:00:00Z'))).toBeNull();
  });
});

it('collegamenti: tel con il numero pulito, WhatsApp solo con il prefisso internazionale', () => {
  expect(collegamentiCliente('+39 333 123 4567')).toEqual({
    chiama: 'tel:+393331234567',
    whatsapp: 'https://wa.me/393331234567',
  });
  expect(collegamentiCliente('0612345678')).toEqual({ chiama: 'tel:0612345678', whatsapp: null });
});

describe('fraseStorico', () => {
  const foto = { barbiere: 'Luigi', servizio: 'Taglio', inizio: null, stato: null };
  const voce = (campi: Partial<VoceStorico>): VoceStorico => ({
    quando: new Date('2026-12-02T17:04:00Z'),
    azione: 'creato',
    autore: 'cliente',
    chi: null,
    prima: null,
    dopo: foto,
    ...campi,
  });

  it.each([
    [{}, 'Prenotato dall’app · 2 dic 18:04'],
    [
      {
        azione: 'spostato',
        autore: 'staff',
        chi: 'Dario R.',
        quando: new Date('2026-12-09T17:02:00Z'),
      },
      'Spostato da Dario R. · ieri 18:02',
    ],
    [
      {
        azione: 'modificato',
        autore: 'staff',
        chi: 'Luigi B.',
        quando: new Date('2026-12-10T09:00:00Z'),
        prima: { ...foto, servizio: 'Barba' },
      },
      'Servizio cambiato da Luigi B. · oggi 10:00',
    ],
    [{ azione: 'creato', autore: 'staff', chi: null }, 'Segnato dal salone · 2 dic 18:04'],
    [{ azione: 'annullato', autore: 'cliente' }, 'Disdetto dal cliente · 2 dic 18:04'],
    [
      { azione: 'mancato', autore: 'staff', chi: 'Dario R.' },
      'Segnato come non venuto da Dario R. · 2 dic 18:04',
    ],
    [
      { azione: 'era_venuto', autore: 'staff', chi: 'Dario R.' },
      'Segnato come venuto da Dario R. · 2 dic 18:04',
    ],
    [
      { azione: 'collegato', autore: 'staff', chi: 'Luigi G.' },
      'Passato sull’account del cliente da Luigi G. · 2 dic 18:04',
    ],
    [{ quando: new Date('2025-11-20T09:00:00Z') }, 'Prenotato dall’app · 20 nov 2025 10:00'],
  ] as [Partial<VoceStorico>, string][])('%j', (campi, atteso) => {
    expect(fraseStorico(voce(campi), fuso, adesso)).toBe(atteso);
  });
});
