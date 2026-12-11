import * as Calendar from 'expo-calendar/legacy';

import { aggiungiAlCalendario } from '@/lib/calendario';
import {
  eventoDaAppuntamento,
  fileIcs,
  nomeFileIcs,
  type EventoCalendario,
} from '@/lib/calendario/evento';
import { aggiungiAlCalendario as aggiungiSulSito } from '@/lib/calendario/index.web';

let mockPiattaforma = 'ios';
let mockVersione: string | number = '17.4';
jest.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mockPiattaforma;
    },
    get Version() {
      return mockVersione;
    },
  },
}));
jest.mock('expo-calendar/legacy', () => ({
  requestCalendarPermissionsAsync: jest.fn(async () => ({ granted: true })),
  createEventInCalendarAsync: jest.fn(async () => ({ action: 'saved', id: '1' })),
}));

const fuso = 'Europe/Rome';
const evento: EventoCalendario = eventoDaAppuntamento({
  id: '7f1c2a9e-0000-4000-8000-000000000001',
  servizio: 'Taglio e barba',
  barbiere: 'Luigi G.',
  inizio: new Date('2026-12-10T16:30:00Z'),
  fine: new Date('2026-12-10T17:10:00Z'),
  salone: 'Galluccio Parrucchieri',
  indirizzo: 'Via Roma 12, Cosenza',
});
const adesso = new Date('2026-12-09T10:00:00.123Z');

beforeEach(() => {
  mockPiattaforma = 'ios';
  mockVersione = '17.4';
  jest.clearAllMocks();
});

describe('eventoDaAppuntamento', () => {
  it('titolo con servizio e salone, barbiere nelle note, nessun dato del cliente', () => {
    expect(evento).toEqual({
      id: '7f1c2a9e-0000-4000-8000-000000000001',
      titolo: 'Taglio e barba da Galluccio Parrucchieri',
      inizio: new Date('2026-12-10T16:30:00Z'),
      fine: new Date('2026-12-10T17:10:00Z'),
      luogo: 'Via Roma 12, Cosenza',
      note: 'Con Luigi G.',
    });
  });
});

describe('fileIcs', () => {
  it('scrive un evento RFC 5545 con orari UTC e righe CRLF', () => {
    expect(fileIcs({ ...evento, note: 'Con Luigi.' }, adesso)).toBe(
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Galluccio Parrucchieri//Prenotazioni//IT',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'BEGIN:VEVENT',
        'UID:7f1c2a9e-0000-4000-8000-000000000001@galluccio-parrucchieri',
        'DTSTAMP:20261209T100000Z',
        'DTSTART:20261210T163000Z',
        'DTEND:20261210T171000Z',
        'SUMMARY:Taglio e barba da Galluccio Parrucchieri',
        'LOCATION:Via Roma 12\\, Cosenza',
        'DESCRIPTION:Con Luigi.',
        'END:VEVENT',
        'END:VCALENDAR',
        '',
      ].join('\r\n'),
    );
  });

  it('protegge barre, punti e virgola, virgole e a capo', () => {
    const testo = fileIcs({ ...evento, titolo: 'A\\B; C, D\nE\r\nF' }, adesso);
    expect(testo).toContain('SUMMARY:A\\\\B\\; C\\, D\\nE\\nF\r\n');
  });

  it('un a capo isolato diventa \\n; gli altri caratteri di controllo si tolgono', () => {
    const testo = fileIcs({ ...evento, titolo: 'A\rB\u0007C\tD' }, adesso);
    expect(testo).toContain('SUMMARY:A\\nBC\tD\r\n');
  });

  it('una riga di 75 byte resta intera, una di 76 si piega', () => {
    // "SUMMARY:" sono 8 byte.
    const da75 = fileIcs({ ...evento, titolo: 'x'.repeat(67) }, adesso);
    expect(da75).toContain(`SUMMARY:${'x'.repeat(67)}\r\n`);
    const da76 = fileIcs({ ...evento, titolo: 'x'.repeat(68) }, adesso);
    expect(da76).toContain(`SUMMARY:${'x'.repeat(67)}\r\n x\r\n`);
  });

  it('senza indirizzo né note non scrive LOCATION e DESCRIPTION', () => {
    const testo = fileIcs({ ...evento, luogo: null, note: null }, adesso);
    expect(testo).not.toContain('LOCATION');
    expect(testo).not.toContain('DESCRIPTION');
  });

  it('piega le righe lunghe a 75 byte senza spezzare i caratteri accentati', () => {
    const titolo = `${'è'.repeat(60)}fine`;
    const testo = fileIcs({ ...evento, titolo }, adesso);
    const righe = testo.split('\r\n');
    const codifica = new TextEncoder();
    for (const riga of righe) expect(codifica.encode(riga).length).toBeLessThanOrEqual(75);
    // Riunite le continuazioni (CRLF + spazio), il testo torna intero.
    expect(testo.replace(/\r\n /g, '')).toContain(`SUMMARY:${titolo}\r\n`);
    expect(testo).not.toContain('�');
  });

  it('ogni riga finisce con CRLF, mai un LF da solo', () => {
    const testo = fileIcs(evento, adesso);
    expect(testo.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });
});

describe('nomeFileIcs', () => {
  it('usa il giorno nel fuso del salone, anche vicino a mezzanotte', () => {
    expect(nomeFileIcs(evento, fuso)).toBe('galluccio-2026-12-10.ics');
    const tardi = { ...evento, inizio: new Date('2026-12-10T23:30:00Z') };
    expect(nomeFileIcs(tardi, fuso)).toBe('galluccio-2026-12-11.ics');
  });
});

const datiModulo = {
  title: 'Taglio e barba da Galluccio Parrucchieri',
  startDate: evento.inizio,
  endDate: evento.fine,
  location: 'Via Roma 12, Cosenza',
  notes: 'Con Luigi G.',
};

describe('aggiungiAlCalendario su iPhone', () => {
  it('da iOS 17 apre il modulo compilato senza chiedere permessi', async () => {
    await expect(aggiungiAlCalendario(evento, fuso)).resolves.toBe('fatto');
    expect(Calendar.requestCalendarPermissionsAsync).not.toHaveBeenCalled();
    expect(Calendar.createEventInCalendarAsync).toHaveBeenCalledWith(datiModulo, {
      startNewActivityTask: false,
    });
  });

  it('con iOS 16 chiede il permesso prima del modulo', async () => {
    mockVersione = '16.7';
    await expect(aggiungiAlCalendario(evento, fuso)).resolves.toBe('fatto');
    expect(Calendar.requestCalendarPermissionsAsync).toHaveBeenCalled();
    expect(Calendar.createEventInCalendarAsync).toHaveBeenCalled();
  });

  it('con iOS 16 e il permesso negato non apre il modulo', async () => {
    mockVersione = '16.4';
    jest
      .mocked(Calendar.requestCalendarPermissionsAsync)
      .mockResolvedValueOnce({ granted: false } as never);
    await expect(aggiungiAlCalendario(evento, fuso)).resolves.toBe('negato');
    expect(Calendar.createEventInCalendarAsync).not.toHaveBeenCalled();
  });

  it('modulo chiuso senza salvare: annullato', async () => {
    jest
      .mocked(Calendar.createEventInCalendarAsync)
      .mockResolvedValueOnce({ action: 'canceled' } as never);
    await expect(aggiungiAlCalendario(evento, fuso)).resolves.toBe('annullato');
  });

  it('errore del modulo nativo (già aperto, Expo Go): errore, senza eccezioni', async () => {
    jest
      .mocked(Calendar.createEventInCalendarAsync)
      .mockRejectedValueOnce(new Error('dialog in progress'));
    await expect(aggiungiAlCalendario(evento, fuso)).resolves.toBe('errore');
  });
});

describe('aggiungiAlCalendario su Android', () => {
  beforeEach(() => {
    mockPiattaforma = 'android';
    mockVersione = 34;
  });

  it('apre il modulo di sistema senza chiedere permessi, senza indirizzo se manca', async () => {
    await expect(aggiungiAlCalendario(evento, fuso)).resolves.toBe('fatto');
    expect(Calendar.requestCalendarPermissionsAsync).not.toHaveBeenCalled();
    expect(Calendar.createEventInCalendarAsync).toHaveBeenCalledWith(datiModulo, {
      startNewActivityTask: false,
    });
    await aggiungiAlCalendario({ ...evento, luogo: null }, fuso);
    const [dati] = jest.mocked(Calendar.createEventInCalendarAsync).mock.calls[1]!;
    expect(dati).not.toHaveProperty('location');
  });

  it('nessuna app calendario: errore', async () => {
    jest
      .mocked(Calendar.createEventInCalendarAsync)
      .mockRejectedValueOnce(new Error('No Activity found'));
    await expect(aggiungiAlCalendario(evento, fuso)).resolves.toBe('errore');
  });
});

describe('aggiungiAlCalendario sul sito', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    Object.assign(URL, {
      createObjectURL: jest.fn(() => 'blob:evento'),
      revokeObjectURL: jest.fn(),
    });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  function documentoFinto() {
    const collegamento = { click: jest.fn(), remove: jest.fn() } as Record<string, unknown>;
    const appendChild = jest.fn();
    Object.assign(globalThis, {
      document: { createElement: jest.fn(() => collegamento), body: { appendChild } },
    });
    return { collegamento, appendChild };
  }

  it('scarica il file .ics con il nome del giorno e poi revoca il blob', async () => {
    const { collegamento } = documentoFinto();
    await expect(aggiungiSulSito(evento, fuso, adesso)).resolves.toBe('fatto');
    const [blob] = jest.mocked(URL.createObjectURL).mock.calls[0]! as [Blob];
    expect(blob.type).toBe('text/calendar;charset=utf-8');
    expect(collegamento.download).toBe('galluccio-2026-12-10.ics');
    expect(collegamento.href).toBe('blob:evento');
    expect(collegamento.click).toHaveBeenCalled();
    expect(collegamento.remove).toHaveBeenCalled();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    jest.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:evento');
  });

  it('se il browser rifiuta lo scarico: errore, e il blob si revoca comunque', async () => {
    const { collegamento } = documentoFinto();
    collegamento.click = jest.fn(() => {
      throw new Error('bloccato');
    });
    await expect(aggiungiSulSito(evento, fuso, adesso)).resolves.toBe('errore');
    jest.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:evento');
  });
});
