// Orari del gestionale (schermata 38) e modifica della settimana: proprietario e barbiere, pannello
// del giorno, fasce accavallate (dal modulo e dal server, sul giorno giusto), 24:00, riposo, copia,
// conferma degli appuntamenti lasciati fuori (anche annullata), senza rete, doppi tocchi.
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { clientFinto, type Esito } from '@/aiuti-test/client-supabase-finto';
import Orari from '@/app/(gestionale)/salone/orari';
import PeriodoOrario from '@/app/(gestionale)/salone/orari/periodo';
import OrarioSettimana from '@/app/(gestionale)/salone/orari/settimana';
import { creaClientDati } from '@/lib/dati/client';
import { azzeraStatoRete, segnaEsitoLettura } from '@/lib/gestionale';
import { vociSalone } from '@/lib/navigazione/voci-salone';
import { useRuolo, type StatoRuolo } from '@/lib/ruolo';
import { supabase } from '@/lib/supabase';

const mockNavigazione = { isFocused: jest.fn(() => true) };
const mockParametri: { chi?: string; id?: string } = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  Redirect: ({ href }: { href: string }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text>{`deviato a ${href}`}</Text>;
  },
  useNavigation: () => mockNavigazione,
  useLocalSearchParams: () => mockParametri,
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({
    sessione: { user: { id: 'u1', email: 'luigi@example.com' } },
    caricamento: false,
    configurato: true,
  }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/ruolo', () => ({ ...jest.requireActual('@/lib/ruolo'), useRuolo: jest.fn() }));

const fascia = (barbiere: string | null, giorno: number, inizio: string, fine: string) => ({
  barbiere_id: barbiere,
  periodo_id: null,
  giorno_settimana: giorno,
  inizio: `${inizio}:00`,
  fine: `${fine}:00`,
});

const righe = [
  ...[2, 3, 4, 5, 6].map((g) => fascia(null, g, '08:30', '20:30')),
  ...[2, 3, 4, 5, 6].flatMap((g) => [
    fascia('b-luigi', g, '09:00', '13:00'),
    fascia('b-luigi', g, '14:00', '19:30'),
  ]),
  fascia('b-dario', 2, '10:00', '18:00'),
  { ...fascia(null, 1, '08:30', '20:30'), periodo_id: 'natale' },
];

type Ruolo = { proprietario: boolean; barbiereId: string | null };

function ruolo(r: Ruolo) {
  jest.mocked(useRuolo).mockReturnValue({ stato: 'staff', ruolo: r } as StatoRuolo);
}

type Rpc = (argomenti: Record<string, unknown>, nome: string) => Esito;

/** Gli appuntamenti fuori orario che legge la schermata 38 (di partenza nessuno). */
let fuoriOrario: Esito = { data: [], error: null };

function backend(salva: Rpc = () => ({ data: 0, error: null })) {
  const finto = clientFinto({
    barbieri: {
      data: [
        { id: 'b-luigi', nome: 'Luigi G.', attivo: true },
        { id: 'b-dario', nome: 'Dario', attivo: true },
      ],
      error: null,
    },
    orari_settimanali: { data: righe, error: null },
    periodi_orario: {
      data: [
        { id: 'natale', barbiere_id: null, nome: 'Natale', validita: '[2026-12-21,2027-01-01)' },
      ],
      error: null,
    },
    impostazioni_salone: { data: { fuso_orario: 'Europe/Rome' }, error: null },
  });
  const rpc = jest.fn((nome: string, argomenti?: Record<string, unknown>) =>
    Promise.resolve(
      nome === 'appuntamenti_fuori_orario' ? fuoriOrario : salva(argomenti ?? {}, nome),
    ),
  );
  jest.mocked(supabase).mockReturnValue({ ...finto.client, rpc } as never);
  return rpc;
}

async function apri(schermata: ReactNode) {
  const client = creaClientDati();
  const predefinite = client.getDefaultOptions();
  client.setDefaultOptions({ ...predefinite, queries: { ...predefinite.queries, retry: false } });
  await render(<QueryClientProvider client={client}>{schermata}</QueryClientProvider>);
  return client;
}

const lasciaFuori = (quanti: number): Esito => ({
  data: null,
  error: { code: 'P0001', hint: 'lascia_fuori', details: String(quanti), message: 'fuori' },
});

beforeEach(() => {
  jest.clearAllMocks();
  azzeraStatoRete();
  ruolo({ proprietario: true, barbiereId: null });
  mockParametri.chi = 'b-luigi';
  delete mockParametri.id;
  fuoriOrario = { data: [], error: null };
  jest.useFakeTimers({ now: new Date('2026-12-14T10:00:00Z'), advanceTimers: true });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('schermata degli orari', () => {
  it('la riga di Salone si accende per proprietario e barbiere', () => {
    for (const r of [
      { proprietario: true, barbiereId: null },
      { proprietario: false, barbiereId: 'b-dario' },
    ]) {
      const voce = vociSalone(r)
        .flat()
        .find((v) => v.chiave === 'orari');
      expect(voce?.rotta).toBe('/salone/orari');
    }
  });

  it('proprietario: pillole di tutti, orario del salone, periodi e "Cambia"', async () => {
    backend();
    await apri(<Orari />);
    await screen.findByText('Martedì – sabato');
    for (const nome of ['Salone', 'Luigi G.', 'Dario']) {
      expect(screen.getByRole('radio', { name: nome })).toBeOnTheScreen();
    }
    expect(screen.getByRole('radio', { name: 'Salone' })).toBeChecked();
    expect(screen.getByText('8:30 – 20:30')).toBeOnTheScreen();
    expect(screen.getAllByText('Chiuso')).toHaveLength(2);
    expect(screen.getByText('Natale')).toBeOnTheScreen();
    expect(screen.getByText('21 – 31 dicembre')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('radio', { name: 'Luigi G.' }));
    expect(screen.getByText('9:00 – 13:00 · 14:00 – 19:30')).toBeOnTheScreen();
    expect(screen.getAllByText('Riposo')).toHaveLength(2);
    expect(screen.getByText('Nessun periodo per Luigi G..')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Cambia l’orario di Luigi G.'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/salone/orari/settimana',
      params: { chi: 'b-luigi' },
    });
  });

  it('chiusure e assenze: la prossima di chi è scelto, l’elenco e "Aggiungi" già compilato', async () => {
    backend((_a, nome) =>
      nome === 'chiusure_salone'
        ? {
            data: [
              // Dario giovedì 17; il salone a Natale; una di Luigi già finita.
              {
                id: 'c1',
                barbiere_id: 'b-dario',
                inizio: '2026-12-16T23:00:00Z',
                fine: '2026-12-17T23:00:00Z',
              },
              {
                id: 'c2',
                barbiere_id: null,
                inizio: '2026-12-24T23:00:00Z',
                fine: '2026-12-25T23:00:00Z',
              },
              {
                id: 'c3',
                barbiere_id: 'b-luigi',
                inizio: '2026-12-09T23:00:00Z',
                fine: '2026-12-10T23:00:00Z',
              },
            ],
            error: null,
          }
        : { data: 0, error: null },
    );
    await apri(<Orari />);
    expect(await screen.findByText('Una in programma: Venerdì 25 dicembre')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Dario' }));
    expect(screen.getByText('2 in programma: Giovedì 17 dicembre')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Aggiungi un’assenza di Dario'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/salone/chiusure/nuova',
      params: { barbiere: 'b-dario' },
    });
    await fireEvent.press(screen.getByTestId('apri-chiusure'));
    expect(router.push).toHaveBeenLastCalledWith('/salone/chiusure');
  });

  it('barbiere: solo il salone e il suo orario, parte dal suo, niente "Cambia"', async () => {
    ruolo({ proprietario: false, barbiereId: 'b-dario' });
    backend();
    await apri(<Orari />);
    await screen.findByText('Le prenotazioni con Dario seguono questo orario.');
    expect(screen.getByRole('radio', { name: 'Salone' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Dario' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: 'Luigi G.' })).toBeNull();
    expect(screen.queryByTestId('cambia-orario')).toBeNull();
    expect(screen.getByText('10:00 – 18:00')).toBeOnTheScreen();
  });

  it('skeleton mentre legge, "Riprova" se non legge', async () => {
    const finto = clientFinto({
      barbieri: { data: null, error: { message: 'non disponibile' } },
      orari_settimanali: { data: [], error: null },
      periodi_orario: { data: [], error: null },
      impostazioni_salone: { data: null, error: null },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    await apri(<Orari />);
    expect(screen.getByTestId('attesa-orari')).toBeOnTheScreen();
    const riprova = await screen.findByRole('button', { name: 'Riprova' }, { timeout: 8000 });
    backend();
    await fireEvent.press(riprova);
    await screen.findByText('Martedì – sabato');
  }, 15000);
});

/** Apre il pannello di un giorno nel modulo. */
async function apriGiorno(giorno: number) {
  await fireEvent.press(await screen.findByTestId(`orario-giorno-${giorno}`));
  return screen.findByTestId('pannello-giorno');
}

async function scriviOra(testID: string, valore: string) {
  const campo = screen.getByTestId(`${testID}-valore`);
  await fireEvent.changeText(campo, valore);
  await fireEvent(campo, 'blur');
}

const fasceInviate = (rpc: jest.Mock, i = 0) =>
  (rpc.mock.calls[i]?.[1] as { fasce: { giorno: number; inizio: string; fine: string }[] }).fasce;

describe('modifica della settimana', () => {
  it('niente di cambiato: si torna indietro senza scrivere', async () => {
    const rpc = backend();
    await apri(<OrarioSettimana />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Salva' }));
    expect(rpc).not.toHaveBeenCalled();
    expect(router.back).toHaveBeenCalled();
  });

  it('fasce accavallate: errore nel pannello e sul giorno, niente parte', async () => {
    const rpc = backend();
    await apri(<OrarioSettimana />);
    await apriGiorno(2);
    await scriviOra('fascia-1-inizio', '12:00');
    expect(
      within(screen.getByTestId('pannello-giorno')).getByText(/Due fasce si accavallano/),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('fatto'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(rpc).not.toHaveBeenCalled();
    expect(screen.getByText('Controlla i giorni segnati in rosso.')).toBeOnTheScreen();
    expect(screen.getByTestId('orario-giorno-2')).toHaveAccessibleName(
      /Martedì, 9:00 – 13:00 · 12:00 – 19:30, Due fasce si accavallano/,
    );
  });

  it('l’errore sparisce appena le fasce tornano a posto', async () => {
    backend();
    await apri(<OrarioSettimana />);
    await apriGiorno(2);
    await scriviOra('fascia-1-inizio', '12:00');
    // Nel pannello e, sotto, sulla riga del giorno.
    expect(screen.getAllByText(/Due fasce si accavallano/)).toHaveLength(2);
    await scriviOra('fascia-1-inizio', '13:00');
    expect(screen.queryByText(/Due fasce si accavallano/)).toBeNull();
  });

  it('errore del server sulle fasce: va sul giorno che dice il server', async () => {
    const rpc = backend(() => ({
      data: null,
      error: { code: 'P0001', hint: 'fasce_sovrapposte', details: '3', message: 'no' },
    }));
    await apri(<OrarioSettimana />);
    await apriGiorno(1);
    await fireEvent.press(screen.getByTestId('aggiungi-fascia'));
    await fireEvent.press(screen.getByTestId('fatto'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await screen.findByText('Controlla i giorni segnati in rosso.');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('orario-giorno-3')).toHaveAccessibleName(/Due fasce si accavallano/);
    expect(router.back).not.toHaveBeenCalled();
  });

  it('fino a mezzanotte: 24:00 arriva al server come 24:00', async () => {
    const rpc = backend();
    await apri(<OrarioSettimana />);
    await apriGiorno(6);
    await scriviOra('fascia-1-fine', '24');
    await fireEvent.press(screen.getByTestId('fatto'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await act(async () => undefined);
    expect(fasceInviate(rpc)).toContainEqual({ giorno: 6, inizio: '14:00', fine: '24:00' });
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ barbiere: 'b-luigi', periodo: null });
  });

  it('riposo tutto il giorno: il giorno non ha più fasce; riaggiungendo tornano quelle di prima', async () => {
    const rpc = backend();
    await apri(<OrarioSettimana />);
    await apriGiorno(4);
    await fireEvent.press(screen.getByTestId('riposo'));
    expect(screen.getByText('Di giovedì è a riposo.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('fatto'));
    expect(screen.getByTestId('orario-giorno-4')).toHaveAccessibleName('Giovedì, Riposo');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await act(async () => undefined);
    expect(fasceInviate(rpc).some((f) => f.giorno === 4)).toBe(false);
    expect(fasceInviate(rpc)).toHaveLength(8);

    await apriGiorno(4);
    await fireEvent.press(screen.getByTestId('aggiungi-fascia'));
    expect(screen.getByTestId('orario-giorno-4')).toHaveAccessibleName(
      'Giovedì, 9:00 – 13:00 · 14:00 – 19:30',
    );
  });

  it('giorno di riposo acceso: prende le fasce del giorno acceso prima', async () => {
    const rpc = backend();
    await apri(<OrarioSettimana />);
    await apriGiorno(1);
    await fireEvent.press(screen.getByTestId('aggiungi-fascia'));
    // Il giorno acceso più vicino prima del lunedì è il sabato.
    expect(screen.getByTestId('orario-giorno-1')).toHaveAccessibleName(
      'Lunedì, 9:00 – 13:00 · 14:00 – 19:30',
    );
    await fireEvent.press(screen.getByTestId('fatto'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await act(async () => undefined);
    expect(fasceInviate(rpc)).toHaveLength(12);
  });

  it('copia su altri giorni: le fasce del martedì vanno su lunedì e domenica', async () => {
    const rpc = backend();
    await apri(<OrarioSettimana />);
    await apriGiorno(2);
    await fireEvent.press(screen.getByTestId('copia-su'));
    expect(screen.getByTestId('conferma-copia')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('copia-su-1'));
    await fireEvent.press(screen.getByTestId('copia-su-7'));
    await fireEvent.press(screen.getByRole('button', { name: 'Copia su 2 giorni' }));
    expect(screen.getByTestId('orario-giorno-7')).toHaveAccessibleName(
      'Domenica, 9:00 – 13:00 · 14:00 – 19:30',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await act(async () => undefined);
    expect(fasceInviate(rpc)).toHaveLength(14);
  });

  it('appuntamenti lasciati fuori: si chiede, "Salva lo stesso" manda la conferma', async () => {
    const rpc = backend((a) => (a.conferma ? { data: 3, error: null } : lasciaFuori(3)));
    await apri(<OrarioSettimana />);
    await apriGiorno(6);
    await fireEvent.press(screen.getByTestId('riposo'));
    await fireEvent.press(screen.getByTestId('fatto'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await screen.findByText('3 appuntamenti restano fuori dal nuovo orario');
    expect(router.back).not.toHaveBeenCalled();
    // Doppio tocco: una sola richiesta con la conferma.
    const conferma = screen.getByTestId('conferma-orario');
    await fireEvent.press(conferma);
    await fireEvent.press(conferma);
    await act(async () => undefined);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[1]?.[1]).toMatchObject({ conferma: true });
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('conferma annullata: niente seconda richiesta, il modulo resta com’era', async () => {
    const rpc = backend(() => lasciaFuori(1));
    await apri(<OrarioSettimana />);
    await apriGiorno(6);
    await fireEvent.press(screen.getByTestId('riposo'));
    await fireEvent.press(screen.getByTestId('fatto'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await screen.findByText('1 appuntamento resta fuori dal nuovo orario');
    await fireEvent.press(screen.getByTestId('annulla-conferma'));
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(router.back).not.toHaveBeenCalled();
    expect(screen.getByTestId('orario-giorno-6')).toHaveAccessibleName('Sabato, Riposo');
  });

  it('senza rete: si guarda, Salva è spento', async () => {
    const rpc = backend();
    await apri(<OrarioSettimana />);
    await screen.findByTestId('orario-giorno-1');
    await act(async () => segnaEsitoLettura({ message: 'TypeError: Network request failed' }));
    expect(screen.getByText(/Senza rete gli orari si possono solo guardare/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Salva' })).toBeDisabled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('il salone: titolo e testi del salone, "Chiuso" al posto di "Riposo"', async () => {
    mockParametri.chi = 'salone';
    const rpc = backend();
    await apri(<OrarioSettimana />);
    expect(await screen.findByTestId('orario-giorno-1')).toHaveAccessibleName('Lunedì, Chiuso');
    await apriGiorno(2);
    await fireEvent.press(screen.getByTestId('riposo'));
    expect(screen.getByText('Il salone è chiuso di martedì.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('fatto'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await act(async () => undefined);
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ barbiere: null, periodo: null });
  });

  it('barbiere che non c’è (o non è più attivo): lo dice, niente modulo', async () => {
    mockParametri.chi = 'b-sconosciuto';
    backend();
    await apri(<OrarioSettimana />);
    expect(await screen.findByText('Barbiere non trovato.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Salva' })).toBeNull();
  });

  it('il barbiere non entra nella modifica', async () => {
    ruolo({ proprietario: false, barbiereId: 'b-dario' });
    const rpc = backend();
    await apri(<OrarioSettimana />);
    expect(screen.queryByRole('button', { name: 'Salva' })).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('periodi', () => {
  const ok: Rpc = (_a, nome) =>
    nome === 'elimina_periodo'
      ? { data: 0, error: null }
      : { data: { id: 'nuovo', lasciati_fuori: 0 }, error: null };

  it('dalla schermata: "Aggiungi" apre un periodo nuovo, un tocco apre quello che c’è', async () => {
    backend();
    await apri(<Orari />);
    await fireEvent.press(await screen.findByLabelText('Aggiungi un periodo del salone'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/salone/orari/periodo',
      params: { chi: 'salone' },
    });
    await fireEvent.press(screen.getByTestId('periodo-natale'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/salone/orari/periodo',
      params: { id: 'natale' },
    });
  });

  it('il barbiere non apre i periodi e non li aggiunge', async () => {
    ruolo({ proprietario: false, barbiereId: 'b-dario' });
    backend();
    await apri(<Orari />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Salone' }));
    expect(screen.getByTestId('periodo-natale')).not.toHaveProp('accessibilityRole', 'button');
    expect(screen.queryByTestId('aggiungi-periodo')).toBeNull();
  });

  it('nuovo: senza nome non parte; con il nome manda date, settimana di base e salone', async () => {
    mockParametri.chi = 'salone';
    const rpc = backend(ok);
    await apri(<PeriodoOrario />);
    expect(await screen.findByText(/Non scrivere il motivo di un’assenza/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(screen.getByText('Dai un nome al periodo, per esempio Natale.')).toBeOnTheScreen();
    expect(rpc).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('Nome'), '  Estate   lunga ');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await act(async () => undefined);
    expect(rpc).toHaveBeenCalledWith('salva_periodo', {
      periodo: null,
      barbiere: null,
      nome: 'Estate lunga',
      dal: '2026-12-14',
      al: '2026-12-20',
      fasce: [2, 3, 4, 5, 6].map((giorno) => ({ giorno, inizio: '08:30', fine: '20:30' })),
      conferma: false,
    });
    expect(router.back).toHaveBeenCalled();
  });

  it('date rifiutate dal server: l’errore va sotto le date', async () => {
    mockParametri.chi = 'b-luigi';
    backend(() => ({
      data: null,
      error: { code: 'P0001', hint: 'periodo_non_valido', message: 'no' },
    }));
    await apri(<PeriodoOrario />);
    await fireEvent.changeText(await screen.findByLabelText('Nome'), 'Natale');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(
      await screen.findByText('Un periodo dura al massimo un anno e finisce dopo che comincia.'),
    ).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('cambiare: manda l’id, il nome nuovo e le sue fasce; lascia fuori: si conferma', async () => {
    mockParametri.id = 'natale';
    const rpc = backend((a) =>
      a.conferma ? { data: { id: 'natale', lasciati_fuori: 2 }, error: null } : lasciaFuori(2),
    );
    await apri(<PeriodoOrario />);
    const nome = await screen.findByLabelText('Nome');
    expect(nome.props.value).toBe('Natale');
    await fireEvent.changeText(nome, 'Natale 2026');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await screen.findByText('2 appuntamenti restano fuori dal nuovo orario');
    await fireEvent.press(screen.getByTestId('conferma-orario'));
    await act(async () => undefined);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[1]).toEqual([
      'salva_periodo',
      {
        periodo: 'natale',
        barbiere: null,
        nome: 'Natale 2026',
        dal: '2026-12-21',
        al: '2026-12-31',
        fasce: [{ giorno: 1, inizio: '08:30', fine: '20:30' }],
        conferma: true,
      },
    ]);
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('ripeti l’anno prossimo; se c’è già lo dice', async () => {
    mockParametri.id = 'natale';
    const rpc = backend(() => ({
      data: null,
      error: { code: 'P0001', hint: 'periodo_esistente', message: 'c’è già' },
    }));
    await apri(<PeriodoOrario />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Ripeti l’anno prossimo' }));
    expect(await screen.findByText(/C’è già il periodo dell’anno prossimo/)).toBeOnTheScreen();
    expect(rpc).toHaveBeenCalledWith('ripeti_periodo', { periodo: 'natale', conferma: false });
    expect(router.back).not.toHaveBeenCalled();
  });

  it('elimina: chiede prima, poi toglie il periodo e torna agli orari', async () => {
    mockParametri.id = 'natale';
    const rpc = backend(ok);
    await apri(<PeriodoOrario />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Elimina il periodo' }));
    expect(screen.getByText('Eliminare Natale?')).toBeOnTheScreen();
    expect(rpc).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('conferma-elimina-periodo'));
    await act(async () => undefined);
    expect(rpc).toHaveBeenCalledWith('elimina_periodo', { periodo: 'natale', conferma: false });
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('elimina che lascia fuori: lo stesso pannello chiede conferma, poi elimina', async () => {
    mockParametri.id = 'natale';
    const rpc = backend((a, nome) =>
      nome === 'elimina_periodo' && (a as { conferma?: boolean }).conferma === false
        ? lasciaFuori(3)
        : { data: 3, error: null },
    );
    await apri(<PeriodoOrario />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Elimina il periodo' }));
    await fireEvent.press(screen.getByTestId('conferma-elimina-periodo'));
    expect(await screen.findByTestId('pannello-lascia-fuori')).toBeOnTheScreen();
    expect(screen.queryByTestId('pannello-elimina-periodo')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Elimina lo stesso' }));
    await act(async () => undefined);
    expect(rpc).toHaveBeenLastCalledWith('elimina_periodo', { periodo: 'natale', conferma: true });
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('con modifiche non salvate Ripeti ed Elimina sono spenti e lo dice', async () => {
    mockParametri.id = 'natale';
    const rpc = backend(ok);
    await apri(<PeriodoOrario />);
    await fireEvent.changeText(await screen.findByLabelText('Nome'), 'Natale lungo');
    expect(screen.getByRole('button', { name: 'Ripeti l’anno prossimo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Elimina il periodo' })).toBeDisabled();
    expect(screen.getByTestId('salva-prima')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Nome'), 'Natale');
    expect(screen.getByRole('button', { name: 'Ripeti l’anno prossimo' })).toBeEnabled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('periodo che non c’è più (o finito): lo dice, niente modulo', async () => {
    mockParametri.id = 'sparito';
    backend();
    await apri(<PeriodoOrario />);
    expect(await screen.findByText('Periodo non trovato.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Salva' })).toBeNull();
  });

  it('senza rete: Salva, Ripeti ed Elimina spenti', async () => {
    mockParametri.id = 'natale';
    backend();
    await apri(<PeriodoOrario />);
    await screen.findByLabelText('Nome');
    await act(async () => segnaEsitoLettura({ message: 'TypeError: Network request failed' }));
    for (const nome of ['Salva', 'Ripeti l’anno prossimo', 'Elimina il periodo']) {
      expect(screen.getByRole('button', { name: nome })).toBeDisabled();
    }
  });

  it('il barbiere non entra nel modulo del periodo', async () => {
    ruolo({ proprietario: false, barbiereId: 'b-dario' });
    mockParametri.id = 'natale';
    backend();
    await apri(<PeriodoOrario />);
    expect(screen.queryByLabelText('Nome')).toBeNull();
  });
});

describe('fuori orario', () => {
  const righe = [
    {
      appuntamento_id: 'a1',
      barbiere_id: 'b-luigi',
      inizio: '2026-12-19T18:45:00Z',
      fine: '2026-12-19T19:15:00Z',
      dal_salone: false,
    },
    {
      appuntamento_id: 'a2',
      barbiere_id: 'b-dario',
      inizio: '2026-12-22T07:30:00Z',
      fine: '2026-12-22T08:00:00Z',
      dal_salone: true,
    },
  ];

  it('nessuno: la sezione non c’è; la lettura chiede 366 giorni e una riga in più', async () => {
    const rpc = backend();
    await apri(<Orari />);
    await screen.findByText('Martedì – sabato');
    expect(screen.queryByTestId('fuori-orario')).toBeNull();
    expect(rpc).toHaveBeenCalledWith('appuntamenti_fuori_orario', { giorni: 366, quanti: 101 });
  });

  it('in cima, con l’ora del salone, chi e da dove; un tocco apre l’agenda di quel giorno', async () => {
    fuoriOrario = { data: righe, error: null };
    backend();
    await apri(<Orari />);
    expect(await screen.findByText('Fuori orario · 2')).toBeOnTheScreen();
    expect(screen.getByText('Sabato 19 dicembre')).toBeOnTheScreen();
    expect(screen.getByText('19:45 – 20:15 · Luigi G. · Prenotato dall’app')).toBeOnTheScreen();
    expect(screen.getByText('8:30 – 9:00 · Dario · Segnato dal salone')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('fuori-orario-a2'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/agenda',
      params: { giorno: '2026-12-22', barbiere: 'b-dario' },
    });
  });

  it('il barbiere vede solo i suoi', async () => {
    ruolo({ proprietario: false, barbiereId: 'b-dario' });
    fuoriOrario = { data: righe, error: null };
    backend();
    await apri(<Orari />);
    expect(await screen.findByText('Fuori orario · 1')).toBeOnTheScreen();
    expect(screen.queryByTestId('fuori-orario-a1')).toBeNull();
  });

  it('"Tieni": una sola richiesta anche col doppio tocco, poi l’elenco si rilegge', async () => {
    fuoriOrario = { data: righe, error: null };
    const rpc = backend(() => ({ data: null, error: null }));
    await apri(<Orari />);
    const tieni = await screen.findByTestId('tieni-a1');
    fuoriOrario = { data: righe.slice(1), error: null };
    await fireEvent.press(tieni);
    await fireEvent.press(tieni);
    await act(async () => undefined);
    expect(rpc.mock.calls.filter(([nome]) => nome === 'tieni_fuori_orario')).toEqual([
      ['tieni_fuori_orario', { appuntamento_id: 'a1' }],
    ]);
    expect(await screen.findByText('Fuori orario · 1')).toBeOnTheScreen();
  });

  it('"Tieni" rifiutato (già passato o annullato): lo dice', async () => {
    fuoriOrario = { data: righe, error: null };
    backend((_a, nome) =>
      nome === 'tieni_fuori_orario'
        ? { data: null, error: { code: 'P0001', hint: 'non_modificabile', message: 'no' } }
        : { data: 0, error: null },
    );
    await apri(<Orari />);
    await fireEvent.press(await screen.findByTestId('tieni-a1'));
    expect(await screen.findByRole('alert')).toBeOnTheScreen();
  });

  it('senza rete "Tieni" è spento; se la lettura non va, "Riprova"', async () => {
    fuoriOrario = { data: righe, error: null };
    backend();
    await apri(<Orari />);
    await screen.findByTestId('tieni-a1');
    await act(async () => segnaEsitoLettura({ message: 'TypeError: Network request failed' }));
    expect(screen.getByTestId('tieni-a1')).toBeDisabled();
  });

  it('lettura che non va: la sezione lo dice con "Riprova"', async () => {
    fuoriOrario = { data: null, error: { message: 'non disponibile' } };
    backend();
    await apri(<Orari />);
    expect(
      await screen.findByTestId('errore-fuori-orario', {}, { timeout: 8000 }),
    ).toBeOnTheScreen();
  }, 15000);
});
