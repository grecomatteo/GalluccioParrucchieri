// Il codice dello sconto: lettura, QR che si legge davvero, rinnovi e scadenze.
import { focusManager, onlineManager } from '@tanstack/react-query';
import { act, renderHook, render, screen } from '@testing-library/react-native';
import jsQR from 'jsqr';
import { AccessibilityInfo } from 'react-native';

import { clientFinto, type Esito } from '@/aiuti-test/client-supabase-finto';
import { useAnnuncioCodice } from '@/components/carta/codice';
import { QrSconto } from '@/components/carta/qr';
import { tracciatoQr } from '@/components/qr';
import {
  codiceAGruppi,
  codiceLetteraPerLettera,
  leggiCodice,
  ogniQuantoRileggere,
  rinnoviMassimi,
  tempoPerApplicarlo,
  testoQr,
  useCodicePremio,
  type StatoCodice,
} from '@/lib/carta';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));

const minuto = 60_000;
/** Come risponde il database, con la sua ora: quella del telefono qui è un'altra. */
const oraServer = Date.parse('2026-12-09T17:30:00Z');
const risposta = (codice = 'ABCD2345', durata = 2 * minuto) => ({
  codice,
  adesso: new Date(oraServer).toISOString(),
  scade_il: new Date(oraServer + durata).toISOString(),
  premio_id: 'p1',
});

describe('leggere il codice', () => {
  it('la durata viene dalle due ore del server', () => {
    expect(leggiCodice(risposta())).toEqual({ codice: 'ABCD2345', durata: 2 * minuto });
  });

  it.each([
    ['niente', null],
    ['un codice corto', risposta('ABC')],
    ['una lettera che non usiamo', risposta('ABCD234O')],
    ['già scaduto', risposta('ABCD2345', 0)],
    ['una durata assurda', risposta('ABCD2345', 24 * 60 * minuto)],
    ['una data rotta', { ...risposta(), scade_il: 'domani' }],
    ['senza ora del server', { ...risposta(), adesso: undefined }],
  ])('rifiuta %s', (_, json) => expect(leggiCodice(json)).toBeNull());

  it('a gruppi di quattro da vedere, lettera per lettera da ascoltare', () => {
    expect(codiceAGruppi('ABCD2345')).toBe('ABCD 2345');
    expect(codiceLetteraPerLettera('ABCD2345')).toBe('Codice: A, B, C, D, 2, 3, 4, 5');
  });
});

/** Ridisegna il tracciato in pixel e lo dà a un lettore vero. */
function decodifica(testo: string, scala = 4): string | undefined {
  const { modulo, quanti } = tracciatoQr(testo);
  const lato = quanti * scala;
  const pixel = new Uint8ClampedArray(lato * lato * 4).fill(255);
  for (const [, x, y, largo] of modulo.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let py = Number(y) * scala; py < (Number(y) + 1) * scala; py++) {
      for (let px = Number(x) * scala; px < (Number(x) + Number(largo)) * scala; px++) {
        pixel.fill(0, (py * lato + px) * 4, (py * lato + px) * 4 + 3);
      }
    }
  }
  return jsQR(pixel, lato, lato)?.data;
}

describe('il QR', () => {
  it.each(['ABCD2345', '22222222', 'ZZZZZZZZ', 'H7KQ9XWN'])('letto dà il codice %s', (codice) => {
    expect(decodifica(testoQr(codice))).toBe(`galluccio:${codice}`);
  });

  it('ha un nome per lo screen reader e il lato chiesto', async () => {
    await render(<QrSconto codice="ABCD2345" lato={132} />);
    const qr = screen.getByRole('image', { name: /^QR dello sconto/ });
    expect(qr).toHaveStyle({ width: 132, height: 132, backgroundColor: '#FFFFFF' });
  });
});

describe('quando si chiede', () => {
  let risposte: (Esito | Promise<Esito>)[];
  let chieste: number;
  const rileggi = jest.fn(() => Promise.resolve());
  const ok = (json: unknown): Esito => ({ data: json, error: null });
  const errore = (error: object): Esito => ({ data: null, error });
  const senzaRete = errore({ message: 'TypeError: Network request failed' });

  beforeEach(() => {
    jest.useFakeTimers();
    risposte = [];
    chieste = 0;
    rileggi.mockClear();
    const { client } = clientFinto({});
    client.rpc = ((nome: string) => {
      expect(nome).toBe('mio_codice_premio');
      chieste += 1;
      return Promise.resolve(risposte.shift() ?? ok(risposta()));
    }) as never;
    jest.mocked(supabase).mockReturnValue(client);
  });
  afterEach(async () => {
    await act(async () => {
      focusManager.setFocused(undefined);
      onlineManager.setOnline(true);
    });
    jest.useRealTimers();
  });

  const passa = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
  async function apri(premio: string | null = 'p1') {
    const vista = await renderHook(
      ({ premio }: { premio: string | null }) => useCodicePremio(premio, rileggi),
      { initialProps: { premio } },
    );
    await passa(0);
    return vista;
  }

  it('non con la carta sul fronte; girandola sì, e a ogni giro di nuovo', async () => {
    const { result, rerender } = await apri(null);
    expect(chieste).toBe(0);
    await rerender({ premio: 'p1' });
    await passa(0);
    expect(result.current.stato).toMatchObject({ tipo: 'pronto', codice: 'ABCD2345' });
    await rerender({ premio: null });
    expect(result.current.stato.tipo).toBe('attesa');
    await passa(10 * minuto);
    expect(chieste).toBe(1);
    risposte = [ok(risposta('WXYZ6789'))];
    await rerender({ premio: 'p1' });
    await passa(0);
    expect(result.current.stato).toMatchObject({ codice: 'WXYZ6789' });
  });

  it.each([
    ['avanti di un giorno', 24 * 60 * minuto],
    ['indietro di un giorno', -24 * 60 * minuto],
  ])('con il telefono %s dura lo stesso due minuti', async (_, scarto) => {
    jest.setSystemTime(oraServer + scarto);
    await apri();
    await passa(2 * minuto - 1000);
    expect(chieste).toBe(1);
    await passa(1000);
    expect(chieste).toBe(2);
  });

  it('con la risposta lenta il tempo si conta da quando è partita la richiesta', async () => {
    const lenta = Promise.withResolvers<Esito>();
    risposte = [lenta.promise];
    await apri();
    await passa(5000);
    lenta.resolve(ok(risposta()));
    await passa(0);
    await passa(2 * minuto - 5000);
    expect(chieste).toBe(2);
  });

  it('dopo cinque rinnovi si ferma; "Mostra di nuovo" riparte', async () => {
    const { result } = await apri();
    for (let i = 0; i < rinnoviMassimi; i++) await passa(2 * minuto);
    expect(chieste).toBe(1 + rinnoviMassimi);
    expect(result.current.stato.tipo).toBe('pronto');
    await passa(2 * minuto);
    expect(result.current.stato.tipo).toBe('fermo');
    rileggi.mockClear();
    await passa(30 * minuto);
    expect(chieste).toBe(1 + rinnoviMassimi);
    // Un codice letto all'ultimo secondo si applica entro cinque minuti: fin lì si guarda la carta.
    expect(rileggi.mock.calls.length).toBeLessThanOrEqual(tempoPerApplicarlo / ogniQuantoRileggere);
    expect(rileggi.mock.calls.length).toBeGreaterThan(70);
    await act(async () => result.current.riprova());
    await passa(0);
    expect(result.current.stato.tipo).toBe('pronto');
    await passa(2 * minuto);
    expect(chieste).toBe(3 + rinnoviMassimi);
  });

  it('nello sfondo allo scadere non chiede niente; al ritorno sì', async () => {
    const { result } = await apri();
    await act(async () => focusManager.setFocused(false));
    rileggi.mockClear();
    await passa(5 * minuto);
    expect(chieste).toBe(1);
    expect(rileggi).not.toHaveBeenCalled();
    await act(async () => focusManager.setFocused(true));
    await passa(0);
    expect(chieste).toBe(2);
    expect(result.current.stato.tipo).toBe('pronto');
  });

  it('uno sguardo alle notifiche non cambia un codice ancora buono', async () => {
    await apri();
    await act(async () => focusManager.setFocused(false));
    await passa(20_000);
    await act(async () => focusManager.setFocused(true));
    await passa(0);
    expect(chieste).toBe(1);
  });

  it('con il codice in vista rilegge la carta ogni 4 secondi, girata via no', async () => {
    const { rerender } = await apri();
    await passa(3 * ogniQuantoRileggere);
    expect(rileggi).toHaveBeenCalledTimes(3);
    await rerender({ premio: null });
    await passa(minuto);
    expect(rileggi).toHaveBeenCalledTimes(3);
  });

  it('senza rete lo dice; tornata la rete riprova da solo', async () => {
    risposte = [senzaRete];
    await act(async () => onlineManager.setOnline(false));
    const { result } = await apri();
    expect(result.current.stato).toEqual({ tipo: 'errore', rete: true });
    await act(async () => onlineManager.setOnline(true));
    await passa(0);
    expect(result.current.stato.tipo).toBe('pronto');
  });

  it('un codice buono resta anche se la rete cade', async () => {
    const { result } = await apri();
    await act(async () => onlineManager.setOnline(false));
    await act(async () => onlineManager.setOnline(true));
    await passa(0);
    expect(result.current.stato.tipo).toBe('pronto');
    expect(chieste).toBe(1);
  });

  it('un errore del server o una risposta rovinata non sono "senza rete"', async () => {
    risposte = [ok({ codice: 'x' }), errore({ code: 'XX000', message: 'boom' })];
    const { result } = await apri();
    expect(result.current.stato).toEqual({ tipo: 'errore', rete: false });
    await act(async () => result.current.riprova());
    await passa(0);
    expect(result.current.stato).toEqual({ tipo: 'errore', rete: false });
  });

  it('se lo sconto non c’è più rilegge la carta', async () => {
    risposte = [errore({ code: 'P0001', hint: 'premio_non_pronto', message: 'no' })];
    await apri();
    expect(rileggi).toHaveBeenCalledTimes(1);
  });

  it('girata due volte in fretta: una richiesta sola, e il suo codice', async () => {
    const lenta = Promise.withResolvers<Esito>();
    risposte = [lenta.promise];
    const { result, rerender } = await apri();
    await rerender({ premio: null });
    await rerender({ premio: 'p1' });
    await passa(0);
    expect(chieste).toBe(1);
    lenta.resolve(ok(risposta('WXYZ6789')));
    await passa(0);
    expect(result.current.stato).toMatchObject({ codice: 'WXYZ6789' });
  });

  it('se quella in arrivo fallisce, chi ha rigirato la carta ne fa una sua', async () => {
    const lenta = Promise.withResolvers<Esito>();
    risposte = [lenta.promise];
    const { result, rerender } = await apri();
    await rerender({ premio: null });
    await rerender({ premio: 'p1' });
    lenta.resolve(senzaRete);
    await passa(0);
    expect(chieste).toBe(2);
    expect(result.current.stato.tipo).toBe('pronto');
  });

  it('con un altro sconto il codice di prima si butta e se ne chiede uno', async () => {
    const lenta = Promise.withResolvers<Esito>();
    risposte = [lenta.promise, ok(risposta('WXYZ6789'))];
    const { result, rerender } = await apri('p1');
    await rerender({ premio: 'p2' });
    await passa(0);
    lenta.resolve(ok(risposta()));
    await passa(0);
    expect(chieste).toBe(2);
    expect(result.current.stato).toMatchObject({ codice: 'WXYZ6789' });
  });

  it('se si corregge l’ora del telefono a codice aperto, al ritorno se ne prende uno nuovo', async () => {
    jest.setSystemTime(oraServer + 24 * 60 * minuto);
    await apri();
    await act(async () => focusManager.setFocused(false));
    jest.setSystemTime(oraServer);
    await act(async () => focusManager.setFocused(true));
    await passa(0);
    expect(chieste).toBe(2);
  });

  it('una risposta arrivata dopo aver rigirato la carta si butta', async () => {
    const lenta = Promise.withResolvers<Esito>();
    risposte = [lenta.promise];
    const { result, rerender } = await apri();
    await rerender({ premio: null });
    lenta.resolve(ok(risposta()));
    await passa(0);
    expect(result.current.stato.tipo).toBe('attesa');
  });
});

it('lo screen reader sente ogni codice una volta, e perché non c’è più', async () => {
  const annuncia = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockReturnValue();
  const pronto = (codice: string): StatoCodice => ({
    tipo: 'pronto',
    codice,
    durata: minuto,
    scadeIl: 0,
  });
  const { rerender } = await renderHook(
    ({ stato }: { stato: StatoCodice | null }) => useAnnuncioCodice(stato),
    { initialProps: { stato: pronto('ABCD2345') as StatoCodice | null } },
  );
  // Un rinnovo che ridà lo stesso codice.
  await rerender({ stato: { tipo: 'attesa' } });
  await rerender({ stato: pronto('ABCD2345') });
  expect(annuncia).toHaveBeenCalledTimes(1);
  await rerender({ stato: { tipo: 'errore', rete: true } });
  expect(annuncia).toHaveBeenLastCalledWith('Serve la rete per mostrare il codice.');
  await rerender({ stato: null });
  await rerender({ stato: pronto('ABCD2345') });
  expect(annuncia).toHaveBeenLastCalledWith('Codice: A, B, C, D, 2, 3, 4, 5');
  expect(annuncia).toHaveBeenCalledTimes(3);
  annuncia.mockRestore();
});
