import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking, Platform } from 'react-native';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import AvvisiTelegram from '@/app/(gestionale)/salone/avvisi';
import { creaClientDati } from '@/lib/dati/client';
import {
  azzeraStatoRete,
  erroreAvvisiTelegram,
  giornoCollegamento,
  linkTelegram,
  segnaEsitoLettura,
  statoDa,
} from '@/lib/gestionale';
import { vociSalone } from '@/lib/navigazione/voci-salone';
import { useRuolo, type StatoRuolo } from '@/lib/ruolo';
import { supabase } from '@/lib/supabase';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  Redirect: ({ href }: { href: string }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text>{`deviato a ${href}`}</Text>;
  },
  useNavigation: () => ({ isFocused: jest.fn(() => true) }),
  useLocalSearchParams: jest.fn(() => ({})),
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({
    sessione: { user: { id: 'u-luigi', email: 'luigi@example.com' } },
    caricamento: false,
    configurato: true,
  }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/ruolo', () => ({ ...jest.requireActual('@/lib/ruolo'), useRuolo: jest.fn() }));

const codice = 'ab'.repeat(16);
const bot = 'GalluccioAllarmiBot';

function backend(stati: unknown[], collega: unknown = { data: { bot, codice }, error: null }) {
  let lettura = 0;
  const finto = clientFinto({
    'rpc:avvisi_telegram': (() => ({
      data: stati[Math.min(lettura++, stati.length - 1)],
      error: null,
    })) as never,
    'rpc:collega_avvisi_telegram': (() => collega) as never,
    'rpc:scollega_avvisi_telegram': { data: null, error: null },
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
  return finto;
}

async function apri() {
  const client = creaClientDati();
  const predefinite = client.getDefaultOptions();
  client.setDefaultOptions({ ...predefinite, queries: { ...predefinite.queries, retry: false } });
  await render(
    <QueryClientProvider client={client}>
      <AvvisiTelegram />
    </QueryClientProvider>,
  );
}

const rpc = (finto: ReturnType<typeof backend>, nome: string) =>
  finto.chiamate.filter((c) => c.tabella === `rpc:${nome}`).length;

beforeEach(() => {
  jest.clearAllMocks();
  azzeraStatoRete();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  jest.mocked(useRuolo).mockReturnValue({
    stato: 'staff',
    ruolo: { proprietario: true, barbiereId: null },
  } as StatoRuolo);
});

describe('dati degli avvisi su Telegram', () => {
  it('lo stato si legge con ogni campo controllato', () => {
    expect(statoDa({ bot, collegato_il: '2026-12-15T13:00:00Z', chat_finale: '4821' })).toEqual({
      bot,
      collegatoIl: '2026-12-15T13:00:00Z',
      chatFinale: '4821',
    });
    expect(statoDa({ bot: 'evil.com/x', collegato_il: 5, chat_finale: '12345' })).toEqual({
      bot: null,
      collegatoIl: null,
      chatFinale: null,
    });
    expect(statoDa({ chat_finale: '<b>' }).chatFinale).toBeNull();
    expect(statoDa({ chat_finale: 4821 }).chatFinale).toBeNull();
    expect(statoDa(null)).toEqual({ bot: null, collegatoIl: null, chatFinale: null });
  });

  it('il link si costruisce solo con nome del bot e codice validi', () => {
    expect(linkTelegram(bot, codice)).toBe(`https://t.me/${bot}?start=${codice}`);
    expect(linkTelegram('evil.com/bot', codice)).toBeNull();
    expect(linkTelegram(bot, `${codice}&x=1`)).toBeNull();
    expect(linkTelegram(bot, 'ABC')).toBeNull();
  });

  it('il giorno del collegamento, e niente con una data rotta', () => {
    expect(giornoCollegamento('2026-12-15T13:00:00Z')).toMatch(/15 dicembre/);
    expect(giornoCollegamento('non è una data')).toBe('');
  });

  it('errori: avvisi non attivi e rete con i loro testi', () => {
    expect(erroreAvvisiTelegram({ code: 'P0001', hint: 'avvisi_non_attivi' }).titolo).toMatch(
      /non sono ancora attivi/,
    );
    expect(erroreAvvisiTelegram({ code: 'senza_rete' }).testo).toMatch(/Senza rete/);
  });

  it('la riga in Salone c’è solo per il proprietario', () => {
    const chiavi = (proprietario: boolean) =>
      vociSalone({ proprietario, barbiereId: 'b' })
        .flat()
        .map((v) => v.chiave);
    expect(chiavi(true)).toContain('avvisi-telegram');
    expect(chiavi(false)).not.toContain('avvisi-telegram');
  });
});

describe('schermata Avvisi su Telegram', () => {
  it('skeleton durante la lettura, poi il pulsante per collegare', async () => {
    // La lettura risponde solo quando lo dice il test: lo skeleton si vede sempre, anche su una
    // macchina lenta o veloce.
    let rispondi: () => void = () => undefined;
    const finto = clientFinto({
      'rpc:avvisi_telegram': (() =>
        new Promise((ok) => {
          rispondi = () => ok({ data: { bot, collegato_il: null }, error: null });
        })) as never,
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    await apri();
    expect(screen.getByTestId('attesa-avvisi-telegram')).toBeTruthy();
    await act(async () => rispondi());
    expect(await screen.findByTestId('collega-telegram')).toBeTruthy();
    expect(screen.getByText('Collega Telegram')).toBeTruthy();
  });

  it('collega: apre Telegram con il codice e si aggiorna da sola quando il bot ha collegato', async () => {
    const finto = backend([
      { bot, collegato_il: null },
      { bot, collegato_il: null },
      { bot, collegato_il: '2026-12-15T13:00:00Z' },
    ]);
    await apri();
    fireEvent.press(await screen.findByTestId('collega-telegram'));
    await waitFor(() =>
      expect(Linking.openURL).toHaveBeenCalledWith(`https://t.me/${bot}?start=${codice}`),
    );
    expect(await screen.findByText(/Su Telegram premi Avvia/)).toBeTruthy();
    // "Apri di nuovo" riusa lo stesso codice: nessuna richiesta nuova.
    fireEvent.press(screen.getByText('Apri di nuovo Telegram'));
    expect(rpc(finto, 'collega_avvisi_telegram')).toBe(1);
    expect(Linking.openURL).toHaveBeenCalledTimes(2);
    expect(
      await screen.findByText(/Collegato dal 15 dicembre/, {}, { timeout: 8000 }),
    ).toBeTruthy();
  }, 15000);

  it('collegato: dice anche le ultime cifre della chat', async () => {
    backend([{ bot, collegato_il: '2026-12-15T13:00:00Z', chat_finale: '4821' }]);
    await apri();
    expect(
      await screen.findByText(
        'Collegato dal 15 dicembre, alla chat di Telegram che finisce con 4821.',
      ),
    ).toBeTruthy();
  });

  it('prima di collegare dice che Telegram è fuori dall’UE e cosa riceve', async () => {
    backend([{ bot, collegato_il: null }]);
    await apri();
    expect(await screen.findByTestId('trasferimento-telegram')).toBeTruthy();
    expect(screen.getByText(/fuori dall’Unione europea/)).toBeTruthy();
    expect(screen.getByText(/numero della tua chat e il testo degli avvisi/)).toBeTruthy();
  });

  it('le righe dell’elenco non fanno leggere il punto al lettore di schermo', async () => {
    backend([{ bot, collegato_il: null }]);
    await apri();
    await screen.findByTestId('collega-telegram');
    for (const punto of screen.getAllByText('·', { includeHiddenElements: true })) {
      expect(punto.props['aria-hidden']).toBe(true);
    }
    expect(screen.getByText('le email del giorno stanno per finire;')).toBeTruthy();
  });

  it('sul sito il link si apre con un secondo tocco, dentro il tocco', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'web');
    try {
      const finto = backend([{ bot, collegato_il: null }]);
      await apri();
      fireEvent.press(await screen.findByTestId('collega-telegram'));
      expect(await screen.findByText('Apri Telegram')).toBeTruthy();
      expect(Linking.openURL).not.toHaveBeenCalled();
      fireEvent.press(screen.getByTestId('collega-telegram'));
      expect(Linking.openURL).toHaveBeenCalledWith(`https://t.me/${bot}?start=${codice}`);
      expect(rpc(finto, 'collega_avvisi_telegram')).toBe(1);
      expect(await screen.findByText('Apri di nuovo Telegram')).toBeTruthy();
    } finally {
      os.restore();
    }
  });

  it('collegato: scollega e torna il pulsante per collegare', async () => {
    const finto = backend([
      { bot, collegato_il: '2026-12-15T13:00:00Z' },
      { bot, collegato_il: null },
    ]);
    await apri();
    fireEvent.press(await screen.findByTestId('scollega-telegram'));
    expect(await screen.findByTestId('collega-telegram')).toBeTruthy();
    expect(rpc(finto, 'scollega_avvisi_telegram')).toBe(1);
  });

  it('senza bot sul server lo dice, senza pulsante', async () => {
    backend([{ bot: null, collegato_il: null }]);
    await apri();
    expect(await screen.findByText(/non sono ancora attivi sul server/)).toBeTruthy();
    expect(screen.queryByTestId('collega-telegram')).toBeNull();
  });

  it('il server rifiuta il codice: lo dice e non apre niente', async () => {
    backend([{ bot, collegato_il: null }], {
      data: null,
      error: { code: 'P0001', hint: 'avvisi_non_attivi' },
    });
    await apri();
    fireEvent.press(await screen.findByTestId('collega-telegram'));
    expect(await screen.findByText(/non sono ancora attivi sul server/)).toBeTruthy();
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it('una risposta con un link strano non apre niente', async () => {
    backend([{ bot, collegato_il: null }], { data: { bot: 'evil.com', codice }, error: null });
    await apri();
    fireEvent.press(await screen.findByTestId('collega-telegram'));
    await waitFor(() => expect(screen.getByText(/Il problema è nostro/)).toBeTruthy());
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it('senza rete i pulsanti sono spenti e si legge perché', async () => {
    backend([{ bot, collegato_il: null }]);
    await apri();
    await screen.findByTestId('collega-telegram');
    await act(async () => segnaEsitoLettura({ message: 'Network request failed' }));
    expect(screen.getByText('Senza rete il collegamento non si può cambiare.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('collega-telegram'));
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it('lettura rifiutata: errore con Riprova (e il ruolo si rilegge)', async () => {
    const finto = clientFinto({
      'rpc:avvisi_telegram': {
        data: null,
        error: { code: '42501', message: 'Solo il proprietario' },
      },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    await apri();
    expect(await screen.findByTestId('errore-avvisi-telegram')).toBeTruthy();
  });

  it('il barbiere non vede la pagina', async () => {
    jest.mocked(useRuolo).mockReturnValue({
      stato: 'staff',
      ruolo: { proprietario: false, barbiereId: 'b-dario' },
    } as StatoRuolo);
    backend([{ bot, collegato_il: null }]);
    await apri();
    expect(screen.queryByTestId('collega-telegram')).toBeNull();
  });
});
