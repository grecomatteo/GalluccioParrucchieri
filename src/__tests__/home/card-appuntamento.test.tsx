// La card del prossimo appuntamento in Home con "Aggiungi al calendario" e "Sposta" (PR 11).
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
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
};

function riga(extra: Record<string, unknown> = {}) {
  return {
    id: 'a1',
    inizio: '2026-12-15T16:30:00+00:00',
    fine: '2026-12-15T17:10:00+00:00',
    stato: 'prenotato',
    motivo_annullamento: null,
    sostituisce_id: null,
    prezzo_centesimi: 2200,
    servizio_id: 's1',
    servizio_nome: 'Sfumatura',
    servizio_attivo: true,
    barbiere_id: 'b1',
    barbiere_nome: 'Luigi',
    barbiere_attivo: true,
    modificabile_fino: '2026-12-15T13:30:00+00:00',
    ...extra,
  };
}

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

async function mostra(miei: Esito) {
  const finto = clientFinto({ 'rpc:miei_appuntamenti': miei });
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
    await mostra({ data: [riga()], error: null });
    await fireEvent.press(await screen.findByTestId('home-sposta'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/appuntamenti/sposta',
      params: { id: 'a1' },
    });
  });

  it('"Aggiungi al calendario" passa servizio, barbiere, orario e indirizzo del salone', async () => {
    await mostra({ data: [riga()], error: null });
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

  it('oltre il limite per spostare dall’app: "Dettagli" al posto di "Sposta"', async () => {
    jest.mocked(adessoServer).mockReturnValue(new Date('2026-12-15T14:00:00Z'));
    await mostra({ data: [riga()], error: null });
    await fireEvent.press(await screen.findByTestId('home-dettagli'));
    expect(screen.queryByTestId('home-sposta')).toBeNull();
    expect(router.push).toHaveBeenCalledWith('/appuntamenti/a1');
  });

  it('se l’elenco non si legge resta "Sposta": lo spostamento ricontrolla il limite', async () => {
    await mostra({ data: null, error: new TypeError('Network request failed') });
    expect(await screen.findByTestId('home-sposta')).toBeTruthy();
  });
});
