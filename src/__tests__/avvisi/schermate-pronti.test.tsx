// Avvisi (schermate 33 e 34) con il router e il database finti: accendere e spegnere dall'elenco,
// il modulo, conflitto, risposta persa, doppio tocco, uscita con modifiche, senza rete.
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { clientFinto, type Esito, type Richiesta } from '@/aiuti-test/client-supabase-finto';
import { ElencoAvvisi } from '@/components/avvisi/elenco';
import { ModuloAvvisoPronto } from '@/components/avvisi/modulo-pronto';
import { creaClientDati } from '@/lib/dati/client';
import { azzeraStatoRete, segnaEsitoLettura } from '@/lib/gestionale';
import { supabase } from '@/lib/supabase';

const mockNavigazione = { isFocused: jest.fn(() => true) };
const mockSblocca = jest.fn();
const mockUscita: { ferma: boolean; prova: (o: { repeat: () => void }) => void } = {
  ferma: false,
  prova: () => {},
};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  useNavigation: () => mockNavigazione,
  usePreventRemove: (ferma: boolean, prova: (o: { repeat: () => void }) => void) => {
    mockUscita.ferma = ferma;
    mockUscita.prova = prova;
    return mockSblocca;
  },
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: { user: { id: 'u1' } }, caricamento: false, configurato: true }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/salone', () => ({
  ...jest.requireActual('@/lib/salone'),
  useSalone: () => ({ data: { fuso: 'Europe/Rome' } }),
}));

const riga = (tipo: string, p: Record<string, unknown> = {}) => ({
  tipo,
  attivo: false,
  titolo: 'Buona festa, [nome]!',
  testo: 'Tanti auguri da tutto il salone.',
  azione: null,
  ora: '09:00',
  email: false,
  sconto_percento: null,
  sconto_giorni: null,
  settimane: null,
  versione: 'v1',
  ...p,
});
const compleanno = riga('compleanno', {
  azione: 'prenota',
  sconto_percento: 15,
  sconto_giorni: 30,
});
const errore = (hint: string): Esito => ({
  data: null,
  error: { code: 'P0001', hint, message: hint },
});

const salva = jest.fn<Esito | Promise<Esito>, [Record<string, unknown>]>();
let pronti: Record<string, unknown>[] = [];
let emailAlGiorno = 0;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-26T17:00:00Z') });
  jest.clearAllMocks();
  azzeraStatoRete();
  emailAlGiorno = 0;
  pronti = [
    compleanno,
    riga('onomastico'),
    riga('natale', { attivo: true }),
    riga('pasqua'),
    riga('assenza', { settimane: 5 }),
  ];
  // Come il database: controlla la versione, scrive e risponde l'avviso nuovo.
  salva.mockImplementation((v) => {
    const prima = pronti.find((p) => p.tipo === v.tipo);
    if (prima?.versione !== v.versione) return errore('contenuto_cambiato');
    const dopo = { ...prima, ...v, versione: `${prima?.versione}+` };
    pronti = pronti.map((p) => (p.tipo === v.tipo ? dopo : p));
    return { data: dopo, error: null };
  });
  const finto = clientFinto({
    'rpc:salone_avvisi': () => ({
      data: { pronti, programmati: [], conclusi: [], email_al_giorno: emailAlGiorno },
      error: null,
    }),
    'rpc:salva_avviso_automatico': (r: Richiesta) =>
      salva(r.valori as Record<string, unknown>) as Esito,
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
});
afterEach(() => jest.useRealTimers());

async function apri(schermata: ReactNode) {
  const client = creaClientDati();
  await render(<QueryClientProvider client={client}>{schermata}</QueryClientProvider>);
  return client;
}
const levetta = (tipo: string) => screen.getByTestId(`levetta-${tipo}`);

describe('elenco', () => {
  it('mostra i cinque avvisi con il giorno e chi è acceso', async () => {
    await apri(<ElencoAvvisi />);
    expect(
      await screen.findByText('Il giorno del compleanno, alle 9:00 · 15% di sconto'),
    ).toBeTruthy();
    expect(screen.getByText('Dopo 5 settimane senza venire, alle 9:00')).toBeTruthy();
    expect(levetta('natale').props.value).toBe(true);
    expect(levetta('compleanno').props.value).toBe(false);
    await fireEvent.press(screen.getByTestId('avviso-pasqua'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/avvisi/pronti/[tipo]',
      params: { tipo: 'pasqua' },
    });
  });

  it('accendere fa rileggere il testo; dopo l’ora di oggi dice "da domani"; un tocco solo conta', async () => {
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('avvisi-pronti');
    await fireEvent(levetta('compleanno'), 'valueChange', true);
    const pannello = within(screen.getByTestId('pannello-accendi'));
    expect(pannello.getByText('Buona festa, Marco!')).toBeTruthy();
    expect(pannello.getByText(/comincia domani/)).toBeTruthy();
    expect(salva).not.toHaveBeenCalled();
    const conferma = screen.getByTestId('conferma-accendi');
    await act(async () => {
      void fireEvent.press(conferma);
      void fireEvent.press(conferma);
    });
    expect(
      await screen.findByText(
        '“Compleanno” è acceso. Oggi le 9:00 sono già passate: comincia domani.',
      ),
    ).toBeTruthy();
    expect(salva).toHaveBeenCalledTimes(1);
    expect(salva).toHaveBeenCalledWith({
      tipo: 'compleanno',
      attivo: true,
      titolo: 'Buona festa, [nome]!',
      testo: 'Tanti auguri da tutto il salone.',
      azione: 'prenota',
      ora: '09:00',
      email: false,
      sconto_percento: 15,
      sconto_giorni: 30,
      settimane: null,
      versione: 'v1',
    });
    expect(levetta('compleanno').props.value).toBe(true);
  });

  it('spegnere è subito', async () => {
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('avvisi-pronti');
    await fireEvent(levetta('natale'), 'valueChange', false);
    expect(await screen.findByText('“Natale” è spento.')).toBeTruthy();
    expect(levetta('natale').props.value).toBe(false);
  });

  it('cambiato da un altro: non si accende niente e si vede il valore di adesso', async () => {
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('avvisi-pronti');
    pronti = pronti.map((p) => ({ ...p, versione: 'v2' }));
    await fireEvent(levetta('natale'), 'valueChange', false);
    expect(await screen.findByText(/Qualcuno l’ha cambiato intanto/)).toBeTruthy();
    expect(levetta('natale').props.value).toBe(true);
  });

  it('senza rete le levette sono ferme', async () => {
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('avvisi-pronti');
    await act(async () => segnaEsitoLettura(new TypeError('Network request failed')));
    expect(levetta('natale').props.disabled).toBe(true);
    expect(screen.getByText(/si possono solo guardare/)).toBeTruthy();
  });
});

describe('modulo', () => {
  async function apriModulo(tipo = 'compleanno') {
    const client = await apri(<ModuloAvvisoPronto tipo={tipo} />);
    await screen.findByTestId('anteprima-avviso');
    return client;
  }
  const scrivi = (campo: string, testo: string) =>
    fireEvent.changeText(screen.getByTestId(`campo-${campo}`), testo);
  const premiSalva = () => fireEvent.press(screen.getByTestId('salva-avviso'));

  it('l’anteprima segue quello che si scrive, e si salva tutto insieme', async () => {
    await apriModulo();
    await scrivi('titolo', 'Ehi [Nome], auguri');
    await scrivi('scontoPercento', '20');
    await fireEvent.press(screen.getByTestId('azione-vetrina'));
    const anteprima = within(screen.getByTestId('anteprima-avviso'));
    expect(anteprima.getByText('Ehi Marco, auguri')).toBeTruthy();
    expect(anteprima.getByText(/^20% di sconto/)).toBeTruthy();
    expect(anteprima.getByText('Guarda la vetrina')).toBeTruthy();
    await premiSalva();
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(mockSblocca).toHaveBeenCalled();
    expect(salva.mock.calls[0]?.[0]).toMatchObject({
      titolo: 'Ehi [nome], auguri',
      sconto_percento: 20,
      azione: 'vetrina',
    });
  });

  it('con un campo sbagliato non parte e lo dice sotto', async () => {
    await apriModulo();
    await scrivi('testo', 'c'.repeat(161));
    await premiSalva();
    expect(await screen.findByText('Al massimo 160 caratteri.')).toBeTruthy();
    expect(salva).not.toHaveBeenCalled();
  });

  it('senza modifiche torna indietro senza chiamare il server', async () => {
    await apriModulo();
    await premiSalva();
    expect(router.back).toHaveBeenCalled();
    expect(salva).not.toHaveBeenCalled();
  });

  it('acceso dopo l’ora di oggi dice "da domani" prima di salvare', async () => {
    await apriModulo();
    expect(screen.queryByText(/comincia domani/)).toBeNull();
    await fireEvent.press(screen.getByTestId('interruttore-attivo'));
    expect(screen.getByText(/comincia domani/)).toBeTruthy();
  });

  it('versione vecchia: restano le modifiche fatte qui, sui valori nuovi, e si salva di nuovo', async () => {
    await apriModulo();
    await scrivi('titolo', 'Il mio titolo');
    pronti = pronti.map((p) => ({ ...p, testo: 'Scritto da un altro.', versione: 'v2' }));
    await premiSalva();
    expect(await screen.findByText(/Qualcuno l’ha cambiato intanto/)).toBeTruthy();
    expect(screen.getByTestId('campo-titolo').props.value).toBe('Il mio titolo');
    expect(screen.getByTestId('campo-testo').props.value).toBe('Scritto da un altro.');
    await premiSalva();
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(salva).toHaveBeenLastCalledWith(
      expect.objectContaining({
        titolo: 'Il mio titolo',
        testo: 'Scritto da un altro.',
        versione: 'v2',
      }),
    );
  });

  it('risposta persa ma salvataggio arrivato: torna indietro', async () => {
    await apriModulo();
    await scrivi('titolo', 'Un altro titolo');
    salva.mockImplementationOnce((v) => {
      pronti = pronti.map((p) => (p.tipo === v.tipo ? { ...p, ...v, versione: 'v2' } : p));
      throw new TypeError('Network request failed');
    });
    await premiSalva();
    await waitFor(() => expect(router.back).toHaveBeenCalled());
  });

  it('esce con modifiche solo se lo conferma', async () => {
    await apriModulo();
    expect(mockUscita.ferma).toBe(false);
    await scrivi('titolo', 'Un altro titolo');
    expect(mockUscita.ferma).toBe(true);
    const repeat = jest.fn();
    await act(async () => mockUscita.prova({ repeat }));
    await fireEvent.press(screen.getByTestId('resta-nell-avviso'));
    expect(repeat).not.toHaveBeenCalled();
    expect(screen.getByTestId('campo-titolo').props.value).toBe('Un altro titolo');
    await act(async () => mockUscita.prova({ repeat }));
    await fireEvent.press(screen.getByTestId('esci-senza-salvare'));
    expect(repeat).toHaveBeenCalledTimes(1);
    expect(salva).not.toHaveBeenCalled();
  });

  it('mette il nome dove c’è il cursore', async () => {
    await apriModulo();
    await scrivi('titolo', 'Auguri a te');
    await fireEvent(screen.getByTestId('campo-titolo'), 'selectionChange', {
      nativeEvent: { selection: { start: 6, end: 6 } },
    });
    await fireEvent.press(screen.getByTestId('nome-nel-titolo'));
    expect(screen.getByTestId('campo-titolo').props.value).toBe('Auguri [nome] a te');
    expect(screen.queryByTestId('nome-nel-titolo')).toBeNull();
  });

  it('propone l’email solo se il tetto non è a zero', async () => {
    await apriModulo('assenza');
    expect(screen.queryByTestId('interruttore-email')).toBeNull();
    expect(screen.getByText(/per ora sono spente/)).toBeTruthy();
    await screen.unmount();
    emailAlGiorno = 10;
    await apriModulo('assenza');
    expect(screen.getByTestId('interruttore-email')).toBeTruthy();
  });

  it('un tipo che non esiste', async () => {
    await apri(<ModuloAvvisoPronto tipo="ferragosto" />);
    expect(await screen.findByText('Avviso non trovato.')).toBeTruthy();
  });
});
