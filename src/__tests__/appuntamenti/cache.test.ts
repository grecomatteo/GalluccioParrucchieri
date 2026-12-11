import { QueryClient } from '@tanstack/react-query';

import { ricordaAppenaPrenotato, type Appuntamento } from '@/lib/appuntamenti';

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
});
