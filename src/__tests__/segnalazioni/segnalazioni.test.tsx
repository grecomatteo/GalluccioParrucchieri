import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ErroreApp } from '@/components/errore-app';
import { SegnalaProblema } from '@/components/segnala';
import {
  attesaTraUguali,
  codiceDi,
  dimenticaSegnalazioni,
  ricordaSchermata,
  schermataDa,
  segnala,
} from '@/lib/segnalazioni';
import { TempoScaduto } from '@/lib/tempo-massimo';

const richiesta = jest.fn();
beforeEach(() => {
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://api.prova';
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'pubblica';
  dimenticaSegnalazioni();
  richiesta.mockReset().mockResolvedValue({ ok: true });
  global.fetch = richiesta;
});
afterEach(() => {
  delete process.env.EXPO_PUBLIC_SUPABASE_URL;
  delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  jest.restoreAllMocks();
});

it.each([
  ['tempo_scaduto', new TempoScaduto()],
  ['tempo_scaduto', { message: 'TempoScaduto: Tempo massimo' }],
  ['rete', { message: 'TypeError: Network request failed' }],
  ['permesso_negato', { code: '42501', message: 'x' }],
  ['sessione', { code: 'PGRST301', message: 'JWT expired' }],
  ['server', { code: '57014', message: 'canceling statement' }],
  ['server', { code: 'PGRST202', message: 'Could not find' }],
  ['rifiuto_inatteso', { code: 'P0001', message: 'x' }],
  ['troppe_richieste', { status: 429 }],
  ['server', { status: 503 }],
  // Un guasto davanti al server, come lo consegna il client del database: solo il testo.
  ['server', { message: '<html><head><title>502 Bad Gateway</title>' }],
  ['server', { message: 'error code: 530' }],
  ['server', { message: 'no healthy upstream' }],
  [
    'server',
    { message: 'upstream connect error or disconnect/reset before headers. reset reason: x' },
  ],
  ['troppe_richieste', { message: 'error code: 1015' }],
  ['troppe_richieste', { message: 'API rate limit exceeded' }],
  ['risposta_illeggibile', new Error('appuntamenti illeggibili')],
  ['codice', new TypeError('undefined is not a function')],
  ['sconosciuto', undefined],
  ['sconosciuto', 'boh'],
])('riconosce %s', (atteso, errore) => {
  expect(codiceDi(errore)).toBe(atteso);
});

it('la schermata è la rotta, mai il valore', () => {
  expect(schermataDa(['(cliente)'])).toBe('/');
  expect(schermataDa(['lavori', '[id]'])).toBe('/lavori/[id]');
  expect(schermataDa(['(gestionale)', 'agenda', 'index'])).toBe('/agenda');
  expect(schermataDa(['accesso', 'verifica'])).toBe('/accesso/verifica');
  expect(schermataDa(['(gestionale)', 'salone', 'codice', 'nuovo'])).toBe('/salone/codice/nuovo');
  expect(schermataDa(['lavori', 'c0ffee'])).toBe('altra');
});

it('manda quattro parole e nient’altro, senza la sessione di chi è entrato', async () => {
  ricordaSchermata(['lavori', '[id]']);
  expect(await segnala('server')).toBe('arrivata');
  const [indirizzo, { headers, body }] = richiesta.mock.calls[0];
  expect(indirizzo).toBe('https://api.prova/rest/v1/rpc/registra_errore');
  expect(headers.Authorization).toBe('Bearer pubblica');
  expect(JSON.parse(body)).toEqual({
    codice: 'server',
    schermata: '/lavori/[id]',
    versione: expect.stringMatching(/^\d+\.\d+\.\d+$/),
    sistema: expect.stringMatching(/^(web|(ios|android) \d+)$/),
  });
});

it('lo stesso errore non riparte per dieci minuti; un altro sì', async () => {
  const adesso = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
  await segnala('server');
  expect(await segnala('server')).toBe('arrivata');
  expect(richiesta).toHaveBeenCalledTimes(1);
  await segnala('codice');
  expect(richiesta).toHaveBeenCalledTimes(2);
  adesso.mockReturnValue(1_000_000 + attesaTraUguali);
  await segnala('server');
  expect(richiesta).toHaveBeenCalledTimes(3);
});

it.each([
  ['non-partita', () => Promise.reject(new TypeError('Network request failed'))],
  ['rifiutata', () => Promise.resolve({ ok: false })],
])('%s: si può riprovare', async (esito, risposta) => {
  richiesta.mockImplementationOnce(risposta);
  expect(await segnala('server')).toBe(esito);
  expect(await segnala('server')).toBe('arrivata');
  expect(richiesta).toHaveBeenCalledTimes(2);
});

it('senza backend configurato non parte niente', async () => {
  delete process.env.EXPO_PUBLIC_SUPABASE_URL;
  expect(await segnala('server')).toBe('non-partita');
  expect(richiesta).not.toHaveBeenCalled();
});

it('niente parte da solo: solo al tocco, una volta', async () => {
  await render(<SegnalaProblema codice={() => 'server'} />);
  expect(richiesta).not.toHaveBeenCalled();
  const pulsante = screen.getByRole('button', { name: 'Segnala il problema' });
  await fireEvent.press(pulsante);
  expect(await screen.findByText(/Segnalato, grazie\. Abbiamo ricevuto solo/)).toBeOnTheScreen();
  expect(richiesta).toHaveBeenCalledTimes(1);
});

it.each([
  ['senza rete', () => Promise.reject(new TypeError('Network request failed')), /la connessione/],
  ['il server rifiuta', () => Promise.resolve({ ok: false }), /Riprova più tardi/],
])('%s: lo dice con la causa giusta e il pulsante resta', async (_nome, risposta, frase) => {
  richiesta.mockImplementation(risposta);
  await render(<SegnalaProblema codice={() => 'server'} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Segnala il problema' }));
  expect(await screen.findByText(frase)).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Segnala il problema' })).toBeOnTheScreen();
});

it('una schermata rotta: dice prima che cosa si manda, mai il testo dell’errore', async () => {
  await render(<ErroreApp retry={jest.fn()} />);
  expect(screen.getByText(/Ci manda solo il tipo di errore/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Segnala il problema' }));
  await waitFor(() => expect(richiesta).toHaveBeenCalledTimes(1));
  expect(JSON.parse(richiesta.mock.calls[0][1].body).codice).toBe('schermata_rotta');
});
