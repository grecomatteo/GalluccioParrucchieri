// Avvisi scritti a mano (schermate 33 e 34) con il router e il database finti: programmare, inviare
// adesso con conferma, risposta persa senza doppioni, annullare, due proprietari, conto, senza rete.
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { clientFinto, type Esito, type Richiesta } from '@/aiuti-test/client-supabase-finto';
import { ElencoAvvisi } from '@/components/avvisi/elenco';
import { SchermataAvvisoScritto } from '@/components/avvisi/scritto';
import { creaClientDati } from '@/lib/dati/client';
import { azzeraStatoRete, chiaviGestionale, segnaEsitoLettura } from '@/lib/gestionale';
import { supabase } from '@/lib/supabase';

const mockVista = { si: true };
const mockNavigazione = { isFocused: jest.fn(() => true) };
const mockUscita: { ferma: boolean; prova: (o: { repeat: () => void }) => void } = {
  ferma: false,
  prova: () => {},
};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  useIsFocused: () => mockVista.si,
  useNavigation: () => mockNavigazione,
  usePreventRemove: (ferma: boolean, prova: (o: { repeat: () => void }) => void) => {
    mockUscita.ferma = ferma;
    mockUscita.prova = prova;
    return jest.fn();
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
  useBarbieri: () => ({ data: [{ id: 'b1', nome: 'Luigi G.' }] }),
}));

const riga = (p: Record<string, unknown> = {}) => ({
  id: 'a1',
  titolo: 'Novità in vetrina',
  testo: 'Sono arrivate le cere nuove.',
  azione: null,
  email: false,
  a_chi: 'tutti',
  settimane: null,
  barbiere_id: null,
  barbiere: null,
  invia_il: '2026-12-28T09:00:00+00:00',
  stato: 'programmato',
  inviati: 0,
  saltati: 0,
  concluso_il: null,
  versione: 'v1',
  ...p,
});
const rifiuto = (hint: string): Esito => ({
  data: null,
  error: { code: 'P0001', hint, message: hint },
});
const caduta = () => {
  throw new TypeError('Network request failed');
};

type Valori = Record<string, unknown>;
const salva = jest.fn<Esito, [Valori]>();
const annulla = jest.fn<Esito, [Valori]>();
/** Se risponde qualcosa, l'elenco è quello. */
const lettura = jest.fn<Esito | undefined, []>();
const conta = jest.fn<Esito, [Valori]>();
let righe: Valori[] = [];
let emailAlGiorno = 0;

/** Come il database: la stessa richiesta risponde l'avviso già salvato. */
function salvaDavvero(v: Valori): Esito {
  if (v.avviso === null) {
    const prima = righe.find((r) => r.richiesta === v.richiesta);
    if (prima) return { data: prima, error: null };
    const nuova = riga({
      ...v,
      id: `n${righe.length}`,
      barbiere_id: v.barbiere,
      barbiere: null,
      invia_il: v.invia_il ?? '2026-12-26T10:05:00+00:00',
      versione: 'v1',
    });
    righe = [...righe, nuova];
    return { data: nuova, error: null };
  }
  const prima = righe.find((r) => r.id === v.avviso);
  if (!prima) return rifiuto('non_trovato');
  if (prima.stato !== 'programmato') return rifiuto('avviso_partito');
  if (prima.versione !== v.versione) return rifiuto('contenuto_cambiato');
  const dopo = { ...prima, ...v, barbiere: prima.barbiere, versione: `${String(prima.versione)}+` };
  righe = righe.map((r) => (r === prima ? dopo : r));
  return { data: dopo, error: null };
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-26T10:00:00Z') });
  jest.clearAllMocks();
  mockAttivi.si = true;
  mockVista.si = true;
  azzeraStatoRete();
  righe = [riga()];
  emailAlGiorno = 0;
  lettura.mockReset();
  salva.mockReset().mockImplementation(salvaDavvero);
  annulla.mockReset().mockImplementation((v) => {
    const prima = righe.find((r) => r.id === v.avviso);
    if (!prima) return rifiuto('non_trovato');
    if (prima.stato === 'inviato') return rifiuto('avviso_concluso');
    if (prima.versione !== v.versione) return rifiuto('contenuto_cambiato');
    const dopo = { ...prima, stato: 'annullato', concluso_il: '2026-12-26T10:00:00Z' };
    righe = righe.map((r) => (r === prima ? dopo : r));
    return { data: dopo, error: null };
  });
  conta.mockReset().mockReturnValue({
    data: { destinatari: 214, con_notifica: 214, gia_al_limite: 0, senza_consenso: 0 },
    error: null,
  });
  const inCorso = (r: Valori) => r.stato === 'programmato' || r.stato === 'in_invio';
  const finto = clientFinto({
    'rpc:salone_avvisi': () =>
      lettura() ?? {
        data: {
          pronti: [],
          programmati: righe.filter(inCorso),
          conclusi: righe.filter((r) => !inCorso(r)),
          email_al_giorno: emailAlGiorno,
          avvisi_per_cliente: 2,
        },
        error: null,
      },
    'rpc:salva_avviso': (r: Richiesta) => salva(r.valori as Valori),
    'rpc:annulla_avviso': (r: Richiesta) => annulla(r.valori as Valori),
    'rpc:anteprima_avviso': (r: Richiesta) => conta(r.valori as Valori),
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
});
afterEach(() => jest.useRealTimers());

async function apri(schermata: ReactNode) {
  const client = creaClientDati();
  await render(<QueryClientProvider client={client}>{schermata}</QueryClientProvider>);
  return client;
}
const premi = (id: string) => fireEvent.press(screen.getByTestId(id));
const passa = (ms: number) => act(async () => jest.advanceTimersByTimeAsync(ms));
async function scrivi(
  titolo = 'Due posti liberi',
  testo = 'Oggi pomeriggio si è liberato un posto.',
) {
  await fireEvent.changeText(await screen.findByTestId('campo-titolo'), titolo);
  await fireEvent.changeText(screen.getByTestId('campo-testo'), testo);
}

describe('un avviso nuovo', () => {
  it('finché la spedizione non è pronta non si programma e non si invia', async () => {
    mockAttivi.si = false;
    await apri(<SchermataAvvisoScritto id={null} />);
    await scrivi();
    await premi('salva-avviso');
    expect(screen.getByText('Si potrà inviare con il prossimo aggiornamento.')).toBeTruthy();
    await premi('quando-subito');
    await premi('salva-avviso');
    expect(screen.getByTestId('conferma-invia')).toBeDisabled();
    await premi('conferma-invia');
    await passa(0);
    expect(salva).not.toHaveBeenCalled();
  });

  it('si programma per domani alle 10 e torna all’elenco', async () => {
    await apri(<SchermataAvvisoScritto id={null} />);
    await scrivi();
    await premi('salva-avviso');
    await passa(0);
    expect(salva).toHaveBeenCalledWith(
      expect.objectContaining({
        avviso: null,
        a_chi: 'tutti',
        invia_il: '2026-12-27T09:00:00.000Z',
      }),
    );
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('"Adesso" chiede conferma con il numero; il doppio tocco ne manda uno', async () => {
    await apri(<SchermataAvvisoScritto id={null} />);
    await scrivi();
    await premi('quando-subito');
    await passa(400);
    await premi('salva-avviso');
    expect(salva).not.toHaveBeenCalled();
    expect(screen.getByText('Lo mando a 214 clienti?')).toBeTruthy();
    expect(
      within(screen.getByTestId('pannello-invia')).getByText(/^Parte all’11:05\./),
    ).toBeTruthy();
    const conferma = screen.getByTestId('conferma-invia');
    await act(async () => {
      void fireEvent.press(conferma);
      void fireEvent.press(conferma);
    });
    await passa(0);
    expect(salva).toHaveBeenCalledTimes(1);
    expect(salva.mock.calls[0]?.[0].invia_il).toBeNull();
  });

  it('nessun destinatario: lo dice prima e nella conferma', async () => {
    conta.mockReturnValue({ data: { destinatari: 0, gia_al_limite: 40 }, error: null });
    await apri(<SchermataAvvisoScritto id={null} />);
    await scrivi();
    await premi('quando-subito');
    await passa(400);
    expect(screen.getByTestId('conto-destinatari')).toHaveTextContent(
      /non lo riceve nessuno.*40 hanno già avuto 2 avvisi/,
    );
    await premi('salva-avviso');
    expect(screen.getByText('Lo mando lo stesso?')).toBeTruthy();
  });

  it('risposta persa: i campi si fermano e si ripete la stessa richiesta, senza doppioni', async () => {
    // Arriva al database ma nessuna risposta torna, nemmeno ai tentativi automatici.
    salva.mockImplementation((v) => {
      salvaDavvero(v);
      return caduta();
    });
    await apri(<SchermataAvvisoScritto id={null} />);
    await scrivi();
    await premi('salva-avviso');
    await passa(60_000);
    expect(screen.getByText(/Non sappiamo se è arrivato/)).toBeTruthy();
    expect(screen.getByTestId('campo-titolo')).toBeDisabled();
    salva.mockImplementation(salvaDavvero);
    await premi('salva-avviso');
    await passa(0);
    expect(new Set(salva.mock.calls.map(([v]) => v.richiesta)).size).toBe(1);
    expect(righe).toHaveLength(2);
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('dopo il dubbio, un rifiuto riapre i campi', async () => {
    salva.mockImplementation(caduta);
    await apri(<SchermataAvvisoScritto id={null} />);
    await scrivi();
    await premi('salva-avviso');
    await passa(60_000);
    salva.mockReturnValue(rifiuto('troppi_avvisi'));
    await premi('salva-avviso');
    await passa(0);
    expect(screen.getByText(/Ci sono già 20 avvisi/)).toBeTruthy();
    expect(screen.getByTestId('campo-titolo')).not.toBeDisabled();
  });

  it('risposta persa e poi un errore tecnico: resta il dubbio, i campi non si riaprono', async () => {
    let volta = 0;
    salva.mockImplementation((v) => {
      if (volta++ === 0) salvaDavvero(v);
      return { data: null, error: { code: '57014', message: 'tempo scaduto' } };
    });
    await apri(<SchermataAvvisoScritto id={null} />);
    await scrivi();
    await premi('salva-avviso');
    await passa(60_000);
    expect(screen.getByText(/Non sappiamo se è arrivato/)).toBeTruthy();
    expect(screen.getByTestId('campo-titolo')).toBeDisabled();
  });

  it('se torna l’avviso di un tentativo di prima, non finge di aver salvato il testo nuovo', async () => {
    await apri(<SchermataAvvisoScritto id={null} />);
    await scrivi();
    salva.mockImplementationOnce((v) => {
      const { data } = salvaDavvero({ ...v, titolo: 'Titolo di prima' });
      return { data, error: null };
    });
    await premi('salva-avviso');
    await passa(0);
    expect(router.back).not.toHaveBeenCalled();
    expect(screen.getByText(/Il primo invio era arrivato/)).toBeTruthy();
    expect(screen.getByTestId('campo-titolo').props.value).toBe('Due posti liberi');
    await premi('salva-avviso');
    await passa(0);
    expect(righe.at(-1)).toMatchObject({ titolo: 'Due posti liberi' });
    expect(righe).toHaveLength(2);
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('salvato: torna subito, anche se l’elenco non si rilegge', async () => {
    await apri(<SchermataAvvisoScritto id={null} />);
    await scrivi();
    lettura.mockReturnValue(new Promise(() => {}) as never);
    await premi('salva-avviso');
    await passa(0);
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('cambiando gruppo la frase di prima resta intera finché arriva il conto nuovo', async () => {
    await apri(<SchermataAvvisoScritto id={null} />);
    await scrivi();
    await passa(400);
    conta.mockReturnValue({
      data: { destinatari: 9, con_notifica: 9, senza_consenso: 3 },
      error: null,
    });
    await premi('gruppo-barbiere');
    await premi('barbiere-b1');
    expect(screen.queryByText(/questi avvisi/)).toBeNull();
    await passa(400);
    await passa(0);
    expect(screen.getByTestId('conto-destinatari')).toHaveTextContent(
      'Adesso lo ricevono 9 clienti. 3 non hanno acceso questi avvisi.',
    );
  });

  it('"Adesso" di sera propone le 9 di domani', async () => {
    jest.setSystemTime(new Date('2026-12-26T20:00:00Z'));
    await apri(<SchermataAvvisoScritto id={null} />);
    await scrivi();
    await premi('quando-subito');
    await premi('prima-mattina');
    await premi('salva-avviso');
    await passa(0);
    expect(salva.mock.calls[0]?.[0].invia_il).toBe('2026-12-27T08:00:00.000Z');
  });

  it('riprende il testo di uno annullato, da programmare per domani', async () => {
    righe = [riga({ stato: 'annullato', concluso_il: '2026-12-20T09:00:00Z' })];
    await apri(<SchermataAvvisoScritto id={null} da="a1" />);
    await screen.findByTestId('campo-titolo');
    await premi('salva-avviso');
    await passa(0);
    expect(salva).toHaveBeenCalledWith(
      expect.objectContaining({
        avviso: null,
        titolo: 'Novità in vetrina',
        invia_il: '2026-12-27T09:00:00.000Z',
      }),
    );
  });

  it('senza barbiere scelto non parte e non conta', async () => {
    await apri(<SchermataAvvisoScritto id={null} />);
    await scrivi();
    await premi('gruppo-barbiere');
    await premi('salva-avviso');
    expect(screen.getAllByText('Scegli di quale barbiere.').length).toBeGreaterThan(0);
    expect(salva).not.toHaveBeenCalled();
    await premi('barbiere-b1');
    await passa(400);
    expect(conta).toHaveBeenLastCalledWith(
      expect.objectContaining({ a_chi: 'barbiere', barbiere: 'b1' }),
    );
    expect(screen.queryByText('Scegli di quale barbiere.', { exact: true })).toBeNull();
  });

  it('scrivendo le settimane si conta una volta sola, alla fine', async () => {
    await apri(<SchermataAvvisoScritto id={null} />);
    await scrivi();
    await passa(400);
    conta.mockClear();
    await premi('gruppo-assenti');
    for (const s of ['1', '12', '1', '15']) {
      await fireEvent.changeText(screen.getByTestId('campo-settimane'), s);
      await passa(100);
    }
    await passa(400);
    expect(conta).toHaveBeenCalledTimes(1);
    expect(conta).toHaveBeenCalledWith(expect.objectContaining({ settimane: 15 }));
  });

  it('le email spente si spiegano, accese si scelgono', async () => {
    const { unmount } = await render(
      <QueryClientProvider client={creaClientDati()}>
        <SchermataAvvisoScritto id={null} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/Le email degli avvisi per ora sono\s+spente/)).toBeTruthy();
    expect(screen.queryByTestId('interruttore-email')).toBeNull();
    await unmount();
    emailAlGiorno = 50;
    await apri(<SchermataAvvisoScritto id={null} />);
    expect(await screen.findByTestId('interruttore-email')).toBeTruthy();
  });

  it('uscire con qualcosa di scritto chiede prima', async () => {
    await apri(<SchermataAvvisoScritto id={null} />);
    await screen.findByTestId('campo-titolo');
    expect(mockUscita.ferma).toBe(false);
    await scrivi();
    expect(mockUscita.ferma).toBe(true);
    const repeat = jest.fn();
    await act(async () => mockUscita.prova({ repeat }));
    await premi('esci-senza-salvare');
    expect(repeat).toHaveBeenCalledTimes(1);
  });
});

describe('uno programmato', () => {
  it('cambiato da un altro proprietario: tiene ciò che si scrive e salva con la versione nuova', async () => {
    await apri(<SchermataAvvisoScritto id="a1" />);
    await fireEvent.changeText(await screen.findByTestId('campo-titolo'), 'Titolo mio');
    righe = [riga({ testo: 'Testo scritto dall’altro.', versione: 'v2' })];
    await premi('salva-avviso');
    await passa(0);
    expect(screen.getByText(/Qualcuno l’ha cambiato intanto/)).toBeTruthy();
    expect(screen.getByTestId('campo-titolo').props.value).toBe('Titolo mio');
    expect(screen.getByTestId('campo-testo').props.value).toBe('Testo scritto dall’altro.');
    await premi('salva-avviso');
    await passa(0);
    expect(righe[0]).toMatchObject({ titolo: 'Titolo mio', testo: 'Testo scritto dall’altro.' });
  });

  it('finché la spedizione non è pronta non si salva nemmeno una modifica', async () => {
    mockAttivi.si = false;
    await apri(<SchermataAvvisoScritto id="a1" />);
    await fireEvent.changeText(await screen.findByTestId('campo-titolo'), 'Titolo mio');
    await premi('salva-avviso');
    await passa(0);
    expect(salva).not.toHaveBeenCalled();
  });

  it('partito mentre lo si cambiava: lo dice e mostra il riepilogo', async () => {
    await apri(<SchermataAvvisoScritto id="a1" />);
    await fireEvent.changeText(await screen.findByTestId('campo-titolo'), 'Titolo mio');
    righe = [riga({ stato: 'in_invio', inviati: 80, saltati: 3 })];
    await premi('salva-avviso');
    await passa(0);
    expect(screen.getByText('In invio.')).toBeTruthy();
    expect(screen.getByText(/È partito prima delle tue modifiche/)).toBeTruthy();
    expect(screen.getByText('80 clienti finora')).toBeTruthy();
    expect(screen.queryByTestId('salva-avviso')).toBeNull();
  });

  it('si annulla solo dopo la conferma, anche con modifiche a metà e cambiato da un altro', async () => {
    const client = await apri(<SchermataAvvisoScritto id="a1" />);
    await fireEvent.changeText(await screen.findByTestId('campo-titolo'), 'Titolo mio');
    righe = [riga({ versione: 'v2' })];
    await act(async () => client.invalidateQueries({ queryKey: chiaviGestionale.avvisi('u1') }));
    await passa(0);
    await premi('apri-annulla');
    expect(annulla).not.toHaveBeenCalled();
    await premi('conferma-annulla');
    await passa(0);
    expect(annulla).toHaveBeenCalledWith({ avviso: 'a1', versione: 'v2' });
    expect(righe[0]?.stato).toBe('annullato');
  });

  it('uno che non c’è più lo dice', async () => {
    await apri(<SchermataAvvisoScritto id="x" />);
    expect(await screen.findByText('Avviso non trovato.')).toBeTruthy();
  });
});

describe('elenco', () => {
  it('in cima quello che parte tra poco, da annullare con un tocco', async () => {
    righe = [riga({ invia_il: '2026-12-26T10:04:00Z' })];
    await apri(<ElencoAvvisi />);
    expect(await screen.findByText('Parte all’11:04')).toBeTruthy();
    const pulsante = screen.getByTestId('annulla-a1');
    await act(async () => {
      void fireEvent.press(pulsante);
      void fireEvent.press(pulsante);
    });
    await passa(0);
    expect(annulla).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Annullato: non parte.')).toBeTruthy();
    expect(screen.getByText('Annullato · Sab 26 dicembre')).toBeTruthy();
  });

  it('annullato quando era già partito per alcuni: dice quanti', async () => {
    righe = [riga({ invia_il: '2026-12-26T10:01:00Z' })];
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('annulla-a1');
    righe = [riga({ stato: 'in_invio', inviati: 80 })];
    await premi('annulla-a1');
    await passa(0);
    expect(screen.getByText('Fermato: 80 clienti l’avevano già ricevuto.')).toBeTruthy();
  });

  it('non rilegge di continuo quando non è in vista', async () => {
    righe = [riga({ stato: 'in_invio' })];
    mockVista.si = false;
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('scritto-a1');
    lettura.mockClear();
    await passa(120_000);
    expect(lettura).not.toHaveBeenCalled();
  });

  it('annullato nell’istante in cui è partito per tutti: lo dice', async () => {
    righe = [riga({ invia_il: '2026-12-26T10:01:00Z' })];
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('annulla-a1');
    righe = [riga({ stato: 'inviato', inviati: 214, concluso_il: '2026-12-26T10:01:30Z' })];
    await premi('annulla-a1');
    await passa(0);
    expect(screen.getByText(/È già partito per tutti/)).toBeTruthy();
  });

  it('dei conclusi se ne vedono cinque, poi tutti', async () => {
    righe = Array.from({ length: 7 }, (_, i) =>
      riga({ id: `c${i}`, stato: 'inviato', inviati: i, concluso_il: '2026-12-20T09:00:00Z' }),
    );
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('scritto-c0');
    expect(screen.queryByTestId('scritto-c5')).toBeNull();
    await premi('tutti-i-conclusi');
    expect(screen.getByTestId('scritto-c6')).toBeTruthy();
  });

  it('il "+" apre il modulo; senza rete è spento', async () => {
    await apri(<ElencoAvvisi />);
    await screen.findByTestId('avvisi-programmati');
    await premi('nuovo-avviso');
    expect(router.push).toHaveBeenCalledWith('/avvisi/nuovo');
    await act(async () => segnaEsitoLettura(new TypeError('Network request failed')));
    expect(screen.getByTestId('nuovo-avviso')).toBeDisabled();
  });
});
