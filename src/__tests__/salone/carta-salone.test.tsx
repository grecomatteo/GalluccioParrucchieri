import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import CartaSalone from '@/app/(gestionale)/salone/carta';
import { creaClientDati } from '@/lib/dati/client';
import {
  azzeraStatoRete,
  campoDellaCarta,
  leggiAnteprimaCarta,
  testoAnteprimaCarta,
  validaCarta,
} from '@/lib/gestionale';
import { vociSalone } from '@/lib/navigazione/voci-salone';
import { useRuolo, type StatoRuolo } from '@/lib/ruolo';
import { supabase } from '@/lib/supabase';

const mockNavigazione = { isFocused: jest.fn(() => true) };
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  Redirect: ({ href }: { href: string }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text>{`deviato a ${href}`}</Text>;
  },
  useNavigation: () => mockNavigazione,
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: { user: { id: 'u1' } }, caricamento: false, configurato: true }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/ruolo', () => ({ ...jest.requireActual('@/lib/ruolo'), useRuolo: jest.fn() }));

const riga = {
  aggiornato_il: 'v1',
  fuso_orario: 'Europe/Rome',
  indirizzo: null,
  citta: null,
  telefono: null,
  whatsapp: null,
  instagram: null,
  latitudine: null,
  longitudine: null,
  passo_minuti: 15,
  giorni_prenotabili: 60,
  minuti_preavviso: 30,
  ore_limite_modifica: 3,
  max_modifiche_giornaliere: 10,
  ora_promemoria_giorno_prima: '18:00:00',
  minuti_promemoria_prima: 60,
  patrono_nome: null,
  patrono_giorno: null,
  patrono_mese: null,
  carta_timbri: 10,
  carta_sconto_percento: 20,
  carta_premio_testo: 'su un prodotto a scelta',
  giorni_conferma: 7,
  ora_promemoria_conferma: '19:30:00',
};
const buoni = {
  timbri: '10',
  sconto: '20',
  premio: 'su un prodotto a scelta',
  giorniConferma: '7',
  oraPromemoria: '19:30',
};

type Risposta = { data: unknown; error: unknown };
const salva = jest.fn<Risposta | Promise<Risposta>, [Record<string, unknown>]>();
const anteprima = jest.fn<Risposta | Promise<Risposta>, [number]>();
let letta: Record<string, unknown> = riga;

function proprietario(si = true) {
  jest.mocked(useRuolo).mockReturnValue({
    stato: 'staff',
    ruolo: { proprietario: si, barbiereId: 'b' },
  } as StatoRuolo);
}

async function apri() {
  const client = creaClientDati();
  const predefinite = client.getDefaultOptions();
  client.setDefaultOptions({ ...predefinite, queries: { ...predefinite.queries, retry: false } });
  await render(
    <QueryClientProvider client={client}>
      <CartaSalone />
    </QueryClientProvider>,
  );
  await screen.findByLabelText('Timbri per riempire la carta');
}
const scrivi = (nome: string, testo: string) =>
  fireEvent.changeText(screen.getByLabelText(nome), testo);
const timbri = (testo: string) => scrivi('Timbri per riempire la carta', testo);
const premiSalva = () => fireEvent.press(screen.getByTestId('salva-impostazioni'));

beforeEach(() => {
  jest.clearAllMocks();
  azzeraStatoRete();
  proprietario();
  letta = riga;
  salva.mockReturnValue({ data: { versione: 'v2', premi_nati: 0, timbri_persi: 0 }, error: null });
  anteprima.mockReturnValue({ data: { con_app: 0, senza_app: 0, timbri_persi: 0 }, error: null });
  const finto = clientFinto({ impostazioni_salone: () => ({ data: letta, error: null }) });
  Object.assign(finto.client, {
    rpc: async (nome: string, p: Record<string, unknown>) =>
      nome === 'salva_carta_fedelta' ? salva(p) : anteprima(p.timbri as number),
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
});

const conto = (con_app: number, timbri_persi = 0): Risposta => ({
  data: { con_app, senza_app: 0, timbri_persi },
  error: null,
});
const salvata = (premi_nati: number, timbri_persi = 0): Risposta => ({
  data: { versione: 'v2', premi_nati, timbri_persi },
  error: null,
});

describe('regole della carta', () => {
  it('accetta i confini del database e rifiuta quello che c è fuori', () => {
    const ok = (cambio: Partial<typeof buoni>) => validaCarta({ ...buoni, ...cambio }).errori;
    for (const cambio of [
      { timbri: '4' },
      { timbri: ' 12 ' },
      { sconto: '5' },
      { sconto: '50' },
      { giorniConferma: '1' },
      { giorniConferma: '30' },
      { premio: 'gel' },
      { premio: 'x'.repeat(80) },
      { premio: '💈'.repeat(80) },
      { oraPromemoria: '0:00' },
      { oraPromemoria: '2359' },
    ])
      expect([cambio, ok(cambio)]).toEqual([cambio, null]);
    for (const [campo, testo] of [
      ['timbri', '3'],
      ['timbri', '13'],
      ['timbri', ''],
      ['timbri', '4,5'],
      ['timbri', '-8'],
      ['sconto', '4'],
      ['sconto', '51'],
      ['sconto', '20%'],
      ['giorniConferma', '0'],
      ['giorniConferma', '31'],
      ['premio', ''],
      ['premio', '   \u200b '],
      ['premio', 'ab'],
      ['premio', 'x'.repeat(81)],
      ['oraPromemoria', '24:00'],
      ['oraPromemoria', '19:60'],
      ['oraPromemoria', ''],
    ])
      expect([campo, testo, Object.keys(ok({ [campo as string]: testo }) ?? {})]).toEqual([
        campo,
        testo,
        [campo],
      ]);
  });

  it('il testo incollato su due righe diventa una riga pulita', () => {
    expect(
      validaCarta({ ...buoni, premio: ' su un\nprodotto  a scelta\u200b ' }).valori?.premio,
    ).toBe('su un prodotto a scelta');
  });

  it('dice chi riceve subito il premio, al singolare e al plurale', () => {
    expect(testoAnteprimaCarta({ conApp: 11, senzaApp: 3, persi: 9 })).toBe(
      '14 clienti hanno già abbastanza timbri e ricevono subito lo sconto. 9 timbri in più si perdono. 3 non hanno l’app e non ricevono la notifica: diglielo tu.',
    );
    expect(testoAnteprimaCarta({ conApp: 0, senzaApp: 1, persi: 1 })).toBe(
      '1 cliente ha già abbastanza timbri e riceve subito lo sconto. 1 timbro in più si perde. 1 non ha l’app e non riceve la notifica: diglielo tu.',
    );
    expect(testoAnteprimaCarta({ conApp: 0, senzaApp: 0, persi: 0 })).toMatch(/^Nessun cliente/);
  });

  it('un conto illeggibile è un errore, non zero clienti', async () => {
    for (const data of [null, {}, { con_app: '3', senza_app: 0, timbri_persi: 0 }]) {
      anteprima.mockReturnValue({ data, error: null });
      await expect(leggiAnteprimaCarta(supabase(), 8)).rejects.toThrow('illeggibile');
    }
  });

  it('i rifiuti del server vanno sotto il loro campo', () => {
    expect(campoDellaCarta({ hint: 'premio_non_valido' })).toBe('premio');
    expect(campoDellaCarta({ hint: 'impostazioni_cambiate' })).toBeNull();
    expect(campoDellaCarta({ hint: 'constructor' })).toBeNull();
    expect(campoDellaCarta(null)).toBeNull();
  });
});

describe('Salone → Carta fedeltà', () => {
  it('la riga è accesa per il proprietario; un barbiere non entra', async () => {
    const voce = (p: boolean) =>
      vociSalone({ proprietario: p, barbiereId: 'b' })
        .flatMap((g) => g.voci)
        .find((v) => v.chiave === 'carta');
    expect(voce(true)?.rotta).toBe('/salone/carta');
    expect(voce(false)).toBeUndefined();
    proprietario(false);
    await render(
      <QueryClientProvider client={creaClientDati()}>
        <CartaSalone />
      </QueryClientProvider>,
    );
    expect(screen.queryByTestId('salva-impostazioni')).toBeNull();
    expect(screen.getByText(/deviato a/)).toBeOnTheScreen();
  });

  it('la carta cambia mentre si scrive; un numero a metà lascia quella di prima', async () => {
    await apri();
    expect(screen.getByText('Con 10 timbri: 20% di sconto su un prodotto a scelta.')).toBeTruthy();
    await timbri('1');
    expect(screen.getByLabelText(/^Carta fedeltà, 3 timbri su 10/)).toBeOnTheScreen();
    await timbri('12');
    await scrivi('Sconto, in percentuale', '25');
    await scrivi('Su cosa vale lo sconto', 'sui prodotti');
    expect(screen.getByLabelText(/^Carta fedeltà, 3 timbri su 12/)).toBeOnTheScreen();
    expect(screen.getByText('Con 12 timbri: 25% di sconto sui prodotti.')).toBeTruthy();
    expect(anteprima).not.toHaveBeenCalled();
  });

  it('salva tutto insieme con la versione letta e torna a Salone', async () => {
    await apri();
    await scrivi('Sconto, in percentuale', '25');
    await scrivi('A che ora ricordarti di confermare', '20');
    await premiSalva();
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(salva.mock.calls).toEqual([
      [
        {
          timbri: 10,
          sconto_percento: 25,
          premio_testo: 'su un prodotto a scelta',
          giorni_conferma: 7,
          ora_promemoria: '20:00',
          versione: 'v1',
        },
      ],
    ]);
  });

  it('senza cambiamenti torna e basta; con un testo vuoto non parte e lo dice', async () => {
    await apri();
    await scrivi('Su cosa vale lo sconto', '  ');
    await premiSalva();
    expect(await screen.findByText(/Scrivi su cosa vale lo sconto/)).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
    await scrivi('Su cosa vale lo sconto', 'su un prodotto a scelta');
    await premiSalva();
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(salva).not.toHaveBeenCalled();
  });

  it('abbassando i timbri dice chi riceve il premio e chiede conferma prima di salvare', async () => {
    anteprima.mockReturnValue(conto(2, 3));
    salva.mockReturnValue(salvata(2, 3));
    await apri();
    await timbri('8');
    expect(await screen.findByText(/2 clienti hanno già abbastanza timbri/)).toBeOnTheScreen();
    await premiSalva();
    expect(await screen.findByText('Passare a 8 timbri?')).toBeOnTheScreen();
    expect(salva).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'No' }));
    expect(salva).not.toHaveBeenCalled();
    await premiSalva();
    const si = await screen.findByTestId('conferma-carta');
    await fireEvent.press(si);
    await fireEvent.press(si);
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(salva).toHaveBeenCalledTimes(1);
    expect(salva.mock.calls[0]?.[0]).toMatchObject({ timbri: 8 });
  });

  it('uno zero vecchio non basta: prima di salvare riconta, e chiede', async () => {
    await apri();
    await timbri('8');
    await screen.findByText(/^Nessun cliente/);
    // Intanto tre clienti sono arrivati a 8.
    let rispondi: (r: Risposta) => void = () => undefined;
    anteprima.mockReturnValue(new Promise((ok) => (rispondi = ok)));
    await premiSalva();
    expect(await screen.findByTestId('conferma-carta')).toBeDisabled();
    expect(screen.queryByText(/^Nessun cliente/)).toBeNull();
    await act(async () => rispondi(conto(3)));
    expect(await screen.findByTestId('conseguenze-carta')).toHaveTextContent(/^3 clienti/);
    expect(salva).not.toHaveBeenCalled();
  });

  it('se la rilettura del conto non riesce non mostra quello di prima', async () => {
    await apri();
    await timbri('8');
    await screen.findByText(/^Nessun cliente/);
    anteprima.mockReturnValue({ data: null, error: { code: '42501', message: 'rotto' } });
    await premiSalva();
    expect(await screen.findByTestId('conseguenze-carta')).toHaveTextContent(/^Non riusciamo/);
  });

  it('se i premi nati non sono quelli confermati lo dice e resta sulla pagina', async () => {
    anteprima.mockReturnValue(conto(2));
    salva.mockReturnValue(salvata(3, 1));
    await apri();
    await timbri('8');
    await premiSalva();
    await fireEvent.press(await screen.findByTestId('conferma-carta'));
    expect(
      await screen.findByText(
        'Carta cambiata: 3 clienti hanno ricevuto lo sconto. 1 timbro si è perso.',
      ),
    ).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('"Fatto" sulla tastiera dall ultimo campo chiede conferma come "Salva"', async () => {
    anteprima.mockReturnValue(conto(2));
    await apri();
    await timbri('8');
    await fireEvent(
      screen.getByLabelText('Per quanti giorni i barbieri possono confermare'),
      'submitEditing',
    );
    expect(await screen.findByText('Passare a 8 timbri?')).toBeOnTheScreen();
    expect(salva).not.toHaveBeenCalled();
  });

  it('risposta persa: dice che non si sa, poi che era arrivato, e non salva due volte', async () => {
    salva.mockImplementationOnce(() => {
      letta = { ...riga, aggiornato_il: 'v2', carta_sconto_percento: 25 };
      return { data: null, error: { message: 'TypeError: Network request failed' } };
    });
    await apri();
    await scrivi('Sconto, in percentuale', '25');
    await premiSalva();
    expect(await screen.findByText(/^Il salvataggio era arrivato/)).toBeOnTheScreen();
    await premiSalva();
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(salva).toHaveBeenCalledTimes(1);
  });

  it('un rifiuto del server va sotto il campo', async () => {
    salva.mockReturnValue({ data: null, error: { code: 'P0001', hint: 'premio_non_valido' } });
    await apri();
    await scrivi('Su cosa vale lo sconto', 'sui prodotti');
    await premiSalva();
    expect(await screen.findByText('Il salone non accetta questo valore.')).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('se l altro proprietario ha alzato i timbri, il secondo salvataggio che li abbassa chiede', async () => {
    anteprima.mockReturnValue(conto(2));
    salva.mockReturnValueOnce({
      data: null,
      error: { code: 'P0001', hint: 'impostazioni_cambiate', message: 'x' },
    });
    await apri();
    await timbri('11');
    letta = { ...riga, aggiornato_il: 'v9', carta_timbri: 12 };
    await premiSalva();
    await screen.findByText(/Qualcuno ha appena cambiato/);
    await premiSalva();
    expect(await screen.findByText('Passare a 11 timbri?')).toBeOnTheScreen();
    expect(salva).toHaveBeenCalledTimes(1);
  });

  it('il conto lento di un altro numero non si mostra; finché manca non si conferma', async () => {
    const risposte = new Map<number, (r: Risposta) => void>();
    anteprima.mockImplementation((n) => new Promise((r) => risposte.set(n, r)));
    await apri();
    await timbri('8');
    await timbri('6');
    await premiSalva();
    expect(await screen.findByTestId('conferma-carta')).toBeDisabled();
    await act(async () => risposte.get(8)?.(conto(2)));
    expect(screen.queryByText(/2 clienti/)).toBeNull();
    expect(screen.getByTestId('conferma-carta')).toBeDisabled();
    await act(async () => risposte.get(6)?.(conto(5)));
    expect((await screen.findAllByText(/5 clienti/)).length).toBeGreaterThan(0);
    expect(screen.getByTestId('conferma-carta')).toBeEnabled();
  });

  it('se il conto non riesce lo dice e si può salvare lo stesso, dopo il sì', async () => {
    anteprima.mockReturnValue({ data: null, error: { code: '42501', message: 'rotto' } });
    await apri();
    await timbri('8');
    expect(await screen.findByText(/Non riusciamo a contare i clienti/)).toBeOnTheScreen();
    await premiSalva();
    await fireEvent.press(await screen.findByTestId('conferma-carta'));
    await waitFor(() => expect(salva).toHaveBeenCalledTimes(1));
  });

  it('con una versione vecchia rilegge, tiene quello che si è scritto e chiede di risalvare', async () => {
    salva.mockReturnValueOnce({
      data: null,
      error: { code: 'P0001', hint: 'impostazioni_cambiate', message: 'x' },
    });
    await apri();
    await scrivi('Sconto, in percentuale', '25');
    letta = { ...riga, aggiornato_il: 'v9', giorni_conferma: 14 };
    await premiSalva();
    expect(await screen.findByText(/Qualcuno ha appena cambiato/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Per quanti giorni i barbieri possono confermare')).toHaveProp(
      'value',
      '14',
    );
    expect(screen.getByLabelText('Sconto, in percentuale')).toHaveProp('value', '25');
    await premiSalva();
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(salva.mock.calls[1]?.[0]).toMatchObject({
      versione: 'v9',
      sconto_percento: 25,
      giorni_conferma: 14,
    });
  });
});
