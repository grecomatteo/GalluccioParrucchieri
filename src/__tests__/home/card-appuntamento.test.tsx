// La card del prossimo appuntamento in Home con "Aggiungi al calendario" e "Sposta", che diventa
// "Dettagli" quando l'appuntamento non si sposta più dall'app (limite o servizio disattivato).
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { clientFinto, type Esito } from '@/aiuti-test/client-supabase-finto';
import { ProssimoAppuntamento } from '@/components/home/prossimo-appuntamento';
import { aggiungiAlCalendario } from '@/lib/calendario';
import { creaClientDati } from '@/lib/dati/client';
import { adessoServer } from '@/lib/orologio';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: jest.fn(),
}));
jest.mock('@/lib/calendario', () => ({
  ...jest.requireActual('@/lib/calendario'),
  aggiungiAlCalendario: jest.fn(async () => 'fatto'),
}));

const appuntamento = {
  id: 'a1',
  inizio: new Date('2026-12-15T16:30:00Z'),
  fine: new Date('2026-12-15T17:10:00Z'),
  servizio: 'Sfumatura',
  barbiere: 'Luigi',
  prezzoCentesimi: 2200,
  servizioAttivo: true,
};

const contatti = {
  indirizzo: 'Via di Prova 1',
  citta: null,
  telefono: null,
  whatsapp: null,
  instagram: null,
  latitudine: null,
  longitudine: null,
} as never;

const clienti: ReturnType<typeof creaClientDati>[] = [];

const regole = (ore: number | null): Esito => ({
  data: { fuso_orario: 'Europe/Rome', giorni_prenotabili: 60, ore_limite_modifica: ore },
  error: null,
});

async function mostra(impostazioni: Esito, app: typeof appuntamento = appuntamento) {
  const finto = clientFinto({ impostazioni_salone: impostazioni });
  jest.mocked(supabase).mockReturnValue(finto.client);
  const client = creaClientDati();
  client.setDefaultOptions({ queries: { retry: false } });
  clienti.push(client);
  await render(
    <QueryClientProvider client={client}>
      <ProssimoAppuntamento
        appuntamento={app}
        fuso="Europe/Rome"
        contatti={contatti}
        errore={false}
        onRiprova={jest.fn()}
      />
    </QueryClientProvider>,
  );
  return finto;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSessione).mockReturnValue({
    sessione: { user: { id: 'u1' } } as never,
    caricamento: false,
    configurato: true,
  });
  jest.mocked(adessoServer).mockReturnValue(new Date('2026-12-14T10:00:00Z'));
});
afterEach(() => clienti.splice(0).forEach((c) => c.clear()));

describe('card del prossimo appuntamento in Home', () => {
  it('"Sposta" apre lo spostamento di quell’appuntamento', async () => {
    await mostra(regole(3));
    await fireEvent.press(await screen.findByTestId('prossimo-appuntamento-sposta'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/appuntamenti/sposta',
      params: { id: 'a1' },
    });
  });

  it('"Aggiungi al calendario" passa servizio, barbiere, orario e indirizzo del salone', async () => {
    await mostra(regole(3));
    await fireEvent.press(await screen.findByTestId('prossimo-appuntamento-calendario'));
    expect(aggiungiAlCalendario).toHaveBeenCalledTimes(1);
    const [evento] = jest.mocked(aggiungiAlCalendario).mock.calls[0] ?? [];
    expect(evento).toMatchObject({
      inizio: appuntamento.inizio,
      fine: appuntamento.fine,
      note: 'Con Luigi',
    });
    expect(evento?.luogo).toContain('Via di Prova 1');
  });

  it('lo screen reader sente la data per esteso, non "Mar 15 · 17:30"', async () => {
    await mostra(regole(3));
    expect(await screen.findByText('Mar 15 · 17:30')).toBeTruthy();
    expect(screen.getByLabelText('Martedì 15 dicembre alle 17:30')).toBeTruthy();
  });

  it('un appuntamento del mese dopo dice il mese', async () => {
    jest.mocked(adessoServer).mockReturnValue(new Date('2026-11-20T09:00:00Z'));
    await mostra(regole(3));
    expect(await screen.findByText('Mar 15 dic · 17:30')).toBeTruthy();
  });

  it('oltre il limite per spostare dall’app: "Dettagli" al posto di "Sposta"', async () => {
    jest.mocked(adessoServer).mockReturnValue(new Date('2026-12-15T14:00:00Z'));
    await mostra(regole(3));
    await fireEvent.press(await screen.findByTestId('prossimo-appuntamento-dettagli'));
    expect(screen.queryByTestId('prossimo-appuntamento-sposta')).toBeNull();
    expect(router.push).toHaveBeenCalledWith('/appuntamenti/a1');
  });

  it('le regole del salone non si leggono: resta "Sposta", lo spostamento ricontrolla', async () => {
    jest.mocked(adessoServer).mockReturnValue(new Date('2026-12-15T16:00:00Z'));
    const finto = await mostra({ data: null, error: new TypeError('Network request failed') });
    await waitFor(() =>
      expect(finto.chiamate.some((c) => c.tabella === 'impostazioni_salone')).toBe(true),
    );
    await act(async () => undefined);
    expect(screen.getByTestId('prossimo-appuntamento-sposta')).toBeTruthy();
  });

  it('senza limite si sposta fino all’inizio, come sul server', async () => {
    jest.mocked(adessoServer).mockReturnValue(new Date('2026-12-15T16:29:00Z'));
    await mostra(regole(null));
    expect(await screen.findByTestId('prossimo-appuntamento-sposta')).toBeTruthy();
  });

  it('servizio disattivato (o nascosto dalla RLS): "Dettagli" anche prima del limite', async () => {
    await mostra(regole(3), { ...appuntamento, servizioAttivo: false });
    await waitFor(() => expect(screen.getByTestId('prossimo-appuntamento-dettagli')).toBeTruthy());
    expect(screen.queryByTestId('prossimo-appuntamento-sposta')).toBeNull();
  });

  it('con la Home aperta, al limite "Sposta" diventa "Dettagli"', async () => {
    jest.useFakeTimers();
    try {
      // Il limite è alle 13:30 (3 ore prima delle 16:30): un minuto prima.
      jest.setSystemTime(new Date('2026-12-15T13:29:00Z'));
      jest.mocked(adessoServer).mockImplementation(() => new Date(Date.now()));
      await mostra(regole(3));
      await waitFor(() => expect(screen.getByTestId('prossimo-appuntamento-sposta')).toBeTruthy());
      await act(async () => {
        jest.advanceTimersByTime(61_000);
      });
      expect(screen.queryByTestId('prossimo-appuntamento-sposta')).toBeNull();
      expect(screen.getByTestId('prossimo-appuntamento-dettagli')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
});
