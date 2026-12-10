import { cambiaConsenso, esciDalDispositivo, salvaDatiPersonali } from '@/lib/profilo/azioni';
import type { ClientSupabase } from '@/lib/supabase';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';

describe('azioni del profilo', () => {
  it('salva i dati solo sul proprio profilo', async () => {
    const { client, chiamate } = clientFinto({ profili: { data: null, error: null } });
    const esito = await salvaDatiPersonali(client, 'u1', {
      nome: 'Marco',
      cognome: 'Rossi',
      dataNascita: null,
      telefono: null,
    });
    expect(esito).toEqual({ ok: true });
    expect(chiamate).toContainEqual({
      tabella: 'profili',
      metodo: 'update',
      argomenti: [{ nome: 'Marco', cognome: 'Rossi', data_nascita: null, telefono: null }],
    });
    expect(chiamate).toContainEqual({ tabella: 'profili', metodo: 'eq', argomenti: ['id', 'u1'] });
  });

  it('cambia solo il consenso: la data la scrive il database', async () => {
    const { client, chiamate } = clientFinto({ profili: { data: null, error: null } });
    await cambiaConsenso(client, 'u1', true);
    expect(chiamate).toContainEqual({
      tabella: 'profili',
      metodo: 'update',
      argomenti: [{ consenso_promozioni: true }],
    });
  });

  it('un rifiuto del database diventa una frase, senza dettagli tecnici', async () => {
    const { client } = clientFinto({
      profili: { data: null, error: { code: '23514', message: 'violates check constraint' } },
    });
    const esito = await cambiaConsenso(client, 'u1', false);
    expect(esito.ok).toBe(false);
    expect(esito.ok ? '' : esito.messaggio).not.toContain('constraint');
  });

  it('senza rete si esce comunque da questo dispositivo', async () => {
    const signOut = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValueOnce({ error: null });
    const client = { auth: { signOut } } as unknown as ClientSupabase;
    expect(await esciDalDispositivo(client)).toEqual({ ok: true });
    expect(signOut).toHaveBeenLastCalledWith({ scope: 'local' });
  });

  it('con il server raggiungibile chiude tutte le sessioni', async () => {
    const signOut = jest.fn().mockResolvedValue({ error: null });
    const client = { auth: { signOut } } as unknown as ClientSupabase;
    await esciDalDispositivo(client);
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledWith();
  });
});
