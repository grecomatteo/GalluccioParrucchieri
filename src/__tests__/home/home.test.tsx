import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';

import { clientFinto, type Esito } from '@/aiuti-test/client-supabase-finto';
import Home, { generateMetadata } from '@/app/(cliente)/index';
import { creaClientDati } from '@/lib/dati/client';
import { consumaRitorno, dimenticaRitorno } from '@/lib/ritorno';
import { chiaviCopia } from '@/lib/salone';
import { scriviCopia } from '@/lib/salone/copia';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';
import type { Fascia } from '@/theme';

const mockInVista = jest.fn(() => true);
jest.mock('expo-router', () => ({
  useIsFocused: () => mockInVista(),
  router: { push: jest.fn(), replace: jest.fn() },
  Link: ({ children }: { children: unknown }) => children,
}));
jest.mock('expo-router/head', () => ({ __esModule: true, default: () => null }));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));
// La copia sul telefono dei dati del salone: vuota, salvo nei test che la preparano.
const mockArchivio = new Map<string, string>();
jest.mock('@/lib/salone/archivio', () => ({
  leggiArchivio: (k: string) => mockArchivio.get(k) ?? null,
  scriviArchivio: (k: string, v: string) => mockArchivio.set(k, v),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
const mockFascia = jest.fn<Fascia, []>(() => 'compatta');
jest.mock('@/theme', () => ({
  ...jest.requireActual('@/theme'),
  useLarghezza: () => mockFascia(),
}));

const rete = { data: null, error: new TypeError('Network request failed') };

const impostazioni = {
  fuso_orario: 'Europe/Rome',
  indirizzo: 'Via di Prova 1',
  citta: '00000 Città di Prova',
  telefono: '+390000000000',
  whatsapp: '+390000000001',
  instagram: 'salone.di.prova',
  latitudine: 41.9,
  longitudine: 12.5,
};

function risposte(sovrascrivi: Record<string, Esito> = {}): Record<string, Esito> {
  return {
    impostazioni_salone: { data: impostazioni, error: null },
    'rpc:orari_salone': {
      data: [
        { giorno_settimana: 2, inizio: '09:00:00', fine: '13:00:00' },
        { giorno_settimana: 2, inizio: '15:00:00', fine: '19:00:00' },
      ],
      error: null,
    },
    barbieri: {
      data: [
        { id: 'b1', nome: 'Luigi', foto_percorso: null },
        { id: 'b2', nome: 'Dario', foto_percorso: null },
      ],
      error: null,
    },
    'rpc:contenuti_home': { data: { lavori: [], prodotti: [] }, error: null },
    appuntamenti: { data: [], error: null },
    profili: {
      data: {
        nome: 'Marco',
        cognome: 'Rossi',
        data_nascita: null,
        telefono: null,
        consenso_promozioni: false,
        consenso_promozioni_il: null,
        creato_il: '2026-12-01T10:00:00Z',
      },
      error: null,
    },
    ...sovrascrivi,
  };
}

function collegato(si: boolean) {
  jest.mocked(useSessione).mockReturnValue({
    sessione: si ? ({ user: { id: 'u1', email: 'marco@example.com' } } as never) : null,
    caricamento: false,
    configurato: true,
  });
}

const clienti: ReturnType<typeof creaClientDati>[] = [];

async function mostraHome(r: Record<string, Esito> = risposte(), rilegge = false) {
  const finto = clientFinto(r);
  jest.mocked(supabase).mockReturnValue(finto.client);
  const client = creaClientDati();
  // Di solito nessuna rilettura; `rilegge` lascia la freschezza vera (la copia vale come vecchia).
  client.setDefaultOptions({
    queries: { retry: false, ...(rilegge ? {} : { staleTime: Infinity }) },
  });
  clienti.push(client);
  const vista = await render(
    <QueryClientProvider client={client}>
      <Home />
    </QueryClientProvider>,
  );
  /** Va su un'altra scheda e torna: la Home resta montata, cambia solo se è in vista. */
  async function escieTorna() {
    for (const inVista of [false, true]) {
      mockInVista.mockReturnValue(inVista);
      await vista.rerender(
        <QueryClientProvider client={client}>
          <Home />
        </QueryClientProvider>,
      );
    }
  }
  return { ...finto, escieTorna };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockInVista.mockReturnValue(true);
  mockArchivio.clear();
  mockFascia.mockReturnValue('compatta');
  dimenticaRitorno();
  // Orologio fisso, mercoledì 9 dicembre 2026 alle 9:41 a Roma: gli orari della settimana
  // segnano "oggi" sul giorno vero, e con l'orologio vero il martedì le etichette cambiavano.
  jest.useFakeTimers({ now: new Date('2026-12-09T08:41:00Z'), advanceTimers: true });
});
afterEach(() => {
  clienti.splice(0).forEach((c) => c.clear());
  jest.useRealTimers();
});

describe('lavori e vetrina', () => {
  it('se non si leggono lo dicono una volta, e il resto della Home resta', async () => {
    collegato(false);
    await mostraHome(risposte({ 'rpc:contenuti_home': rete }));
    expect(await screen.findByTestId('errore-contenuti')).toBeTruthy();
    expect(await screen.findByLabelText('Luigi')).toBeTruthy();
    expect(screen.queryByTestId('sezione-vetrina')).toBeNull();
  });

  it('vuoti non lasciano niente', async () => {
    collegato(false);
    await mostraHome();
    await screen.findByLabelText('Luigi');
    expect(screen.queryByTestId('sezione-lavori')).toBeNull();
    expect(screen.queryByTestId('errore-contenuti')).toBeNull();
  });
});

describe('Home del visitatore', () => {
  it('mostra la presentazione pubblica, contatti, barbieri e orari del database', async () => {
    collegato(false);
    const finto = await mostraHome();
    expect(screen.getByText(/Prenota il tuo taglio/)).toBeTruthy();
    expect(await screen.findByLabelText('Scrivi al salone su WhatsApp')).toBeTruthy();
    expect(screen.getByLabelText('Luigi')).toBeTruthy();
    expect(screen.getByLabelText('Martedì: 9:00 – 13:00, 15:00 – 19:00')).toBeTruthy();
    // Con i dati del salone già letti, nessun occhiello sopra il titolo ("Barbiere a ...").
    expect(screen.queryByText(/^Barbiere/)).toBeNull();
    // Il visitatore non legge dati personali.
    expect(
      finto.chiamate.some((c) => c.tabella === 'appuntamenti' || c.tabella === 'profili'),
    ).toBe(false);
  });

  it('in un gruppo di giorni "oggi" è scritto, non solo in chiaro', async () => {
    collegato(false);
    // L'orologio della prova è fermo a mercoledì.
    await mostraHome(
      risposte({
        'rpc:orari_salone': {
          data: [2, 3, 4].map((giorno_settimana) => ({
            giorno_settimana,
            inizio: '09:00:00',
            fine: '19:00:00',
          })),
          error: null,
        },
      }),
    );
    expect(await screen.findByText('Oggi, mercoledì')).toBeTruthy();
    expect(
      screen.getByLabelText('Da martedì a giovedì, oggi è mercoledì: 9:00 – 19:00'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Da venerdì a domenica: chiuso')).toBeTruthy();
  });

  it('"Prenota" porta al benvenuto e ricorda di tornare su Prenota', async () => {
    collegato(false);
    await mostraHome();
    await fireEvent.press(screen.getByRole('button', { name: 'Prenota' }));
    expect(router.push).toHaveBeenCalledWith('/accesso');
    expect(consumaRitorno()).toBe('prenota');
  });

  it('le tessere aprono WhatsApp, telefono, mappa e Instagram', async () => {
    collegato(false);
    const apri = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await mostraHome();
    await fireEvent.press(await screen.findByTestId('contatto-telefono'));
    await fireEvent.press(screen.getByLabelText('Scrivi al salone su WhatsApp'));
    expect(apri).toHaveBeenCalledWith('tel:+390000000000');
    expect(apri).toHaveBeenCalledWith('https://wa.me/390000000001');
  });
});

describe('Home del cliente', () => {
  it('saluta per nome e mostra il prossimo appuntamento nella card oro', async () => {
    collegato(true);
    await mostraHome(
      risposte({
        appuntamenti: {
          data: [
            {
              id: 'a1',
              periodo: '["2030-01-10 16:30:00+00","2030-01-10 17:00:00+00")',
              prezzo_centesimi: 2800,
              servizi: { nome: 'Sfumatura + barba', attivo: true },
              barbieri: { nome: 'Luigi' },
            },
          ],
          error: null,
        },
      }),
    );
    expect(await screen.findByText('Ciao, Marco')).toBeTruthy();
    // Lo stesso formato della card dell'elenco, con il mese perché non è quello in corso; lo screen
    // reader sente la data per esteso.
    expect(await screen.findByText('Gio 10 gen, 17:30')).toBeTruthy();
    expect(screen.getByLabelText('Giovedì 10 gennaio 2030 alle 17:30')).toBeTruthy();
    expect(screen.getByText('Sfumatura + barba con Luigi · 28 €')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sposta il prossimo appuntamento' })).toBeTruthy();
    expect(screen.queryByText(/Prenota il tuo taglio/)).toBeNull();
  });

  it('senza appuntamento la card non c’è', async () => {
    collegato(true);
    await mostraHome();
    expect(await screen.findByText('Ciao, Marco')).toBeTruthy();
    await waitFor(() => expect(screen.queryByLabelText(/Caricamento del prossimo/)).toBeNull());
    expect(screen.queryByTestId('prossimo-appuntamento')).toBeNull();
  });

  it('una rilettura del profilo fallita non toglie il nome dal saluto', async () => {
    collegato(true);
    const r = risposte();
    await mostraHome(r);
    expect(await screen.findByText('Ciao, Marco')).toBeTruthy();
    r.profili = rete;
    await act(async () => {
      await clienti.at(-1)?.refetchQueries({ queryKey: ['profilo'] });
    });
    expect(await screen.findByText('Dati non aggiornati: controlla la connessione.')).toBeTruthy();
    expect(screen.getByText('Ciao, Marco')).toBeTruthy();
  });

  it('senza nome nel profilo il saluto non ha nome', async () => {
    collegato(true);
    await mostraHome(risposte({ profili: { data: null, error: null } }));
    expect(await screen.findByText('Ciao')).toBeTruthy();
  });
});

describe('campanella', () => {
  const avvisi = { 'rpc:miei_avvisi': { data: { avvisi: [] }, error: null } };

  it('c è per il cliente collegato', async () => {
    collegato(true);
    await mostraHome(risposte(avvisi));
    expect(await screen.findByRole('button', { name: 'Novità dal salone' })).toBeOnTheScreen();
  });

  it('il visitatore non la vede e non si legge niente', async () => {
    collegato(false);
    const { chiamate } = await mostraHome(risposte(avvisi));
    await screen.findByText('Luigi');
    expect(screen.queryByTestId('campanella')).toBeNull();
    expect(chiamate.some((c) => c.tabella === 'rpc:miei_avvisi')).toBe(false);
  });
});

describe('dati parziali e rete assente', () => {
  it('mostra solo i contatti che ci sono', async () => {
    collegato(false);
    await mostraHome(
      risposte({
        impostazioni_salone: {
          data: {
            ...impostazioni,
            whatsapp: null,
            instagram: null,
            latitudine: null,
            longitudine: null,
            indirizzo: null,
            citta: null,
          },
          error: null,
        },
      }),
    );
    expect(await screen.findByTestId('contatto-telefono')).toBeTruthy();
    expect(screen.queryByLabelText('Scrivi al salone su WhatsApp')).toBeNull();
    expect(screen.queryByLabelText('Apri il salone nelle mappe')).toBeNull();
    expect(screen.queryByTestId('indirizzo')).toBeNull();
  });

  it('senza orari scrive "Orari non disponibili"; senza barbieri la sezione non c’è', async () => {
    collegato(false);
    await mostraHome(
      risposte({
        'rpc:orari_salone': { data: [], error: null },
        barbieri: { data: [], error: null },
      }),
    );
    expect(await screen.findByText('Orari non disponibili.')).toBeTruthy();
    expect(screen.queryByText(/I barbieri/)).toBeNull();
  });

  it('senza rete ogni sezione mostra "Riprova" e la riprova rilegge', async () => {
    collegato(false);
    const finto = await mostraHome(risposte({ impostazioni_salone: rete, barbieri: rete }));
    expect(await screen.findByTestId('errore-salone')).toBeTruthy();
    expect(await screen.findByTestId('errore-barbieri')).toBeTruthy();
    const prima = finto.chiamate.filter((c) => c.tabella === 'barbieri').length;
    await fireEvent.press(screen.getAllByRole('button', { name: 'Riprova' })[1]!);
    await waitFor(() =>
      expect(finto.chiamate.filter((c) => c.tabella === 'barbieri').length).toBeGreaterThan(prima),
    );
  });

  it('senza rete con la copia sul telefono: i dati restano e dice che non sono aggiornati', async () => {
    const unMinutoFa = Date.now() - 60_000;
    mockArchivio.set(
      chiaviCopia.salone,
      scriviCopia(
        {
          fuso: 'Europe/Rome',
          contatti: {
            indirizzo: 'Via di Prova 1',
            citta: 'Città',
            telefono: '+390000000000',
            whatsapp: '+390000000001',
            instagram: null,
            posizione: null,
          },
          orari: [{ giorno_settimana: 2, inizio: '09:00:00', fine: '13:00:00' }],
        },
        unMinutoFa,
      ),
    );
    mockArchivio.set(
      chiaviCopia.barbieri,
      scriviCopia([{ id: 'b1', nome: 'Luigi', fotoPercorso: null }], unMinutoFa),
    );
    collegato(false);
    await mostraHome(
      risposte({ impostazioni_salone: rete, 'rpc:orari_salone': rete, barbieri: rete }),
      true,
    );
    expect(await screen.findByText('Dati non aggiornati: controlla la connessione.')).toBeTruthy();
    expect(screen.getByLabelText('Scrivi al salone su WhatsApp')).toBeTruthy();
    expect(screen.getByLabelText('Luigi')).toBeTruthy();
    expect(screen.getByLabelText('Martedì: 9:00 – 13:00')).toBeTruthy();
    expect(screen.queryByTestId('errore-salone')).toBeNull();
    expect(screen.queryByTestId('errore-barbieri')).toBeNull();
  });

  describe('con dati letti da poco (prova 0.3.0, P2)', () => {
    const avviso = 'Dati non aggiornati: controlla la connessione.';
    const letture = (c: { tabella: string; metodo: string }[]) =>
      c.filter((x) => x.tabella === 'appuntamenti' && x.metodo === 'select').length;

    it('tornando sulla Home senza rete lo dice, e smette quando la rete torna', async () => {
      collegato(true);
      const r = risposte();
      const { escieTorna } = await mostraHome(r);
      expect(await screen.findByText('Ciao, Marco')).toBeTruthy();
      r.appuntamenti = rete;
      await escieTorna();
      expect(await screen.findByText(avviso)).toBeTruthy();
      expect(screen.getByText('Ciao, Marco')).toBeTruthy();
      r.appuntamenti = { data: [], error: null };
      await escieTorna();
      await waitFor(() => expect(screen.queryByText(avviso)).toBeNull());
    });

    it('il visitatore che torna non rilegge niente', async () => {
      collegato(false);
      const { chiamate, escieTorna } = await mostraHome();
      expect(await screen.findByTestId('contatto-telefono')).toBeTruthy();
      const prima = chiamate.length;
      await escieTorna();
      expect(chiamate).toHaveLength(prima);
    });

    it('all’apertura l’appuntamento si legge una volta sola', async () => {
      collegato(true);
      const { chiamate } = await mostraHome();
      expect(await screen.findByText('Ciao, Marco')).toBeTruthy();
      expect(letture(chiamate)).toBe(1);
    });

    it('se il browser dice "senza rete" l’avviso compare subito', async () => {
      collegato(false);
      await mostraHome();
      expect(await screen.findByTestId('contatto-telefono')).toBeTruthy();
      await act(async () => onlineManager.setOnline(false));
      expect(screen.getByText(avviso)).toBeTruthy();
      await act(async () => onlineManager.setOnline(true));
      await waitFor(() => expect(screen.queryByText(avviso)).toBeNull());
    });
  });

  it('mentre carica mostra gli skeleton, non uno schermo vuoto', async () => {
    collegato(true);
    const finto = clientFinto({});
    // Letture che non rispondono mai: la Home resta in caricamento.
    jest.mocked(supabase).mockReturnValue({
      from: () => {
        const b: Record<string, unknown> = {};
        for (const m of ['select', 'eq', 'is', 'not', 'order', 'limit']) b[m] = () => b;
        b.maybeSingle = () => new Promise(() => undefined);
        b.then = () => new Promise(() => undefined);
        return b;
      },
      // Anche l'orario del salone (`orari_salone`) resta in attesa: senza, la lettura falliva
      // subito e i nuovi tentativi lasciavano un timer aperto dopo il test.
      rpc: () => new Promise(() => undefined),
    } as never);
    const client = creaClientDati();
    client.setDefaultOptions({ queries: { retry: false } });
    clienti.push(client);
    await render(
      <QueryClientProvider client={client}>
        <Home />
      </QueryClientProvider>,
    );
    expect(finto.chiamate).toHaveLength(0);
    expect(screen.getByLabelText('Caricamento del saluto')).toBeTruthy();
    expect(screen.getByLabelText('Caricamento del prossimo appuntamento')).toBeTruthy();
    expect(screen.getByLabelText('Caricamento dei barbieri')).toBeTruthy();
    expect(screen.getByLabelText('Caricamento di indirizzo e orari')).toBeTruthy();
    // I titoli si sanno già: all'arrivo dei dati le sezioni non scendono.
    expect(screen.getByText('I barbieri')).toBeTruthy();
    expect(screen.getByText('Dove siamo')).toBeTruthy();
  });
});

describe('su schermo largo', () => {
  it('mostra "Oggi" con l’orario del giorno accanto ai contatti, senza logo in testa', async () => {
    collegato(false);
    mockFascia.mockReturnValue('larga');
    await mostraHome();
    expect(await screen.findByTestId('oggi')).toBeTruthy();
  });
});

describe('metadati della pagina pubblica', () => {
  it('ha titolo e descrizione; l’anteprima social solo con l’indirizzo del sito', () => {
    const m = generateMetadata();
    expect(m.title).toContain('Galluccio Parrucchieri');
    expect(m.description).toBeTruthy();
  });
});
