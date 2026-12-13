import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { creaClientDati } from '@/lib/dati/client';
import { chiaviCopia, useBarbieri } from '@/lib/salone';
import { scriviCopia } from '@/lib/salone/copia';
import { leggiBarbieri } from '@/lib/salone/lettura';

const mockArchivio = new Map<string, string>();
jest.mock('@/lib/salone/archivio', () => ({
  leggiArchivio: (chiave: string) => mockArchivio.get(chiave) ?? null,
  scriviArchivio: (chiave: string, valore: string) => mockArchivio.set(chiave, valore),
}));
jest.mock('@/lib/salone/lettura', () => ({
  ...jest.requireActual('@/lib/salone/lettura'),
  leggiBarbieri: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));

const leggi = jest.mocked(leggiBarbieri);
const vecchi = [{ id: 'b1', nome: 'Luigi', fotoPercorso: null }];
const nuovi = [...vecchi, { id: 'b2', nome: 'Vincenzo', fotoPercorso: null }];

/** Risposta del server data a mano dopo il controllo del caricamento (guida, "Test stabili"). */
function rispostaInAttesa() {
  let risolvi: (v: typeof nuovi) => void = () => {};
  leggi.mockReturnValue(new Promise((ok) => (risolvi = ok)));
  return () => risolvi(nuovi);
}

function contenitore() {
  const client = creaClientDati();
  client.setDefaultOptions({ queries: { retry: false } });
  return function Contenitore({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe('useBarbieri con la copia sul dispositivo', () => {
  beforeEach(() => {
    mockArchivio.clear();
    leggi.mockReset();
  });

  it('senza copia legge dal server e la salva', async () => {
    const rispondi = rispostaInAttesa();
    const { result } = await renderHook(() => useBarbieri(), { wrapper: contenitore() });
    expect(result.current.isPending).toBe(true);
    rispondi();
    await waitFor(() => expect(result.current.data).toEqual(nuovi));
    expect(JSON.parse(mockArchivio.get(chiaviCopia.barbieri)!).dati).toEqual(nuovi);
  });

  it('con la copia la mostra subito, poi la aggiorna dal server', async () => {
    mockArchivio.set(chiaviCopia.barbieri, scriviCopia(vecchi, Date.now() - 60_000));
    const rispondi = rispostaInAttesa();
    const { result } = await renderHook(() => useBarbieri(), { wrapper: contenitore() });
    expect(result.current.isPending).toBe(false);
    expect(result.current.data).toEqual(vecchi);
    rispondi();
    await waitFor(() => expect(result.current.data).toEqual(nuovi));
    expect(leggi).toHaveBeenCalledTimes(1);
  });

  it('se il server non risponde resta la copia, e la copia non si cancella', async () => {
    mockArchivio.set(chiaviCopia.barbieri, scriviCopia(vecchi, Date.now() - 60_000));
    leggi.mockRejectedValue(new Error('rete assente'));
    const { result } = await renderHook(() => useBarbieri(), { wrapper: contenitore() });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toEqual(vecchi);
    expect(JSON.parse(mockArchivio.get(chiaviCopia.barbieri)!).dati).toEqual(vecchi);
  });

  it('una copia rovinata si ignora: skeleton e lettura dal server', async () => {
    mockArchivio.set(chiaviCopia.barbieri, '{rovinata');
    const rispondi = rispostaInAttesa();
    const { result } = await renderHook(() => useBarbieri(), { wrapper: contenitore() });
    expect(result.current.isPending).toBe(true);
    rispondi();
    await waitFor(() => expect(result.current.data).toEqual(nuovi));
  });
});
