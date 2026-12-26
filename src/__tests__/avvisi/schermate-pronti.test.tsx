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
import { chiaviRuolo } from '@/lib/ruolo';
import { supabase } from '@/lib/supabase';

const mockNavigazione = { isFocused: jest.fn(() => true) };
const mockSblocca = jest.fn();
const mockUscita: { ferma: boolean; prova: (o: { repeat: () => void }) => void } = {
  ferma: false,
  prova: () => {},
};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  useIsFocused: () => true,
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
const mockAttivi = { si: true };
jest.mock('@/lib/gestionale/avvisi-attivi', () => ({
  get avvisiAttivi() {
    return mockAttivi.si;
  },
}));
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
let perCliente: number | undefined;
/** Se c'è, la lettura fallisce così. */
let erroreLettura: unknown = null;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-26T17:00:00Z') });
  jest.clearAllMocks();
  mockAttivi.si = true;
  azzeraStatoRete();
  emailAlGiorno = 0;
  perCliente = undefined;
  erroreLettura = null;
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
    'rpc:salone_avvisi': () => {
      if (erroreLettura instanceof Error) throw erroreLettura;
      return {
        data: {
          pronti,
          programmati: [],
          conclusi: [],
          email_al_giorno: emailAlGiorno,
          avvisi_per_cliente: perCliente,
        },
        error: erroreLettura as never,
      };
    },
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

  it('finché la spedizione non è pronta non si accende niente', async () => {
    mockAttivi.si = false;
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('avvisi-pronti');
    await fireEvent(levetta('compleanno'), 'valueChange', true);
    expect(screen.getByText(/Si potrà accendere con il prossimo aggiornamento/)).toBeTruthy();
    expect(screen.getByTestId('conferma-accendi')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('conferma-accendi'));
    expect(salva).not.toHaveBeenCalled();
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

  it('risposta persa ma arrivata: dice com’è andata davvero', async () => {
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('avvisi-pronti');
    salva.mockImplementationOnce((v) => {
      pronti = pronti.map((p) => (p.tipo === v.tipo ? { ...p, ...v, versione: 'v2' } : p));
      throw new TypeError('Network request failed');
    });
    await fireEvent(levetta('natale'), 'valueChange', false);
    expect(await screen.findByText('“Natale” è spento.')).toBeTruthy();
    expect(screen.queryByText(/Non sappiamo/)).toBeNull();
  });

  it('mentre salva mostra già la scelta nuova e un secondo tocco non conta', async () => {
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('avvisi-pronti');
    let rispondi: (e: Esito) => void = () => {};
    salva.mockImplementationOnce(() => new Promise<Esito>((r) => (rispondi = r)));
    await fireEvent(levetta('natale'), 'valueChange', false);
    expect(levetta('natale').props.value).toBe(false);
    await fireEvent(levetta('pasqua'), 'valueChange', true);
    expect(screen.queryByTestId('pannello-accendi')).toBeNull();
    await act(async () => rispondi(errore('mai_visto')));
    expect(await screen.findByText(/Riprova tra poco/)).toBeTruthy();
    expect(levetta('natale').props.value).toBe(true);
    expect(salva).toHaveBeenCalledTimes(1);
  });

  it('aprendo un avviso l’esito di prima sparisce', async () => {
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('avvisi-pronti');
    await fireEvent(levetta('natale'), 'valueChange', false);
    await screen.findByText('“Natale” è spento.');
    await fireEvent.press(screen.getByTestId('avviso-natale'));
    expect(screen.queryByText('“Natale” è spento.')).toBeNull();
  });

  it('se non si legge propone "Riprova"', async () => {
    erroreLettura = { code: 'P0001', message: 'no' };
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('errore-avvisi');
    erroreLettura = null;
    await fireEvent.press(screen.getByText('Riprova'));
    expect(await screen.findByTestId('avvisi-pronti')).toBeTruthy();
  });

  it.each(['lettura', 'scrittura'])('ruolo tolto in %s: si rilegge il ruolo', async (dove) => {
    if (dove === 'lettura') erroreLettura = { code: '42501', message: 'no' };
    const client = await apri(<ElencoAvvisi />);
    const rilegge = jest.spyOn(client, 'invalidateQueries');
    if (dove === 'lettura') {
      await screen.findByTestId('errore-avvisi');
      await fireEvent.press(screen.getByText('Riprova'));
    } else {
      await screen.findByTestId('avvisi-pronti');
      salva.mockReturnValue({ data: null, error: { code: '42501', message: 'no' } });
      await fireEvent(levetta('natale'), 'valueChange', false);
    }
    await waitFor(() =>
      expect(rilegge).toHaveBeenCalledWith({ queryKey: chiaviRuolo.ruolo('u1') }),
    );
  });

  it('senza rete le levette sono ferme, e ripartono da sole quando torna', async () => {
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('avvisi-pronti');
    await act(async () => segnaEsitoLettura(new TypeError('Network request failed')));
    expect(levetta('natale').props.disabled).toBe(true);
    expect(screen.getByText(/si possono solo guardare/)).toBeTruthy();
    await act(async () => jest.advanceTimersByTimeAsync(11_000));
    expect(levetta('natale').props.disabled).toBe(false);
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

  it('passare ad acceso chiede conferma con il testo nuovo; "Rivedi il testo" non salva', async () => {
    await apriModulo();
    await scrivi('titolo', 'Auguri nuovi');
    await fireEvent.press(screen.getByTestId('interruttore-attivo'));
    await premiSalva();
    const pannello = within(screen.getByTestId('pannello-accendi'));
    expect(pannello.getByText('Auguri nuovi')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('torna-al-testo'));
    expect(salva).not.toHaveBeenCalled();
    await premiSalva();
    const conferma = screen.getByTestId('conferma-accendi');
    await act(async () => {
      void fireEvent.press(conferma);
      void fireEvent.press(conferma);
    });
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(salva).toHaveBeenCalledTimes(1);
    expect(salva).toHaveBeenCalledWith(
      expect.objectContaining({ attivo: true, titolo: 'Auguri nuovi' }),
    );
  });

  it('un avviso già acceso si salva senza conferma, con ora ed email nuove', async () => {
    emailAlGiorno = 10;
    await apriModulo('natale');
    expect(screen.queryByText(/anno prossimo/)).toBeNull();
    await fireEvent.press(
      screen.getByLabelText(/^A che ora parte.*15 minuti|15 minuti.*[Pp]iù|^Più/),
    );
    await fireEvent.press(screen.getByTestId('interruttore-email'));
    await premiSalva();
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(salva).toHaveBeenCalledWith(expect.objectContaining({ ora: '09:15', email: true }));
  });

  it('mentre salva: un tocco solo, campi fermi e l’uscita non promette niente', async () => {
    await apriModulo();
    await scrivi('titolo', 'Un altro titolo');
    let rispondi: (e: Esito) => void = () => {};
    salva.mockImplementationOnce(() => new Promise<Esito>((r) => (rispondi = r)));
    const pulsante = screen.getByTestId('salva-avviso');
    await act(async () => {
      void fireEvent.press(pulsante);
      void fireEvent.press(pulsante);
    });
    expect(salva).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('campo-titolo').props.editable).toBe(false);
    expect(mockUscita.ferma).toBe(true);
    await act(async () => mockUscita.prova({ repeat: jest.fn() }));
    expect(screen.queryByTestId('esci-senza-salvare')).toBeNull();
    await act(async () => rispondi(errore('mai_visto')));
    expect(screen.getByTestId('campo-titolo').props.editable).toBe(true);
    expect(screen.getByTestId('campo-titolo').props.value).toBe('Un altro titolo');
  });

  it('salvato mentre si guarda un’altra scheda: resta qui e non è più "da salvare"', async () => {
    await apriModulo();
    await scrivi('titolo', 'Un altro titolo');
    mockNavigazione.isFocused.mockReturnValueOnce(false);
    await premiSalva();
    await waitFor(() => expect(mockUscita.ferma).toBe(false));
    expect(router.back).not.toHaveBeenCalled();
    expect(screen.getByTestId('campo-titolo').props.value).toBe('Un altro titolo');
  });

  it.each([
    ['compleanno', 'titolo_non_valido', /^Il titolo va da 3/],
    ['compleanno', 'testo_non_valido', /^Il testo va da 10/],
    ['compleanno', 'ora_non_valida', /^Gli avvisi partono tra/],
    ['compleanno', 'sconto_non_valido', /^Dal 5 al 50 per cento/],
    ['assenza', 'settimane_non_valide', 'Un numero da 3 a 26.'],
  ])('%s: %s dal server va sotto il campo', async (tipo, hint, testo) => {
    await apriModulo(tipo);
    await scrivi('titolo', 'Un altro titolo');
    salva.mockReturnValueOnce(errore(hint));
    await premiSalva();
    expect(await screen.findByText(testo)).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('cambiato da un altro e non si riesce a rileggere: non dice di mostrare i valori nuovi', async () => {
    await apriModulo();
    await scrivi('titolo', 'Il mio titolo');
    salva.mockReturnValueOnce(errore('contenuto_cambiato'));
    erroreLettura = { code: 'P0001', message: 'no' };
    await premiSalva();
    expect(await screen.findByText(/i valori nuovi non si leggono/)).toBeTruthy();
    expect(screen.queryByText(/Adesso vedi/)).toBeNull();
    expect(screen.getByTestId('campo-titolo').props.value).toBe('Il mio titolo');
  });

  it('caduta la rete non si salva; quando torna si salva quello che era scritto', async () => {
    await apriModulo();
    await scrivi('titolo', 'Un altro titolo');
    erroreLettura = new TypeError('Network request failed');
    await act(async () => segnaEsitoLettura(erroreLettura));
    await premiSalva();
    expect(salva).not.toHaveBeenCalled();
    erroreLettura = null;
    await act(async () => jest.advanceTimersByTimeAsync(11_000));
    await premiSalva();
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(salva).toHaveBeenCalledWith(expect.objectContaining({ titolo: 'Un altro titolo' }));
  });

  it('una lettura più nuova si vede, se qui non si è cambiato niente', async () => {
    const client = await apriModulo();
    pronti = pronti.map((p) => ({ ...p, titolo: 'Di un altro', versione: 'v2' }));
    await act(async () => client.invalidateQueries());
    await waitFor(() => expect(screen.getByTestId('campo-titolo').props.value).toBe('Di un altro'));
  });

  it('dice a chi non arriva e quanti al mese, come nel database', async () => {
    await apriModulo('assenza');
    expect(screen.getByText(/chi manca già da più tempo non lo riceve/)).toBeTruthy();
    expect(screen.getByText(/Lo staff e chi ha meno di 14 anni.*al massimo 2 avvisi/)).toBeTruthy();
    await screen.unmount();
    perCliente = 1;
    await apriModulo('assenza');
    expect(screen.getByText(/al massimo un avviso in 30 giorni/)).toBeTruthy();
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
