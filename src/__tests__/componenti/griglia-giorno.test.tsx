import { act, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { GrigliaGiorno, GrigliaSettimana, GrigliaSkeleton } from '@/components/agenda';
import { daJsonAgenda } from '@/lib/gestionale';
import { tema } from '@/theme';

// L'ambiente dei test ha il testo di sistema al 200%.
const scala = ReactNative.Dimensions.get('window').fontScale;
const minuto = (tema.agenda.quarto * scala) / 15;
const giorno = '2026-12-10';

function app(id: string, inizio: string, fine: string, campi: Record<string, unknown> = {}) {
  return {
    id,
    barbiere_id: 'b1',
    servizio_id: 's1',
    servizio: 'Taglio',
    inizio,
    fine,
    stato: 'prenotato',
    cliente: 'Luca B.',
    tipo_cliente: 'app',
    fuori_orario: false,
    serie_id: null,
    ...campi,
  };
}

const agenda = daJsonAgenda({
  dal: giorno,
  giorni: 1,
  fuso_orario: 'Europe/Rome',
  barbieri: [
    { id: 'b1', nome: 'Luigi', foto_percorso: null, ordine: 1, attivo: true },
    { id: 'b2', nome: 'Marco', foto_percorso: null, ordine: 2, attivo: true },
  ],
  appuntamenti: [
    // 10:00 – 10:45 e 20:00 – 20:30 (fuori orario) a Roma.
    app('a1', '2026-12-10T09:00:00Z', '2026-12-10T09:45:00Z'),
    app('a2', '2026-12-10T19:00:00Z', '2026-12-10T19:30:00Z', {
      fuori_orario: true,
      cliente: 'Anna R.',
      servizio: 'Colore',
    }),
  ],
  fasce: [
    { barbiere_id: 'b1', giorno, inizio: '09:00:00', fine: '13:00:00' },
    { barbiere_id: 'b1', giorno, inizio: '14:00:00', fine: '19:00:00' },
  ],
  chiusure: [],
  liberi: [{ barbiere_id: 'b1', inizio: '2026-12-10T15:00:00Z' }],
});

describe('GrigliaGiorno', () => {
  afterEach(() => jest.useRealTimers());

  it('mette ogni blocco alla sua ora, alto quanto dura', async () => {
    await render(
      <GrigliaGiorno agenda={agenda} giorno={giorno} oggi={false} attiva intestazioni />,
    );
    // La griglia parte alle 9:00: le 10:00 sono 60 minuti più giù.
    expect(screen.getByTestId('blocco-a1')).toHaveStyle({
      top: 60 * minuto,
      height: 45 * minuto - tema.agenda.distacco,
    });
  });

  it('appuntamento fuori orario: la griglia si allarga e il blocco lo dice', async () => {
    await render(
      <GrigliaGiorno agenda={agenda} giorno={giorno} oggi={false} attiva intestazioni />,
    );
    expect(screen.getByTestId('blocco-a2')).toHaveStyle({
      top: (20 * 60 - 9 * 60) * minuto,
      borderStyle: 'dashed',
    });
    expect(screen.getByText('21:00', { includeHiddenElements: true })).toBeTruthy();
  });

  it('lo screen reader legge i blocchi e le pause per esteso, le ore no', async () => {
    await render(
      <GrigliaGiorno agenda={agenda} giorno={giorno} oggi={false} attiva intestazioni />,
    );
    expect(screen.getByLabelText('Luca B., Taglio, dalle 10:00 alle 10:45, passato')).toBeTruthy();
    expect(screen.getByLabelText('Pausa dalle 13:00 alle 14:00')).toBeTruthy();
    expect(
      screen.getByLabelText('Anna R., Colore, dalle 20:00 alle 20:30, passato, fuori orario'),
    ).toBeTruthy();
    expect(screen.queryByText('9:00')).toBeNull();
  });

  it('un barbiere senza fasce né appuntamenti ha la colonna a riposo', async () => {
    await render(
      <GrigliaGiorno agenda={agenda} giorno={giorno} oggi={false} attiva intestazioni />,
    );
    expect(screen.getByText('Marco')).toBeTruthy();
    expect(screen.getByText('0 appuntamenti')).toBeTruthy();
    // Lo stesso giorno, già passato: i nomi restano, i conteggi per persona no.
    await screen.rerender(
      <GrigliaGiorno agenda={agenda} giorno={giorno} oggi={false} passato attiva intestazioni />,
    );
    expect(screen.getByText('Marco')).toBeTruthy();
    expect(screen.queryByText(/appuntament/)).toBeNull();
    expect(screen.getByLabelText('Riposo dalle 9:00 alle 22:00')).toBeTruthy();
  });

  it('oggi: linea dell ora, stato in corso e "libero alle"', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-10T09:20:30Z') });
    await render(<GrigliaGiorno agenda={agenda} giorno={giorno} oggi attiva intestazioni />);
    expect(screen.getByLabelText('Adesso, 10:20')).toBeTruthy();
    expect(screen.getByTestId('blocco-a1')).toHaveStyle({ backgroundColor: tema.colori.oro });
    expect(screen.getByText('2 oggi · libero alle 16:00')).toBeTruthy();

    // Allo scatto del minuto la linea si sposta; a fine appuntamento il blocco diventa passato.
    await act(async () => {
      jest.advanceTimersByTime(31_000);
    });
    expect(screen.getByLabelText('Adesso, 10:21')).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(24 * 60_000);
    });
    expect(screen.getByLabelText('Adesso, 10:45')).toBeTruthy();
    expect(screen.getByTestId('blocco-a1')).toHaveStyle({
      backgroundColor: tema.colori.superficie,
    });
  });

  it('senza intestazioni (telefono in verticale) niente nomi sopra le colonne', async () => {
    await render(
      <GrigliaGiorno
        agenda={agenda}
        giorno={giorno}
        barbieri={['b1']}
        oggi={false}
        attiva
        intestazioni={false}
      />,
    );
    expect(screen.queryByText('Luigi')).toBeNull();
    expect(screen.queryByText('Marco')).toBeNull();
    expect(screen.getByTestId('blocco-a1')).toBeTruthy();
  });

  it('giorno chiuso: niente griglia', async () => {
    const chiuso = daJsonAgenda({
      dal: giorno,
      giorni: 1,
      fuso_orario: 'Europe/Rome',
      barbieri: [],
      appuntamenti: [],
      fasce: [],
      chiusure: [],
      liberi: [],
    });
    const { toJSON } = await render(
      <GrigliaGiorno agenda={chiuso} giorno={giorno} oggi={false} attiva intestazioni />,
    );
    expect(toJSON()).toBeNull();
  });
});

// Ore e linea della settimana sono nascoste allo screen reader: si cercano lo stesso.
const nascosti = { includeHiddenElements: true };

describe('linea dell ora', () => {
  afterEach(() => jest.useRealTimers());

  it('l ora intera troppo vicina all ora di adesso non si scrive', async () => {
    // 9:58 a Roma: "10:00" finirebbe sotto "9:58".
    jest.useFakeTimers({ now: new Date('2026-12-10T08:58:10Z') });
    await render(<GrigliaGiorno agenda={agenda} giorno={giorno} oggi attiva intestazioni />);
    expect(screen.getByLabelText('Adesso, 9:58')).toBeTruthy();
    expect(screen.getByTestId('ora-600', nascosti)).toHaveStyle({ opacity: 0 });
    expect(screen.getByTestId('ora-660', nascosti)).toHaveStyle({ opacity: 1 });
    // Mezz'ora dopo le due scritte non si toccano più.
    await act(async () => {
      jest.advanceTimersByTime(30 * 60_000);
    });
    expect(screen.getByTestId('ora-600', nascosti)).toHaveStyle({ opacity: 1 });
  });
});

describe('GrigliaSettimana', () => {
  afterEach(() => jest.useRealTimers());

  // Luigi lavora mercoledì 9, giovedì 10 (oggi) e venerdì 11, con un appuntamento alle 10 ogni
  // giorno.
  const giorni = [
    '2026-12-07',
    '2026-12-08',
    '2026-12-09',
    '2026-12-10',
    '2026-12-11',
    '2026-12-12',
    '2026-12-13',
  ];
  const lavoro = ['2026-12-09', '2026-12-10', '2026-12-11'];
  const settimana = daJsonAgenda({
    dal: giorni[0],
    giorni: 7,
    fuso_orario: 'Europe/Rome',
    barbieri: [{ id: 'b1', nome: 'Luigi', foto_percorso: null, ordine: 1, attivo: true }],
    appuntamenti: lavoro.map((g) => app(`a-${g}`, `${g}T09:00:00Z`, `${g}T09:45:00Z`)),
    fasce: lavoro.map((g) => ({
      barbiere_id: 'b1',
      giorno: g,
      inizio: '09:00:00',
      fine: '19:00:00',
    })),
    chiusure: [],
    liberi: [],
  });

  it('la linea dell ora passa solo sulla colonna di oggi; gli altri giorni non seguono l orologio', async () => {
    // Giovedì 10, 10:20 a Roma.
    jest.useFakeTimers({ now: new Date('2026-12-10T09:20:30Z') });
    await render(
      <GrigliaSettimana
        agenda={settimana}
        barbiere="b1"
        giorni={giorni}
        oggi="2026-12-10"
        attiva
        onApriGiorno={jest.fn()}
      />,
    );
    // A sinistra l'ora scritta, larga quanto la colonna delle ore; la linea solo su giovedì.
    expect(screen.getByLabelText('Adesso, 10:20')).toBeTruthy();
    expect(screen.getByTestId('riga-ora')).not.toHaveStyle({ right: 0 });
    expect(screen.getByTestId('riga-ora-2026-12-10', nascosti)).toBeTruthy();
    expect(screen.queryByTestId('riga-ora-2026-12-09', nascosti)).toBeNull();
    expect(screen.queryByTestId('riga-ora-2026-12-11', nascosti)).toBeNull();
    // Ieri passato, oggi in corso, domani futuro: alla stessa ora, tre stati diversi.
    expect(screen.getByTestId('blocco-a-2026-12-09')).toHaveStyle({
      backgroundColor: tema.colori.superficie,
    });
    expect(screen.getByTestId('blocco-a-2026-12-10')).toHaveStyle({
      backgroundColor: tema.colori.oro,
    });
    expect(screen.getByTestId('blocco-a-2026-12-11')).toHaveStyle({
      backgroundColor: tema.colori.superficieAlta,
    });
  });

  it('una settimana senza oggi non ha la linea dell ora', async () => {
    await render(
      <GrigliaSettimana
        agenda={settimana}
        barbiere="b1"
        giorni={giorni}
        oggi={null}
        attiva
        onApriGiorno={jest.fn()}
      />,
    );
    expect(screen.queryByTestId('riga-ora')).toBeNull();
    expect(screen.queryByTestId('riga-ora-2026-12-10', nascosti)).toBeNull();
  });
});

describe('GrigliaSkeleton', () => {
  it('una colonna di sagome per barbiere, nascoste allo screen reader', async () => {
    await render(<GrigliaSkeleton colonne={3} />);
    expect(screen.getAllByTestId('skeleton', { includeHiddenElements: true }).length).toBe(
      5 + 3 * 4,
    );
  });
});
