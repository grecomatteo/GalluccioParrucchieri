import * as Calendar from 'expo-calendar';
import * as IntentLauncher from 'expo-intent-launcher';

import { aggiungiAlCalendario } from '@/lib/calendario';
import {
  eventoDaAppuntamento,
  fileIcs,
  nomeFileIcs,
  type EventoCalendario,
} from '@/lib/calendario/evento';
import { aggiungiAlCalendario as aggiungiSulSito } from '@/lib/calendario/index.web';

let mockPiattaforma = 'ios';
jest.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mockPiattaforma;
    },
  },
}));
const mockModulo = { addEventWithForm: jest.fn(async () => ({ action: 'saved', id: '1' })) };
jest.mock('expo-calendar', () => ({
  requestCalendarPermissions: jest.fn(async () => ({ granted: true })),
  getDefaultCalendarSync: jest.fn(() => mockModulo),
}));
jest.mock('expo-intent-launcher', () => ({
  startActivityAsync: jest.fn(async () => ({ resultCode: 0 })),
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

describe('aggiungiAlCalendario su iPhone', () => {
  it('chiede la sola aggiunta e apre il modulo compilato', async () => {
    await expect(aggiungiAlCalendario(evento, fuso)).resolves.toBe('fatto');
    expect(Calendar.requestCalendarPermissions).toHaveBeenCalledWith(true);
    expect(mockModulo.addEventWithForm).toHaveBeenCalledWith({
      title: 'Taglio e barba da Galluccio Parrucchieri',
      startDate: evento.inizio,
      endDate: evento.fine,
      location: 'Via Roma 12, Cosenza',
      notes: 'Con Luigi G.',
    });
  });

  it('permesso negato: non apre il modulo', async () => {
    jest.mocked(Calendar.requestCalendarPermissions).mockResolvedValueOnce({
      granted: false,
    } as never);
    await expect(aggiungiAlCalendario(evento, fuso)).resolves.toBe('negato');
    expect(mockModulo.addEventWithForm).not.toHaveBeenCalled();
  });

  it('modulo chiuso senza salvare: annullato', async () => {
    mockModulo.addEventWithForm.mockResolvedValueOnce({ action: 'canceled' } as never);
    await expect(aggiungiAlCalendario(evento, fuso)).resolves.toBe('annullato');
  });

  it('errore del modulo nativo: errore, senza eccezioni', async () => {
    mockModulo.addEventWithForm.mockRejectedValueOnce(new Error('nessun calendario'));
    await expect(aggiungiAlCalendario(evento, fuso)).resolves.toBe('errore');
  });
});

describe('aggiungiAlCalendario su Android', () => {
  beforeEach(() => {
    mockPiattaforma = 'android';
  });

  it("apre il modulo di sistema con l'intent, senza chiedere permessi", async () => {
    await expect(aggiungiAlCalendario(evento, fuso)).resolves.toBe('fatto');
    expect(Calendar.requestCalendarPermissions).not.toHaveBeenCalled();
    expect(IntentLauncher.startActivityAsync).toHaveBeenCalledWith('android.intent.action.INSERT', {
      data: 'content://com.android.calendar/events',
      extra: {
        title: 'Taglio e barba da Galluccio Parrucchieri',
        beginTime: evento.inizio.getTime(),
        endTime: evento.fine.getTime(),
        eventLocation: 'Via Roma 12, Cosenza',
        description: 'Con Luigi G.',
      },
    });
  });

  it('senza indirizzo non passa eventLocation', async () => {
    await aggiungiAlCalendario({ ...evento, luogo: null }, fuso);
    const [, parametri] = jest.mocked(IntentLauncher.startActivityAsync).mock.calls[0]!;
    expect(parametri?.extra).not.toHaveProperty('eventLocation');
  });

  it('nessuna app calendario: errore', async () => {
    jest
      .mocked(IntentLauncher.startActivityAsync)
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
    expect(blob.type).toBe('text/calendar');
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
