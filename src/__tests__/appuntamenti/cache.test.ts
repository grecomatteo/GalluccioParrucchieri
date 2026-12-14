import { QueryClient } from '@tanstack/react-query';

import {
  appuntamentoAppenaFatto,
  ricordaAppenaPrenotato,
  type Appuntamento,
} from '@/lib/appuntamenti';

jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));

const chiave = ['appuntamenti', 'miei', 'u1'];
const nuovo: Appuntamento = {
  id: 'nuovo',
  inizio: new Date('2026-12-10T16:30:00Z'),
  fine: new Date('2026-12-10T17:10:00Z'),
  stato: 'prenotato',
  motivo: null,
  spostato: false,
  sostituisceId: null,
  prezzoCentesimi: 2200,
  servizio: { id: 's', nome: 'Sfumatura', attivo: true },
  barbiere: { id: 'b', nome: 'Luigi', attivo: true },
  modificabileFino: new Date('2026-12-10T13:30:00Z'),
};

describe('ricordaAppenaPrenotato', () => {
  it('aggiunge il nuovo appuntamento alla cache e la lascia da rileggere', () => {
    const client = new QueryClient();
    const vecchio = { ...nuovo, id: 'vecchio' };
    client.setQueryData(chiave, [vecchio]);
    ricordaAppenaPrenotato(client, 'u1', nuovo);
    expect(client.getQueryData<Appuntamento[]>(chiave)?.map((a) => a.id)).toEqual([
      'vecchio',
      'nuovo',
    ]);
    expect(client.getQueryState(chiave)?.isInvalidated).toBe(true);
    client.clear();
  });

  it('non lo mette due volte se la rilettura lo ha già portato', () => {
    const client = new QueryClient();
    client.setQueryData(chiave, [nuovo]);
    ricordaAppenaPrenotato(client, 'u1', { ...nuovo, prezzoCentesimi: 2400 });
    expect(client.getQueryData<Appuntamento[]>(chiave)).toHaveLength(1);
    client.clear();
  });

  it('senza cache non crea un elenco con il solo nuovo: lo legge il server', () => {
    const client = new QueryClient();
    ricordaAppenaPrenotato(client, 'u1', nuovo);
    expect(client.getQueryData(chiave)).toBeUndefined();
    client.clear();
  });

  it('la card della Home mostra subito il nuovo, se viene prima di quello che aveva', () => {
    const client = new QueryClient();
    const prossimo = ['appuntamenti', 'prossimo', 'u1'];
    client.setQueryData(chiave, []);
    client.setQueryData(prossimo, null);
    ricordaAppenaPrenotato(client, 'u1', nuovo);
    expect(client.getQueryData<{ id: string; servizio: string }>(prossimo)).toMatchObject({
      id: 'nuovo',
      servizio: 'Sfumatura',
      barbiere: 'Luigi',
    });
    expect(client.getQueryState(prossimo)?.isInvalidated).toBe(true);
    // Uno che viene prima resta quello della card.
    const prima = { id: 'prima', inizio: new Date('2026-12-09T10:00:00Z') };
    client.setQueryData(prossimo, prima);
    ricordaAppenaPrenotato(client, 'u1', nuovo);
    expect(client.getQueryData(prossimo)).toEqual(prima);
    client.clear();
  });

  it('senza cache della Home non la crea', () => {
    const client = new QueryClient();
    client.setQueryData(chiave, []);
    ricordaAppenaPrenotato(client, 'u1', nuovo);
    expect(client.getQueryData(['appuntamenti', 'prossimo', 'u1'])).toBeUndefined();
    client.clear();
  });
});

describe('appuntamentoAppenaFatto', () => {
  const dati = {
    servizio: { id: 's', nome: 'Taglio', durataMinuti: 30, prezzoCentesimi: 1800 },
    nomiBarbieri: new Map([['lento', 'Lento']]),
    oreLimite: null,
  };
  const fatto = {
    id: 'n',
    barbiere: 'lento',
    inizio: new Date('2026-12-10T09:00:00Z'),
    sostituisceId: null,
  };

  it('la fine con la durata del barbiere assegnato (0040), anche per il calendario', () => {
    const a = appuntamentoAppenaFatto({ ...dati, durate: new Map([['lento', 45]]) }, fatto);
    expect(a.fine.toISOString()).toBe('2026-12-10T09:45:00.000Z');
  });

  it('senza la durata del barbiere, quella del servizio', () => {
    expect(appuntamentoAppenaFatto(dati, fatto).fine.toISOString()).toBe(
      '2026-12-10T09:30:00.000Z',
    );
  });
});
