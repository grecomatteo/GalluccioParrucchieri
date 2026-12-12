// La card del prossimo appuntamento in Home con "Aggiungi al calendario" e "Sposta" (PR 11).
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { clientFinto, type Esito } from '@/aiuti-test/client-supabase-finto';
import { ProssimoAppuntamento, siSpostaDallApp } from '@/components/home/prossimo-appuntamento';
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

async function mostra(impostazioni: Esito) {
  const finto = clientFinto({ impostazioni_salone: impostazioni });
  jest.mocked(supabase).mockReturnValue(finto.client);
  const client = creaClientDati();
  client.setDefaultOptions({ queries: { retry: false } });
  clienti.push(client);
  await render(
    <QueryClientProvider client={client}>
      <ProssimoAppuntamento
        appuntamento={appuntamento}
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
    await fireEvent.press(await screen.findByTestId('home-sposta'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/appuntamenti/sposta',
      params: { id: 'a1' },
    });
  });

  it('"Aggiungi al calendario" passa servizio, barbiere, orario e indirizzo del salone', async () => {
    await mostra(regole(3));
    await fireEvent.press(await screen.findByTestId('home-calendario'));
    expect(aggiungiAlCalendario).toHaveBeenCalledTimes(1);
    const [evento] = jest.mocked(aggiungiAlCalendario).mock.calls[0] ?? [];
    expect(evento).toMatchObject({
      inizio: appuntamento.inizio,
      fine: appuntamento.fine,
      note: 'Con Luigi',
    });
    expect(evento?.luogo).toContain('Via di Prova 1');
  });

  it('senza limite si sposta fino all’inizio, come sul server', () => {
    const inizio = new Date('2026-12-15T16:30:00Z');
    expect(siSpostaDallApp(inizio, null, new Date('2026-12-15T16:29:00Z'))).toBe(true);
    expect(siSpostaDallApp(inizio, null, inizio)).toBe(false);
    expect(siSpostaDallApp(inizio, 3, new Date('2026-12-15T13:29:59Z'))).toBe(true);
    expect(siSpostaDallApp(inizio, 3, new Date('2026-12-15T13:30:00Z'))).toBe(false);
    expect(siSpostaDallApp(inizio, undefined, inizio)).toBe(true);
  });

  it('oltre il limite per spostare dall’app: "Dettagli" al posto di "Sposta"', async () => {
    jest.mocked(adessoServer).mockReturnValue(new Date('2026-12-15T14:00:00Z'));
    await mostra(regole(3));
    await fireEvent.press(await screen.findByTestId('home-dettagli'));
    expect(screen.queryByTestId('home-sposta')).toBeNull();
    expect(router.push).toHaveBeenCalledWith('/appuntamenti/a1');
  });

  it('le regole del salone non si leggono: resta "Sposta", lo spostamento ricontrolla', async () => {
    jest.mocked(adessoServer).mockReturnValue(new Date('2026-12-15T16:00:00Z'));
    const finto = await mostra({ data: null, error: new TypeError('Network request failed') });
    await waitFor(() =>
      expect(finto.chiamate.some((c) => c.tabella === 'impostazioni_salone')).toBe(true),
    );
    await act(async () => undefined);
    expect(screen.getByTestId('home-sposta')).toBeTruthy();
  });
});
