import { AuthRetryableFetchError } from '@supabase/supabase-js';

import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import {
  cambiaConsenso,
  esciDalDispositivo,
  profiloNonTrovato,
  salvaDatiPersonali,
} from '@/lib/profilo/azioni';
import { consumaUscitaVoluta } from '@/lib/accesso/uscita';
import { togliTelefono } from '@/lib/notifiche/telefono';
import type { ClientSupabase } from '@/lib/supabase';

jest.mock('@/lib/notifiche/telefono', () => ({
  togliTelefono: jest.fn(async () => undefined),
  registraTelefono: jest.fn(async () => 'registrato'),
}));

const dati = { nome: 'Marco', cognome: 'Rossi', dataNascita: null, telefono: null };

describe('salvataggio dei dati personali', () => {
  it('salva solo sul proprio profilo e chiede indietro la riga toccata', async () => {
    const { client, chiamate } = clientFinto({ profili: { data: [{ id: 'u1' }], error: null } });
    expect(await salvaDatiPersonali(client, 'u1', dati)).toEqual({ ok: true });
    expect(chiamate).toContainEqual({
      tabella: 'profili',
      metodo: 'update',
      argomenti: [{ nome: 'Marco', cognome: 'Rossi', data_nascita: null, telefono: null }],
    });
    expect(chiamate).toContainEqual({ tabella: 'profili', metodo: 'eq', argomenti: ['id', 'u1'] });
    expect(chiamate).toContainEqual({ tabella: 'profili', metodo: 'select', argomenti: ['id'] });
  });

  it('nessuna riga aggiornata non è un successo (profilo assente o account eliminato)', async () => {
    const { client } = clientFinto({ profili: { data: [], error: null } });
    expect(await salvaDatiPersonali(client, 'u1', dati)).toEqual({
      ok: false,
      messaggio: profiloNonTrovato,
    });
  });

  it('un rifiuto del database diventa una frase, senza dettagli tecnici', async () => {
    const { client } = clientFinto({
      profili: { data: null, error: { code: '23514', message: 'violates check constraint' } },
    });
    const esito = await salvaDatiPersonali(client, 'u1', dati);
    expect(esito.ok).toBe(false);
    expect(esito.ok ? '' : esito.messaggio).not.toContain('constraint');
  });
});

describe('consenso a offerte e sorprese', () => {
  it('cambia solo il consenso e restituisce il valore e la data scritti dal database', async () => {
    const { client, chiamate } = clientFinto({
      profili: {
        data: [{ consenso_promozioni: true, consenso_promozioni_il: '2026-12-10T10:00:00Z' }],
        error: null,
      },
    });
    expect(await cambiaConsenso(client, 'u1', true)).toEqual({
      ok: true,
      consensoPromozioni: true,
      consensoPromozioniIl: '2026-12-10T10:00:00Z',
    });
    expect(chiamate).toContainEqual({
      tabella: 'profili',
      metodo: 'update',
      argomenti: [{ consenso_promozioni: true }],
    });
  });

  it('nessuna riga aggiornata non è un consenso salvato', async () => {
    const { client } = clientFinto({ profili: { data: [], error: null } });
    expect(await cambiaConsenso(client, 'u1', true)).toEqual({
      ok: false,
      messaggio: profiloNonTrovato,
    });
  });

  it('senza rete lo dice', async () => {
    const { client } = clientFinto({
      profili: () => {
        throw new TypeError('Network request failed');
      },
    });
    const esito = await cambiaConsenso(client, 'u1', false);
    expect(esito.ok).toBe(false);
  });
});

describe('uscita', () => {
  function clientAuth(
    signOut: jest.Mock,
    sessioneRimasta: unknown = null,
  ): ClientSupabase & { auth: { signOut: jest.Mock } } {
    return {
      auth: {
        signOut,
        getSession: jest.fn(async () => ({ data: { session: sessioneRimasta }, error: null })),
      },
    } as never;
  }

  it('prima di chiudere la sessione toglie il telefono dalle notifiche', async () => {
    const ordine: string[] = [];
    jest.mocked(togliTelefono).mockImplementationOnce(async () => {
      ordine.push('telefono');
    });
    const signOut = jest.fn(async () => {
      ordine.push('sessione');
      return { error: null };
    });
    expect(await esciDalDispositivo(clientAuth(signOut))).toEqual({ ok: true });
    expect(ordine).toEqual(['telefono', 'sessione']);
  });

  it('con il server raggiungibile chiude tutte le sessioni', async () => {
    const signOut = jest.fn().mockResolvedValue({ error: null });
    expect(await esciDalDispositivo(clientAuth(signOut))).toEqual({ ok: true });
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledWith();
    expect(consumaUscitaVoluta()).toBe(true);
  });

  it('senza rete (supabase-js restituisce l’errore, non lo lancia) esce da questo dispositivo', async () => {
    const errore = new AuthRetryableFetchError('Failed to fetch', 0);
    const signOut = jest.fn().mockResolvedValue({ error: errore });
    expect(await esciDalDispositivo(clientAuth(signOut))).toEqual({ ok: true });
    expect(signOut).toHaveBeenLastCalledWith({ scope: 'local' });
  });

  it('anche se la chiamata lancia un’eccezione', async () => {
    const signOut = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockRejectedValueOnce(new TypeError('Network request failed'));
    expect(await esciDalDispositivo(clientAuth(signOut))).toEqual({ ok: true });
  });

  it('con la rete appesa non aspetta oltre il tempo massimo', async () => {
    jest.useFakeTimers();
    try {
      const signOut = jest
        .fn()
        .mockReturnValueOnce(new Promise(() => {}))
        .mockResolvedValueOnce({ error: null });
      const esito = esciDalDispositivo(clientAuth(signOut), 5000);
      await jest.advanceTimersByTimeAsync(5000);
      expect(await esito).toEqual({ ok: true });
      expect(signOut).toHaveBeenLastCalledWith({ scope: 'local' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('se la sessione resta sul dispositivo lo dice', async () => {
    const signOut = jest.fn().mockResolvedValue({ error: new Error('storage') });
    const esito = await esciDalDispositivo(clientAuth(signOut, { access_token: 'x' }));
    expect(esito.ok).toBe(false);
    // È rimasto dentro: se la sessione scade più tardi, non è lui che è uscito.
    expect(consumaUscitaVoluta()).toBe(false);
  });
});
