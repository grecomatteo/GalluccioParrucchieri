import { QueryClientProvider, focusManager } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { clientFinto, type Risposta } from '@/aiuti-test/client-supabase-finto';
import { creaClientDati } from '@/lib/dati/client';
import { eStaff, leggiRuolo, nessunRuolo, statoDelRuolo, useRuolo } from '@/lib/ruolo';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));

const luigi = { proprietario: true, barbiere_id: 'b-luigi' };

function rpc(risposta: Risposta) {
  const finto = clientFinto({ 'rpc:mio_ruolo': risposta });
  jest.mocked(supabase).mockReturnValue(finto.client);
  return finto;
}

function collegato(id: string | null, caricamento = false) {
  jest.mocked(useSessione).mockReturnValue({
    sessione: id ? ({ user: { id } } as never) : null,
    caricamento,
    configurato: true,
  });
}

describe('lettura del ruolo', () => {
  it.each([
    ['proprietario e barbiere (Luigi)', luigi, { proprietario: true, barbiereId: 'b-luigi' }],
    [
      'solo proprietario',
      { proprietario: true, barbiere_id: null },
      { proprietario: true, barbiereId: null },
    ],
    [
      'barbiere',
      { proprietario: false, barbiere_id: 'b-dario' },
      { proprietario: false, barbiereId: 'b-dario' },
    ],
    [
      'staff che deve ancora scrivere il codice',
      { proprietario: false, barbiere_id: null, manca_secondo_fattore: true },
      { ...nessunRuolo, mancaCodice: true },
    ],
    // Il database dice "nessuna scheda" anche per un barbiere disattivato o senza scheda.
    ['cliente o barbiere disattivato', { proprietario: false, barbiere_id: null }, nessunRuolo],
  ])('%s', async (_nome, riga, atteso) => {
    const { client } = rpc({ data: [riga], error: null });
    await expect(leggiRuolo(client)).resolves.toEqual(atteso);
  });

  it('nessuna riga vale nessun ruolo', async () => {
    const { client } = rpc({ data: [], error: null });
    await expect(leggiRuolo(client)).resolves.toEqual(nessunRuolo);
  });

  it('un errore del database non diventa un ruolo: si rilancia', async () => {
    const { client } = rpc({ data: null, error: { message: 'rete' } });
    await expect(leggiRuolo(client)).rejects.toEqual({ message: 'rete' });
  });

  it('staff è il proprietario o chi ha una scheda attiva', () => {
    expect(eStaff({ proprietario: true, barbiereId: null })).toBe(true);
    expect(eStaff({ proprietario: false, barbiereId: 'b' })).toBe(true);
    expect(eStaff(nessunRuolo)).toBe(false);
  });
});

describe('stato del ruolo', () => {
  const lettura = { data: undefined, isError: false, refetch: jest.fn() };

  it('aspetta la sessione salvata', () => {
    expect(statoDelRuolo({ caricamento: true, collegato: false }, lettura).stato).toBe('attesa');
  });

  it('senza account è un visitatore, senza chiedere il ruolo', () => {
    expect(statoDelRuolo({ caricamento: false, collegato: false }, lettura).stato).toBe(
      'visitatore',
    );
  });

  it('aspetta la lettura del ruolo', () => {
    expect(statoDelRuolo({ caricamento: false, collegato: true }, lettura).stato).toBe('attesa');
  });

  it('senza rete e senza lettura di prima dice errore, con riprova', () => {
    const refetch = jest.fn();
    const stato = statoDelRuolo(
      { caricamento: false, collegato: true },
      { data: undefined, isError: true, refetch },
    );
    expect(stato.stato).toBe('errore');
    if (stato.stato === 'errore') stato.riprova();
    expect(refetch).toHaveBeenCalled();
  });

  it('staff senza il codice: lo dice il database o la sessione, anche senza rete', () => {
    const pronta = { ...lettura, data: { ...nessunRuolo, mancaCodice: true as const } };
    const collegata = { caricamento: false, collegato: true };
    expect(statoDelRuolo(collegata, pronta).stato).toBe('codice');
    const senzaRete = { ...lettura, isError: true };
    expect(statoDelRuolo({ ...collegata, serveCodice: true }, senzaRete).stato).toBe('codice');
    // Uscito: niente codice da chiedere.
    expect(statoDelRuolo({ ...collegata, collegato: false }, pronta).stato).toBe('visitatore');
  });

  it('una lettura di prima vale anche se la rilettura fallisce', () => {
    const stato = statoDelRuolo(
      { caricamento: false, collegato: true },
      { data: { proprietario: true, barbiereId: null }, isError: true, refetch: jest.fn() },
    );
    expect(stato.stato).toBe('staff');
  });
});

describe('useRuolo', () => {
  const clienti: ReturnType<typeof creaClientDati>[] = [];
  afterEach(() => clienti.splice(0).forEach((c) => c.clear()));

  function involucro() {
    const client = creaClientDati();
    clienti.push(client);
    client.setDefaultOptions({ queries: { retry: false } });
    return function Involucro({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    };
  }

  afterEach(() => act(() => focusManager.setFocused(undefined)));

  it('il visitatore non chiede il ruolo al database', async () => {
    collegato(null);
    const { chiamate } = rpc({ data: [luigi], error: null });
    const { result } = await renderHook(() => useRuolo(), { wrapper: involucro() });
    expect(result.current.stato).toBe('visitatore');
    expect(chiamate).toHaveLength(0);
  });

  it('ruolo tolto mentre l’app è aperta: al ritorno in primo piano torna cliente', async () => {
    collegato('dario');
    let riga = { proprietario: false, barbiere_id: 'b-dario' };
    const { chiamate } = rpc(() => ({ data: [riga], error: null }));
    const { result } = await renderHook(() => useRuolo(), { wrapper: involucro() });
    await waitFor(() => expect(result.current.stato).toBe('staff'));

    riga = { proprietario: false, barbiere_id: null as unknown as string };
    await act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    await waitFor(() => expect(result.current.stato).toBe('cliente'));
    expect(chiamate).toHaveLength(2);
  });

  it('una schermata in più non rilegge il ruolo', async () => {
    collegato('luigi');
    const { chiamate } = rpc({ data: [luigi], error: null });
    const involucroCondiviso = involucro();
    const primo = await renderHook(() => useRuolo(), { wrapper: involucroCondiviso });
    await waitFor(() => expect(primo.result.current.stato).toBe('staff'));
    const secondo = await renderHook(() => useRuolo(), { wrapper: involucroCondiviso });
    expect(secondo.result.current.stato).toBe('staff');
    expect(chiamate).toHaveLength(1);
  });
});
