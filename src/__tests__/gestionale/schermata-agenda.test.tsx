// La schermata dell'agenda con il router vero: giorno, vista e barbiere nell'indirizzo, frecce,
// "Oggi", striscia dei giorni, pillole dei barbieri, colonne affiancate su schermo largo,
// settimana di un barbiere, caricamento, errore, giorno chiuso, dati non aggiornati.
import { router, Slot } from 'expo-router';
import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import {
  AccessibilityInfo,
  AppState,
  Dimensions,
  FlatList,
  Platform,
  ScrollView,
  type AppStateStatus,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import * as LayoutAgenda from '@/app/(gestionale)/agenda/_layout';
import * as Agenda from '@/app/(gestionale)/agenda/index';
import { daJsonAgenda, type Agenda as DatiAgenda } from '@/lib/gestionale';
import type { Fascia } from '@/theme';

type Lettura = {
  data?: DatiAgenda;
  isError: boolean;
  refetch: jest.Mock;
};

const mockRichieste: unknown[] = [];
const mockTempoReale: boolean[] = [];
let mockLettura: (dal: string, giorni: number) => Lettura = () => ({
  isError: false,
  refetch: jest.fn(),
});
let mockSoloLettura = false;
const mockLettureAnnullati: { dal: string | null; abilitata: boolean }[] = [];
let mockAnnullati: (dal: string) => { data?: unknown; isError: boolean; refetch: jest.Mock } = (
  dal,
) => ({
  data: { dal, giorni: 1, fuso: 'Europe/Rome', annullati: [] },
  isError: false,
  refetch: jest.fn(),
});
jest.mock('@/lib/gestionale', () => ({
  ...jest.requireActual('@/lib/gestionale'),
  useAgenda: (r: { dal: string; giorni?: number } | null) => {
    mockRichieste.push(r);
    return r ? mockLettura(r.dal, r.giorni ?? 1) : { isError: false, refetch: jest.fn() };
  },
  useSoloLettura: () => mockSoloLettura,
  // L'avviso dei giorni da confermare ha i suoi test (schermata-fine-giornata.test.tsx).
  useAvvisoGiornate: () => null,
  useApriAppuntamento: () => undefined,
  useDettaglioAppuntamento: () => ({ isError: false }),
  useAgendaInTempoReale: (attiva: boolean) => mockTempoReale.push(attiva),
  useAnnullati: (dal: string | null, o: { abilitata: boolean }) => {
    mockLettureAnnullati.push({ dal, abilitata: o.abilitata });
    return o.abilitata && dal ? mockAnnullati(dal) : { isError: false, refetch: jest.fn() };
  },
}));
// Giovedì 10 dicembre 2026, 11:40 a Roma (un test lo sposta al mattino dopo).
const adessoDiProva = '2026-12-10T10:40:00Z';
let mockAdesso = adessoDiProva;
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: () => new Date(mockAdesso),
}));
jest.mock('@/lib/salone', () => ({
  ...jest.requireActual('@/lib/salone'),
  useSalone: () => ({ data: { fuso: 'Europe/Rome' }, isError: false, refetch: jest.fn() }),
}));
jest.mock('@/lib/ruolo', () => ({
  ...jest.requireActual('@/lib/ruolo'),
  useRuolo: () => ({ stato: 'staff', ruolo: { proprietario: false, barbiereId: 'b2' } }),
}));
/** Larghezza della finestra e scala del testo di sistema. */
function finestraLarga(width: number, fontScale: number) {
  Dimensions.set({
    window: { ...Dimensions.get('window'), width, fontScale },
    screen: Dimensions.get('screen'),
  });
}

const mockFascia = jest.fn<Fascia, []>(() => 'compatta');
jest.mock('@/theme', () => ({
  ...jest.requireActual('@/theme'),
  useLarghezza: () => mockFascia(),
}));

function app(id: string, barbiere: string, inizio: string, fine: string, cliente: string) {
  return {
    id,
    barbiere_id: barbiere,
    servizio_id: 's1',
    servizio: 'Taglio',
    inizio,
    fine,
    stato: 'prenotato',
    cliente,
    tipo_cliente: 'app',
    fuori_orario: false,
    serie_id: null,
  };
}

function agendaDel(dal: string, chiuso = false) {
  return daJsonAgenda({
    dal,
    giorni: 1,
    fuso_orario: 'Europe/Rome',
    barbieri: [
      { id: 'b1', nome: 'Luigi', foto_percorso: null, ordine: 1, attivo: true },
      { id: 'b2', nome: 'Dario', foto_percorso: null, ordine: 2, attivo: true },
    ],
    appuntamenti: chiuso
      ? []
      : [
          app('a1', 'b1', `${dal}T09:00:00Z`, `${dal}T09:30:00Z`, 'Luca B.'),
          app('a2', 'b2', `${dal}T10:30:00Z`, `${dal}T11:00:00Z`, 'Paolo G.'),
        ],
    fasce: chiuso
      ? []
      : [
          { barbiere_id: 'b1', giorno: dal, inizio: '09:00:00', fine: '13:00:00' },
          { barbiere_id: 'b2', giorno: dal, inizio: '09:00:00', fine: '19:00:00' },
        ],
    chiusure: [],
    liberi: [{ barbiere_id: 'b1', inizio: `${dal}T14:00:00Z` }],
  });
}

/** La settimana da lunedì `dal`: Dario lavora martedì, giovedì e sabato; Luigi solo giovedì. */
function agendaSettimana(dal: string, vuota = false) {
  const giorno = (n: number) => {
    const d = new Date(`${dal}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const [mar, gio, sab] = [giorno(1), giorno(3), giorno(5)];
  return daJsonAgenda({
    dal,
    giorni: 7,
    fuso_orario: 'Europe/Rome',
    barbieri: [
      { id: 'b1', nome: 'Luigi', foto_percorso: null, ordine: 1, attivo: true },
      { id: 'b2', nome: 'Dario', foto_percorso: null, ordine: 2, attivo: true },
    ],
    appuntamenti: vuota
      ? []
      : [
          app('m1', 'b2', `${mar}T08:00:00Z`, `${mar}T08:30:00Z`, 'Marta S.'),
          app('a2', 'b2', `${gio}T10:30:00Z`, `${gio}T11:00:00Z`, 'Paolo G.'),
          app('a1', 'b1', `${gio}T09:00:00Z`, `${gio}T09:30:00Z`, 'Luca B.'),
          app('s1', 'b2', `${sab}T09:00:00Z`, `${sab}T09:45:00Z`, 'Sara P.'),
        ],
    fasce: (vuota ? [] : [mar, gio, sab])
      .map((g) => ({ barbiere_id: 'b2', giorno: g, inizio: '09:00:00', fine: '19:00:00' }))
      .concat({ barbiere_id: 'b1', giorno: gio, inizio: '09:00:00', fine: '13:00:00' }),
    chiusure: [],
    liberi: [{ barbiere_id: 'b2', inizio: `${gio}T14:00:00Z` }],
  });
}

// Come nel layout di base dell'app: i gesti (scorrimento tra i giorni) vogliono la radice.
function Radice() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Slot />
    </GestureHandlerRootView>
  );
}

const rotte = {
  _layout: Radice,
  '(gestionale)/agenda/_layout': LayoutAgenda,
  '(gestionale)/agenda/index': Agenda,
  // Il dettaglio ha i suoi test (dettaglio-agenda.test.tsx): qui basta che si apra.
  '(gestionale)/agenda/[id]': () => null,
  // Il nuovo appuntamento ha i suoi test (schermata-nuovo-appuntamento.test.tsx).
  '(gestionale)/agenda/nuovo': () => null,
};

// AppState.addEventListener è una funzione finta del preset, condivisa da tutto il file (vedi
// navigazione/dati.test.tsx): a ogni test si riparte da una che restituisce `remove`.
beforeEach(() => {
  // Screen reader spento, salvo i test che lo accendono (un `mockRestore` di quei test lascerebbe
  // ai successivi una funzione senza risposta).
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
  jest
    .mocked(AppState.addEventListener)
    .mockReset()
    .mockImplementation(() => ({ remove: jest.fn() }) as never);
  mockAdesso = adessoDiProva;
  mockFascia.mockReturnValue('compatta');
  finestraLarga(744, 1);
  mockSoloLettura = false;
  mockRichieste.length = 0;
  mockLettureAnnullati.length = 0;
  mockAnnullati = (dal) => ({
    data: { dal, giorni: 1, fuso: 'Europe/Rome', annullati: [] },
    isError: false,
    refetch: jest.fn(),
  });
  mockLettura = (dal, giorni) => ({
    data: giorni === 7 ? agendaSettimana(dal) : agendaDel(dal),
    isError: false,
    refetch: jest.fn(),
  });
});

/** La fila dei giorni è a schermo: da qui in poi, cambiando giorno, scorre. */
const misuraFila = () =>
  fireEvent(screen.getByTestId('agenda-striscia'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 62 } },
  });

describe('agenda, vista Giorno', () => {
  it('si apre su oggi nel fuso del salone, con il mio barbiere', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(screen.getByRole('header', { name: 'Giovedì 10 dicembre' })).toBeOnTheScreen();
    // Il numero è quello della colonna, non di tutto il salone (0.3.0-P16).
    expect(screen.getByText('Oggi, 1 appuntamento')).toBeOnTheScreen();
    expect(mockRichieste).toContainEqual({ dal: '2026-12-10', giorni: 1 });
    // Sul telefono una colonna sola: quella del barbiere che usa l'app.
    expect(screen.getByTestId('blocco-a2')).toBeOnTheScreen();
    expect(screen.queryByTestId('blocco-a1')).toBeNull();
    expect(screen.getByRole('radio', { name: 'Dario' })).toBeChecked();
    // Oggi: la linea dell'ora e il blocco in corso.
    expect(screen.getByLabelText('Adesso, 11:40')).toBeTruthy();
    expect(
      screen.getByLabelText('Paolo G., Taglio, dalle 11:30 alle 12:00, in corso'),
    ).toBeTruthy();
  });

  it('un tocco su un blocco apre il suo dettaglio', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await fireEvent.press(screen.getByTestId('blocco-a2'));
    expect(screen).toHavePathname('/agenda/a2');
  });

  it('il "+" apre il nuovo appuntamento sul barbiere della colonna', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await fireEvent.press(screen.getByLabelText('Nuovo appuntamento'));
    expect(screen).toHavePathname('/agenda/nuovo');
    expect(screen).toHaveSearchParams({ barbiere: 'b2' });
  });

  it('un tocco sul vuoto apre il nuovo appuntamento lì; uno già passato no', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    const vuoto = screen.getByTestId(/^spazio-/);
    // In cima alla colonna: è mattina, già passato (sono le 11:40).
    await fireEvent.press(vuoto, { nativeEvent: { locationY: 0 } });
    expect(screen).toHavePathname('/agenda');
    // In fondo alla colonna: l'ultimo quarto d'ora, di sera.
    await fireEvent.press(vuoto, { nativeEvent: { locationY: 100_000 } });
    expect(screen).toHavePathname('/agenda/nuovo');
    expect(screen).toHaveSearchParams({
      barbiere: 'b2',
      inizio: expect.stringMatching(/^2026-12-10T\d\d:(00|15|30|45):00\.000Z$/) as string,
    });
  });

  it('senza rete il vuoto non si tocca', async () => {
    mockSoloLettura = true;
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(screen.queryByTestId(/^spazio-/)).toBeNull();
  });

  it('senza rete il "+" è spento', async () => {
    mockSoloLettura = true;
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(screen.getByLabelText('Nuovo appuntamento')).toBeDisabled();
  });

  it('lasciata aperta di notte, al mattino passa al giorno nuovo', async () => {
    let ascolta: ((s: AppStateStatus) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((tipo, f) => {
      if (tipo === 'change') ascolta = f as (s: AppStateStatus) => void;
      return { remove: jest.fn() };
    });
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(screen.getByRole('header', { name: 'Giovedì 10 dicembre' })).toBeOnTheScreen();
    // Venerdì alle 8 a Roma: il tablet del salone torna acceso.
    mockAdesso = '2026-12-11T07:00:00Z';
    await act(async () => {
      ascolta?.('active');
    });
    expect(screen.getByRole('header', { name: 'Venerdì 11 dicembre' })).toBeOnTheScreen();
    expect(mockRichieste).toContainEqual({ dal: '2026-12-11', giorni: 1 });
  });

  it('la pillola di un altro barbiere cambia colonna e indirizzo', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await fireEvent.press(screen.getByRole('radio', { name: 'Luigi' }));
    expect(screen).toHaveSearchParams({ barbiere: 'b1' });
    expect(screen.getByTestId('blocco-a1')).toBeOnTheScreen();
    expect(screen.queryByTestId('blocco-a2')).toBeNull();
  });

  it('frecce, striscia dei giorni e "Oggi" cambiano il giorno nell indirizzo', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await misuraFila();
    await fireEvent.press(screen.getByRole('button', { name: 'Giorno dopo' }));
    expect(screen).toHaveSearchParams({ giorno: '2026-12-11' });
    expect(screen.getByRole('header', { name: 'Venerdì 11 dicembre' })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('radio', { name: 'Lunedì 7 dicembre' }));
    expect(screen).toHaveSearchParams({ giorno: '2026-12-07' });

    await fireEvent.press(screen.getByTestId('agenda-oggi'));
    expect(screen).toHaveSearchParams({ giorno: '2026-12-10' });
    expect(screen.queryByTestId('agenda-oggi')).toBeNull();
  });

  it('un giorno scritto male nell indirizzo apre oggi, senza chiederlo al server', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda?giorno=2026-02-31' });
    expect(mockRichieste).not.toContainEqual({ dal: '2026-02-31' });
    expect(screen.getByRole('header', { name: 'Giovedì 10 dicembre' })).toBeOnTheScreen();
  });

  it('su schermo largo una colonna per barbiere con "libero alle"', async () => {
    mockFascia.mockReturnValue('larga');
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(screen.getByTestId('blocco-a1')).toBeOnTheScreen();
    expect(screen.getByTestId('blocco-a2')).toBeOnTheScreen();
    expect(screen.getByText('1 oggi · libero alle 15:00')).toBeOnTheScreen();
    expect(screen.queryByRole('radiogroup', { name: 'Barbiere' })).toBeNull();
  });

  it('mentre legge mostra lo skeleton, mai la griglia di un altro giorno', async () => {
    // Il segnaposto della lettura di ieri non vale per oggi.
    mockLettura = () => ({ data: agendaDel('2026-12-09'), isError: false, refetch: jest.fn() });
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(screen.getByLabelText('Caricamento dell’agenda')).toBeOnTheScreen();
    expect(screen.queryByTestId('blocco-a1')).toBeNull();
  });

  it('errore di lettura: "Riprova" rilegge', async () => {
    const refetch = jest.fn();
    mockLettura = () => ({ isError: true, refetch });
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));
    expect(refetch).toHaveBeenCalled();
    // Nessun numero in arrivo: né conteggio né la sua sagoma.
    expect(screen.queryByText(/appuntament/)).toBeNull();
    expect(screen.queryByTestId('skeleton', { includeHiddenElements: true })).toBeNull();
  });

  it('il titolo sta su una riga; con il testo ingrandito va a capo e dice il mese per intero', async () => {
    mockFascia.mockReturnValue('compatta');
    await renderRouter(rotte, { initialUrl: '/agenda' });
    const titolo = () => screen.getByRole('header', { name: 'Giovedì 10 dicembre' });
    const cosiCome = { normalizer: (t: string) => t };
    expect(titolo()).toHaveTextContent('Giovedì\u00a010\u00a0dic.', cosiCome);
    await act(async () => finestraLarga(390, 2));
    expect(titolo()).toHaveTextContent('Giovedì 10 dicembre.', cosiCome);
  });

  it('giorno senza orari né appuntamenti: il salone è chiuso', async () => {
    mockLettura = (dal) => ({ data: agendaDel(dal, true), isError: false, refetch: jest.fn() });
    await renderRouter(rotte, { initialUrl: '/agenda?giorno=2026-12-13' });
    expect(screen.getByTestId('agenda-chiuso')).toBeOnTheScreen();
    expect(screen.getByText('0 appuntamenti')).toBeOnTheScreen();
  });

  it('di un giorno passato non dice quanti ne ha fatti un barbiere solo', async () => {
    // Telefono: la colonna di Dario. Domani il conteggio c'è, ieri no.
    await renderRouter(rotte, { initialUrl: '/agenda?giorno=2026-12-11' });
    expect(screen.getByText(/^\d+ appuntament[io]$/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('agenda-oggi'));
    await fireEvent.press(screen.getByTestId('agenda-indietro'));
    expect(screen.getByRole('header', { name: 'Mercoledì 9 dicembre' })).toBeOnTheScreen();
    expect(screen.queryByText(/^\d+ appuntament[io]$/)).toBeNull();
  });

  it('su schermo largo un giorno passato conta il salone, non le colonne', async () => {
    mockFascia.mockReturnValue('media');
    await renderRouter(rotte, { initialUrl: '/agenda?giorno=2026-12-09' });
    expect(screen.getAllByText(/^\d+ appuntament[io]$/)).toHaveLength(1);
  });

  it('su schermo largo, con tutte le colonne, conta gli appuntamenti di tutti', async () => {
    mockFascia.mockReturnValue('media');
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(screen.getByText('Oggi, 2 appuntamenti')).toBeOnTheScreen();
  });

  it('senza rete: dati vecchi con l avviso', async () => {
    mockSoloLettura = true;
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(screen.getByText(/Dati non aggiornati/)).toBeOnTheScreen();
    expect(screen.getByTestId('blocco-a2')).toBeOnTheScreen();
  });
});

// 0.3.0-P18: la pagina che scorre è una sola per tutte le viste e tutti i giorni.
describe('agenda, da dove comincia la pagina', () => {
  const vaiA = jest.spyOn(
    (ScrollView as unknown as { prototype: { scrollTo: (a: { y?: number }) => void } }).prototype,
    'scrollTo',
  );
  beforeEach(() => vaiA.mockClear());
  // Anche la fila dei giorni è uno scorrevole, ma di lato: qui conta solo la pagina.
  const posizioni = () => vaiA.mock.calls.flatMap(([a]) => (a.y === undefined ? [] : [a.y]));
  // La griglia dice dove comincia: solo allora la pagina può scorrere fino ad adesso.
  const misuraGriglia = () =>
    fireEvent(screen.getByTestId('agenda-contenuto'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 400, width: 390, height: 1000 } },
    });

  it('la vista Giorno di oggi scorre fino ad adesso una volta sola, poi si torna dall alto', async () => {
    // Le 18 a Roma: la griglia comincia alle 9, un'ora prima di adesso è sotto.
    mockAdesso = '2026-12-10T17:00:00Z';
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await misuraGriglia();
    expect(posizioni()).toHaveLength(1);
    expect(posizioni()[0]).toBeGreaterThan(400);
    vaiA.mockClear();
    await fireEvent.press(screen.getByTestId('agenda-avanti'));
    expect(posizioni()).toEqual([0]);
    await fireEvent.press(screen.getByTestId('agenda-indietro'));
    expect(posizioni()).toEqual([0, 0]);
  });

  it('a giornata finita si apre dall alto, con titolo e giorni in vista', async () => {
    mockAdesso = '2026-12-10T21:30:00Z';
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await misuraGriglia();
    expect(posizioni()).toEqual([]);
  });

  it('l elenco comincia dall alto, anche oggi, e a ogni filtro', async () => {
    mockAdesso = '2026-12-10T17:00:00Z';
    await renderRouter(rotte, { initialUrl: '/agenda?vista=elenco' });
    await misuraGriglia();
    expect(posizioni()).toEqual([]);
    await fireEvent.press(screen.getByRole('radio', { name: 'Dario' }));
    expect(posizioni()).toEqual([0]);
  });

  it('aprire un appuntamento e tornare lascia la pagina dov era', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda?vista=elenco' });
    await fireEvent.press(screen.getByTestId('elenco-a2'));
    await act(async () => router.back());
    expect(posizioni()).toEqual([]);
  });
});

// 0.3.0-P32: con Luigi ultimo sembrava che nessun barbiere fosse scelto.
describe('agenda, pillole dei barbieri', () => {
  const misura = (testID: string, x: number, width: number) =>
    fireEvent(screen.getByTestId(testID), 'layout', {
      nativeEvent: { layout: { x, y: 0, width, height: 44 } },
    });

  it.each([
    ['fuori dallo schermo: la fila scorre fino a lui', 500, 1],
    ['già in vista: la fila sta ferma', 100, 0],
  ])('il barbiere scelto è %s', async (_nome, x, volte) => {
    const scorri = jest
      .spyOn(ScrollView.prototype as unknown as { scrollTo: () => void }, 'scrollTo')
      .mockImplementation(() => undefined);
    try {
      await renderRouter(rotte, { initialUrl: '/agenda' });
      const scelta = screen.getByRole('radio', { name: 'Dario' }).props.testID as string;
      scorri.mockClear();
      await misura('agenda-barbiere-scorre', 0, 390);
      await misura(scelta.replace('agenda-barbiere-', 'agenda-barbiere-posto-'), x, 90);
      expect(scorri).toHaveBeenCalledTimes(volte);
      if (volte) expect(scorri).toHaveBeenCalledWith({ x: 350, animated: false });
    } finally {
      scorri.mockRestore();
    }
  });
});

// 0.3.0-P17: la fila scorre libera con il dito, come le date di Prenota.
describe('agenda, striscia dei giorni', () => {
  const giorniDisegnati = () => {
    const tessere = screen.getAllByTestId(/^agenda-giorno-/);
    return tessere.map((t) => String(t.props.testID).slice('agenda-giorno-'.length));
  };

  it('comincia vicino al giorno aperto e va oltre la settimana', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    const giorni = giorniDisegnati();
    expect(giorni).toContain('2026-12-10');
    expect(giorni).toContain('2026-12-14');
    expect(screen.getByRole('radio', { name: 'Giovedì 10 dicembre, oggi' })).toBeChecked();
    await fireEvent.press(screen.getByTestId('agenda-giorno-2026-12-14'));
    expect(screen).toHaveSearchParams({ giorno: '2026-12-14' });
  });

  it('il primo del mese porta il nome del mese, e lo screen reader sente la data intera', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await act(async () => router.setParams({ giorno: '2027-01-03' }));
    const primo = screen.getByTestId('agenda-giorno-2027-01-01');
    expect(within(primo).getByText('gen')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Venerdì 1 gennaio' })).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('agenda-giorno-2027-01-02')).getByText('Sab'),
    ).toBeOnTheScreen();
  });

  it('cambiando giorno con le frecce la fila torna al giorno aperto', async () => {
    const vai = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await misuraFila();
    expect(vai).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Giorno dopo' }));
    expect(vai).toHaveBeenCalledTimes(1);
    vai.mockRestore();
  });

  // 0.3.0-P28: il riquadro saltava sul giorno toccato e poi la fila scorreva per centrarlo.
  it('un giorno che si vede già non muove la fila; ai bordi la fila lo riporta al centro', async () => {
    const vai = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await misuraFila();
    // In vista dal 7 al 14 dicembre: oggi, il 10, è al posto 371.
    await act(() =>
      screen.getByTestId('agenda-striscia').props.onViewableItemsChanged?.({
        viewableItems: [368, 369, 370, 371, 372, 373, 374, 375].map((item) => ({ item })),
        changed: [],
      }),
    );
    await fireEvent.press(screen.getByTestId('agenda-giorno-2026-12-12'));
    await fireEvent.press(screen.getByTestId('agenda-giorno-2026-12-08'));
    expect(screen).toHaveSearchParams({ giorno: '2026-12-08' });
    expect(vai).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('agenda-giorno-2026-12-14'));
    expect(vai).toHaveBeenCalledTimes(1);
    vai.mockRestore();
  });

  it('il titolo segue subito il giorno aperto, anche se la fila non può ancora scorrere', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await act(async () => router.setParams({ giorno: '2027-01-15' }));
    expect(screen.getByRole('header', { name: 'Venerdì 15 gennaio 2027' })).toBeOnTheScreen();
  });

  it('con lo screen reader resta la settimana: due anni di giorni in fila non finirebbero mai', async () => {
    const spia = jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(giorniDisegnati()).toEqual(
      ['07', '08', '09', '10', '11', '12', '13'].map((g) => `2026-12-${g}`),
    );
    spia.mockResolvedValue(false);
  });

  it('coperta da un altra pagina, prima di avere una misura, riparte dal giorno nuovo', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await act(async () => router.setParams({ giorno: '2027-02-10' }));
    expect(giorniDisegnati()).toContain('2027-02-10');
    expect(screen.getByRole('radio', { name: 'Mercoledì 10 febbraio' })).toBeChecked();
  });

  it('un giorno lontano dall indirizzo fa ripartire la fila da lì', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await act(async () => router.setParams({ giorno: '2030-02-28' }));
    expect(screen.getByRole('radio', { name: 'Giovedì 28 febbraio' })).toBeChecked();
    expect(screen.getByRole('header', { name: 'Giovedì 28 febbraio 2030' })).toBeOnTheScreen();
  });
});

describe('agenda, vista Settimana', () => {
  beforeEach(() => mockFascia.mockReturnValue('media'));

  it('i segmenti aprono la settimana del mio barbiere, dal lunedì', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await fireEvent.press(screen.getByRole('tab', { name: 'Settimana' }));
    expect(screen).toHaveSearchParams({ vista: 'settimana' });
    expect(mockRichieste).toContainEqual({ dal: '2026-12-07', giorni: 7 });
    expect(screen.getByRole('header', { name: '7 – 13 dicembre' })).toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: 'Settimana' })).toBeSelected();
    // Solo Dario, solo i giorni in cui lavora: martedì, giovedì e sabato.
    // Il totale della settimana sarebbe di un barbiere solo: non si dice. Dei giorni passati nemmeno
    // quello del giorno; da oggi in poi sì, serve a dividersi i clienti (art. 4, T5-10).
    expect(screen.queryByText(/Questa settimana|3 appuntamenti/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Martedì 8 dicembre' })).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Sabato 12 dicembre, 1 appuntamento' }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Dario' })).toBeChecked();
    expect(screen.getByTestId('settimana-giorno-2026-12-08')).toBeOnTheScreen();
    expect(screen.queryByTestId('settimana-giorno-2026-12-09')).toBeNull();
    expect(screen.getByTestId('blocco-s1')).toBeOnTheScreen();
    expect(screen.queryByTestId('blocco-a1')).toBeNull();
    // Oggi: "libero alle" solo sul giovedì, e la linea dell'ora.
    expect(screen.getByText('1 oggi · libero alle 15:00')).toBeOnTheScreen();
    expect(screen.getByLabelText('Adesso, 11:40')).toBeTruthy();
  });

  it('un altro barbiere, le frecce di sette giorni e il tocco su un giorno', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda?vista=settimana' });
    await fireEvent.press(screen.getByRole('radio', { name: 'Luigi' }));
    expect(screen.getByTestId('blocco-a1')).toBeOnTheScreen();
    expect(screen.queryByTestId('settimana-giorno-2026-12-08')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Settimana dopo' }));
    expect(screen).toHaveSearchParams({ giorno: '2026-12-17', vista: 'settimana', barbiere: 'b1' });
    expect(screen.getByRole('header', { name: '14 – 20 dicembre' })).toBeOnTheScreen();
    expect(screen.queryByLabelText('Adesso, 11:40')).toBeNull();

    await fireEvent.press(screen.getByTestId('settimana-giorno-2026-12-17'));
    expect(screen).toHaveSearchParams({ giorno: '2026-12-17', vista: 'giorno', barbiere: 'b1' });
    expect(screen.getByRole('header', { name: 'Giovedì 17 dicembre' })).toBeOnTheScreen();
  });

  it('la lettura di un giorno solo non vale come settimana', async () => {
    mockLettura = (dal, giorni) => ({
      data: giorni === 7 ? agendaDel(dal, true) : agendaDel(dal),
      isError: false,
      refetch: jest.fn(),
    });
    await renderRouter(rotte, { initialUrl: '/agenda?vista=settimana' });
    expect(screen.getByLabelText('Caricamento dell’agenda')).toBeOnTheScreen();
  });

  it('una settimana senza orari né appuntamenti del barbiere lo dice', async () => {
    mockLettura = (dal) => ({
      data: agendaSettimana(dal, true),
      isError: false,
      refetch: jest.fn(),
    });
    await renderRouter(rotte, { initialUrl: '/agenda?vista=settimana' });
    expect(
      screen.getByText('Nessun orario e nessun appuntamento in questa settimana.'),
    ).toBeOnTheScreen();
  });

  it('su un tablet con il testo al 200% le colonne non ci stanno: una alla volta, come sul telefono', async () => {
    finestraLarga(744, 2);
    await renderRouter(rotte, { initialUrl: '/agenda?vista=settimana' });
    expect(screen.queryByRole('tab', { name: 'Settimana' })).toBeNull();
    expect(screen.getByRole('header', { name: 'Giovedì 10 dicembre' })).toBeOnTheScreen();
  });

  it('sul telefono in verticale la settimana non c è: si vede il giorno', async () => {
    mockFascia.mockReturnValue('compatta');
    await renderRouter(rotte, { initialUrl: '/agenda?vista=settimana' });
    expect(screen.queryByRole('tab', { name: 'Settimana' })).toBeNull();
    expect(screen.getByRole('header', { name: 'Giovedì 10 dicembre' })).toBeOnTheScreen();
    expect(mockRichieste).not.toContainEqual({ dal: '2026-12-07', giorni: 7 });
  });
});

describe('agenda, vista Elenco', () => {
  function annullato(id: string, ora: string, motivo: string | null) {
    return {
      id,
      barbiereId: 'b1',
      barbiere: 'Luigi',
      servizio: 'Barba',
      inizio: new Date(`2026-12-10T${ora}:00Z`),
      ora,
      cliente: 'Sara P.',
      tipoCliente: 'app',
      motivo,
    };
  }

  it('i segmenti del telefono sono Giorno ed Elenco; l elenco ha tutti in ordine di ora', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(screen.queryByRole('tab', { name: 'Settimana' })).toBeNull();
    await fireEvent.press(screen.getByRole('tab', { name: 'Elenco' }));
    expect(screen).toHaveSearchParams({ vista: 'elenco' });
    const righe = screen.getAllByTestId(/^elenco-a\d/);
    expect(righe.map((r) => r.props.testID)).toEqual(['elenco-a1', 'elenco-a2']);
    expect(screen.getByLabelText('11:30, Paolo G., Taglio, con Dario, In corso')).toBeTruthy();
    expect(screen.getByLabelText('10:00, Luca B., Taglio, con Luigi, Passato')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Tutti' })).toBeChecked();
    // Una riga apre il dettaglio.
    await fireEvent.press(screen.getByRole('button', { name: /^11:30, Paolo G\./ }));
    expect(screen).toHavePathname('/agenda/a2');
  });

  it('il filtro di un barbiere tiene solo i suoi e sta nell indirizzo', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda?vista=elenco' });
    await fireEvent.press(screen.getByRole('radio', { name: 'Luigi' }));
    expect(screen).toHaveSearchParams({ vista: 'elenco', filtro: 'b1' });
    expect(screen.getByTestId('elenco-a1')).toBeOnTheScreen();
    expect(screen.queryByTestId('elenco-a2')).toBeNull();
    // La testata conta quelli mostrati, non tutto il salone.
    expect(screen.getByText('Oggi, 1 appuntamento')).toBeOnTheScreen();
  });

  it('un filtro sconosciuto nell indirizzo vale come "Tutti"', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda?vista=elenco&filtro=nessuno' });
    expect(screen.getByRole('radio', { name: 'Tutti' })).toBeChecked();
    expect(screen.getAllByTestId(/^elenco-a\d/)).toHaveLength(2);
  });

  it('"Annullati" legge gli annullati solo quando è scelto e dice il motivo', async () => {
    mockAnnullati = (dal) => ({
      data: {
        dal,
        giorni: 1,
        fuso: 'Europe/Rome',
        annullati: [annullato('x1', '9:00', 'disdetta_cliente'), annullato('x2', '12:00', null)],
      },
      isError: false,
      refetch: jest.fn(),
    });
    await renderRouter(rotte, { initialUrl: '/agenda?vista=elenco' });
    expect(mockLettureAnnullati.some((l) => l.abilitata)).toBe(false);
    await fireEvent.press(screen.getByRole('radio', { name: 'Annullati' }));
    expect(mockLettureAnnullati.at(-1)).toEqual({ dal: '2026-12-10', abilitata: true });
    expect(
      screen.getByLabelText('9:00, Sara P., Barba, con Luigi, Disdetto dal cliente'),
    ).toBeTruthy();
    expect(screen.getByLabelText('12:00, Sara P., Barba, con Luigi, Annullato')).toBeTruthy();
    expect(screen.queryByTestId('elenco-a1')).toBeNull();
    expect(screen.getByText('Oggi, 2 annullati')).toBeOnTheScreen();
  });

  it('annullati: nessuno, poi errore con "Riprova"', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda?vista=elenco&filtro=annullati' });
    expect(screen.getByText('Nessun appuntamento annullato in questo giorno.')).toBeOnTheScreen();

    const refetch = jest.fn();
    mockAnnullati = () => ({ isError: true, refetch });
    await renderRouter(rotte, { initialUrl: '/agenda?vista=elenco&filtro=annullati' });
    // Nessun conteggio (né skeleton) in testata: l'errore è nella sezione.
    expect(screen.queryByText(/annullat[oi]$|appuntament[oi]$/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));
    expect(refetch).toHaveBeenCalled();
  });

  it('gli annullati di un altro giorno (segnaposto) non si mostrano: skeleton', async () => {
    mockAnnullati = () => ({
      data: {
        dal: '2026-12-09',
        giorni: 1,
        fuso: 'Europe/Rome',
        annullati: [annullato('x1', '9:00', 'salone')],
      },
      isError: false,
      refetch: jest.fn(),
    });
    await renderRouter(rotte, { initialUrl: '/agenda?vista=elenco&filtro=annullati' });
    expect(screen.getByLabelText('Caricamento dell’elenco')).toBeOnTheScreen();
    expect(screen.queryByTestId('elenco-x1')).toBeNull();
  });

  it('un barbiere senza appuntamenti quel giorno lo dice', async () => {
    mockLettura = (dal) => ({ data: agendaDel(dal, true), isError: false, refetch: jest.fn() });
    await renderRouter(rotte, { initialUrl: '/agenda?vista=elenco&filtro=b2' });
    expect(screen.getByText('Nessun appuntamento per Dario in questo giorno.')).toBeOnTheScreen();
  });

  it('sul telefono "Tutti" tra le pillole del giorno apre l elenco', async () => {
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await fireEvent.press(screen.getByRole('radio', { name: 'Tutti' }));
    expect(screen).toHaveSearchParams({ vista: 'elenco', filtro: 'tutti' });
    expect(screen.getByTestId('elenco-agenda')).toBeOnTheScreen();
  });

  it('con lo screen reader acceso l agenda si apre sull elenco, e la griglia resta raggiungibile', async () => {
    const spia = jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(await screen.findByTestId('elenco-agenda')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('tab', { name: 'Giorno' }));
    expect(screen).toHaveSearchParams({ vista: 'giorno' });
    expect(screen.getByTestId('blocco-a2')).toBeOnTheScreen();
    spia.mockRestore();
  });

  it('sul sito (dove React Native Web dice sempre "acceso") l agenda si apre sul giorno', async () => {
    const originale = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const spia = jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    try {
      await renderRouter(rotte, { initialUrl: '/agenda' });
      expect(screen.getByRole('tab', { name: 'Giorno' })).toBeSelected();
      expect(screen.queryByTestId('elenco-agenda')).toBeNull();
      expect(spia).not.toHaveBeenCalled();
    } finally {
      spia.mockRestore();
      Object.defineProperty(Platform, 'OS', { value: originale, configurable: true });
    }
  });
});

it('chiuso un dettaglio aperto da un indirizzo, quello dell’agenda resta pulito (prova 0.3.0, P5)', async () => {
  await renderRouter(rotte, { initialUrl: '/agenda?id=c0000000-0000-4000-8000-000000000001' });
  expect(await screen.findByRole('header', { name: 'Giovedì 10 dicembre' })).toBeOnTheScreen();
  expect(screen).toHaveSearchParams({});
});

describe('agenda in tempo reale', () => {
  it('la schermata in primo piano tiene acceso il tempo reale', async () => {
    mockTempoReale.length = 0;
    await renderRouter(rotte, { initialUrl: '/agenda' });
    expect(mockTempoReale.at(-1)).toBe(true);
  });

  it('resta acceso con il dettaglio aperto sopra: niente uscita e rientro a ogni tocco', async () => {
    mockTempoReale.length = 0;
    await renderRouter(rotte, { initialUrl: '/agenda' });
    await act(() => router.push('/agenda/c0000000-0000-4000-8000-000000000001'));
    expect(screen).toHavePathname('/agenda/c0000000-0000-4000-8000-000000000001');
    expect(mockTempoReale).not.toContain(false);
  });
});
