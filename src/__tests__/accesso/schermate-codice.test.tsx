// Le schermate del codice dello staff: scriverlo, collegare un telefono, l'elenco dei telefoni.
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import type { ReactElement } from 'react';

import PaginaCodice from '@/app/(gestionale)/salone/codice/index';
import CollegaTelefono from '@/app/(gestionale)/salone/codice/nuovo';
import Verifica from '@/app/accesso/verifica';
import {
  leggiTelefoni,
  preparaTelefono,
  rinnovaSessione,
  superaCodice,
  togliTelefono,
} from '@/lib/accesso/secondo-fattore';
import { creaClientDati } from '@/lib/dati/client';
import { esciDalDispositivo } from '@/lib/profilo/azioni';
import { useRuolo } from '@/lib/ruolo';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  Stack: { Screen: () => null },
  Redirect: ({ href }: { href: string }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text>{`deviato a ${href}`}</Text>;
  },
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
const mockEsciDallAccesso = jest.fn(async () => undefined);
jest.mock('@/lib/navigazione/dopo-accesso', () => ({
  useEsciDallAccesso: () => mockEsciDallAccesso,
}));
jest.mock('@/lib/ruolo/guardie', () => ({
  SessioneFinita: () => {
    const { Text } = jest.requireActual('react-native');
    return <Text>sessione finita</Text>;
  },
}));
jest.mock('@/lib/ruolo', () => ({ ...jest.requireActual('@/lib/ruolo'), useRuolo: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn(() => ({})) }));
jest.mock('@/lib/salone', () => ({ useSalone: () => ({ data: { fuso: 'Europe/Rome' } }) }));
jest.mock('@/lib/profilo/azioni', () => ({ esciDalDispositivo: jest.fn(async () => undefined) }));
let mockSessione: unknown = null;
const mockAscolti = new Set<() => void>();
jest.mock('@/lib/sessione', () => ({
  useSessione: () => {
    const { useReducer, useEffect } = jest.requireActual('react');
    const [, ridisegna] = useReducer((n: number) => n + 1, 0);
    useEffect(() => {
      mockAscolti.add(ridisegna);
      return () => mockAscolti.delete(ridisegna);
    }, []);
    return { sessione: mockSessione, caricamento: false, configurato: true };
  },
}));
jest.mock('@/lib/accesso/secondo-fattore', () => ({
  ...jest.requireActual('@/lib/accesso/secondo-fattore'),
  superaCodice: jest.fn(),
  preparaTelefono: jest.fn(),
  togliTelefono: jest.fn(),
  leggiTelefoni: jest.fn(),
  rinnovaSessione: jest.fn(),
}));

const gettone = (aal: string) =>
  `t.${Buffer.from(JSON.stringify({ aal })).toString('base64url')}.f`;
const fattore = (n: number) => ({
  id: `f${n}`,
  friendly_name: ['', 'Telefono principale', 'Secondo telefono'][n],
  factor_type: 'totp',
  status: 'verified',
  created_at: `2027-01-0${n}T10:00:00Z`,
});
function entrato(aal: string, quanti: number) {
  const factors = [fattore(1), fattore(2)].slice(0, quanti);
  mockSessione = { access_token: gettone(aal), user: { id: 'u1', factors } };
}
const stato = (s: string) => jest.mocked(useRuolo).mockReturnValue({ stato: s } as never);
const sbagliato = {
  ok: false as const,
  codice: 'mfa_verification_failed',
  messaggio: 'Il codice non è giusto.',
};
const pronto = { ok: true as const, id: 'f9', segreto: 'ABCDEFGH23', indirizzo: 'otpauth://x' };

let clienti: ReturnType<typeof creaClientDati>[] = [];
afterEach(() => {
  clienti.forEach((c) => c.clear());
  clienti = [];
});
async function apri(pagina: ReactElement) {
  const client = creaClientDati();
  clienti.push(client);
  client.setDefaultOptions({ queries: { retry: false } });
  await render(<QueryClientProvider client={client}>{pagina}</QueryClientProvider>);
  // La sessione vera sta in un contesto: chi la usa si ridisegna quando cambia.
  return { rileggi: () => act(async () => mockAscolti.forEach((ridisegna) => ridisegna())) };
}
const scrivi = (codice: string) =>
  fireEvent.changeText(screen.getByLabelText('Codice di 6 cifre'), codice);

beforeEach(() => {
  jest.clearAllMocks();
  entrato('aal1', 1);
  stato('codice');
  jest.mocked(superaCodice).mockResolvedValue({ ok: true });
  jest.mocked(preparaTelefono).mockResolvedValue(pronto);
  jest.mocked(togliTelefono).mockResolvedValue({ ok: true });
});

describe('il codice all’accesso', () => {
  it('a sei cifre parte da solo, una volta, ed entra', async () => {
    await apri(<Verifica />);
    await scrivi('123456');
    await waitFor(() => expect(mockEsciDallAccesso).toHaveBeenCalledTimes(1));
    expect(jest.mocked(superaCodice).mock.calls).toEqual([['f1', '123456']]);
  });

  it('appena la sessione cambia la schermata resta la stessa, e si va avanti una volta sola', async () => {
    let finisci: () => void = () => undefined;
    mockEsciDallAccesso.mockReturnValueOnce(
      new Promise<undefined>((ok) => (finisci = () => ok(undefined))),
    );
    const { rileggi } = await apri(<Verifica />);
    await scrivi('123456');
    entrato('aal2', 1);
    stato('staff');
    await rileggi();
    expect(screen.getByText('Il tuo codice.')).toBeOnTheScreen();
    expect(mockEsciDallAccesso).toHaveBeenCalledTimes(1);
    await act(async () => finisci());
  });

  it('sbagliato: caselle vuote e si riprova; al secondo parla dell’ora del telefono', async () => {
    jest.mocked(superaCodice).mockResolvedValue(sbagliato);
    await apri(<Verifica />);
    await scrivi('111111');
    expect(await screen.findByText('Il codice non è giusto.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Codice di 6 cifre')).toHaveDisplayValue('');
    await scrivi('222222');
    expect(await screen.findByText(/data e ora del telefono siano automatiche/)).toBeOnTheScreen();
    expect(mockEsciDallAccesso).not.toHaveBeenCalled();
  });

  it('senza rete il codice resta scritto', async () => {
    jest.mocked(superaCodice).mockResolvedValue({ ok: false, messaggio: 'Rete.', rete: true });
    await apri(<Verifica />);
    await scrivi('123456');
    expect(await screen.findByText('Rete.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Codice di 6 cifre')).toHaveDisplayValue('123456');
  });

  it('con due telefoni si dice da quale, senza provarli tutti', async () => {
    entrato('aal1', 2);
    await apri(<Verifica />);
    expect(screen.getByTestId('telefono-f1')).toBeChecked();
    await fireEvent.press(screen.getByTestId('telefono-f2'));
    await scrivi('123456');
    expect(jest.mocked(superaCodice).mock.calls).toEqual([['f2', '123456']]);
  });

  it('telefono perso: cosa fare; e si può uscire', async () => {
    await apri(<Verifica />);
    await fireEvent.press(screen.getByRole('button', { name: 'Ho perso il telefono' }));
    expect(screen.getByText(/chiedi al proprietario/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Ho capito' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Esci' }));
    expect(esciDalDispositivo).toHaveBeenCalledTimes(1);
  });

  it('la sessione finisce mentre si scrive: all’accesso, con il motivo', async () => {
    const { rileggi } = await apri(<Verifica />);
    mockSessione = null;
    stato('visitatore');
    await rileggi();
    expect(screen.getByText('sessione finita')).toBeOnTheScreen();
  });

  it.each([
    ['visitatore', 'deviato a /accesso'],
    ['staff', 'deviato a /'],
    ['cliente', 'deviato a /'],
  ])('aperta a mano da un %s: %s', async (chi, dove) => {
    stato(chi);
    await apri(<Verifica />);
    expect(screen.getByText(dove)).toBeOnTheScreen();
  });

  it('il telefono usato per entrare tolto altrove: prima si rinnova la sessione', async () => {
    entrato('aal2', 1);
    let finisci: () => void = () => undefined;
    jest.mocked(rinnovaSessione).mockReturnValue(new Promise<void>((ok) => (finisci = ok)));
    const { rileggi } = await apri(<Verifica />);
    expect(screen.getByTestId('attesa-codice')).toBeTruthy();
    mockSessione = {
      access_token: gettone('aal1'),
      user: { id: 'u1', factors: [fattore(2)] },
    };
    await act(async () => finisci());
    await rileggi();
    await scrivi('123456');
    await waitFor(() => expect(mockEsciDallAccesso).toHaveBeenCalledTimes(1));
    expect(rinnovaSessione).toHaveBeenCalledTimes(1);
    expect(jest.mocked(superaCodice).mock.calls).toEqual([['f2', '123456']]);
  });

  it('mentre si legge il ruolo c’è la sagoma', async () => {
    stato('attesa');
    await apri(<Verifica />);
    expect(screen.getByTestId('attesa-codice')).toBeOnTheScreen();
  });
});

describe('collegare il telefono', () => {
  beforeEach(() => entrato('aal1', 0));
  const collega = async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'Collega il telefono' }));
    await screen.findByText('Collega l’app.');
  };

  it('dal telefono: apre l’app dei codici, la chiave si copia nascosta, il QR a richiesta', async () => {
    const apriLink = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('nessuna app'));
    await apri(<Verifica />);
    await collega();
    expect(screen.getByTestId('chiave-codice')).toHaveTextContent('ABCD EFGH 23');
    expect(screen.queryByTestId('qr-codice')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Apri l’app dei codici' }));
    expect(apriLink).toHaveBeenCalledWith('otpauth://x');
    expect(await screen.findByText(/Non si è aperta nessuna app/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Copia la chiave' }));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('ABCDEFGH23', {
      android: { isSensitive: true },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Mostra il QR' }));
    expect(screen.getByTestId('qr-codice')).toBeOnTheScreen();
  });

  it('il primo codice giusto collega ed entra, senza passare dalla richiesta', async () => {
    const { rileggi } = await apri(<Verifica />);
    await collega();
    await scrivi('123456');
    expect(superaCodice).toHaveBeenCalledWith('f9', '123456');
    entrato('aal2', 1);
    await rileggi();
    expect(screen.queryByText('Il tuo codice.')).toBeNull();
    await waitFor(() => expect(mockEsciDallAccesso).toHaveBeenCalled());
  });

  it('collegato intanto da un altro dispositivo: si passa a chiedere il codice', async () => {
    const { rileggi } = await apri(<Verifica />);
    entrato('aal1', 1);
    await rileggi();
    expect(screen.getByText('Il tuo codice.')).toBeOnTheScreen();
  });

  it('non si riesce a cominciare: lo dice e si riprova', async () => {
    jest.mocked(preparaTelefono).mockResolvedValueOnce({ ok: false, messaggio: 'Rete.' });
    await apri(<Verifica />);
    await fireEvent.press(screen.getByRole('button', { name: 'Collega il telefono' }));
    expect(await screen.findByText('Rete.')).toBeOnTheScreen();
    await collega();
  });

  it('collegamento scaduto a metà: si ricomincia da capo', async () => {
    jest
      .mocked(superaCodice)
      .mockResolvedValue({ ok: false, codice: 'mfa_factor_not_found', messaggio: 'Ricomincia.' });
    await apri(<Verifica />);
    await collega();
    await scrivi('123456');
    expect(await screen.findByText('Ricomincia.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Collega il telefono' })).toBeOnTheScreen();
  });

  it('due sbagliati di fila: parla anche delle voci doppie nell’app', async () => {
    jest.mocked(superaCodice).mockResolvedValue(sbagliato);
    await apri(<Verifica />);
    await collega();
    await scrivi('111111');
    await screen.findByText('Il codice non è giusto.');
    await scrivi('222222');
    expect(await screen.findByText(/usa l’ultima che hai aggiunto/)).toBeOnTheScreen();
  });
});

describe('i telefoni, dal gestionale', () => {
  const telefono = (n: number) => ({
    id: `f${n}`,
    nome: fattore(n).friendly_name!,
    dal: fattore(n).created_at,
  });
  beforeEach(() => entrato('aal2', 1));

  it('uno solo: consiglia il secondo e non si toglie', async () => {
    jest.mocked(leggiTelefoni).mockResolvedValue([telefono(1)]);
    await apri(<PaginaCodice />);
    expect(await screen.findByText('Collegato dal 1° gennaio 2027')).toBeOnTheScreen();
    expect(screen.getByText(/Collega anche un secondo telefono/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Telefono principale/ })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Collega un altro telefono' }));
    expect(router.push).toHaveBeenCalledWith('/salone/codice/nuovo');
  });

  it('due: uno si toglie, dopo una conferma e una volta sola', async () => {
    jest.mocked(leggiTelefoni).mockResolvedValue([telefono(1), telefono(2)]);
    await apri(<PaginaCodice />);
    await fireEvent.press(await screen.findByTestId('telefono-f2'));
    expect(togliTelefono).not.toHaveBeenCalled();
    const si = screen.getByRole('button', { name: 'Sì, togli il telefono' });
    await fireEvent.press(si);
    await fireEvent.press(si);
    await waitFor(() => expect(leggiTelefoni).toHaveBeenCalledTimes(2));
    expect(jest.mocked(togliTelefono).mock.calls).toEqual([['f2']]);
  });

  it('nessuno: dice cosa si rischia e lo fa attivare; se non si legge, Riprova', async () => {
    jest.mocked(leggiTelefoni).mockRejectedValueOnce(new Error('rete')).mockResolvedValue([]);
    await apri(<PaginaCodice />);
    await fireEvent.press(await screen.findByRole('button', { name: /Riprova/ }));
    expect(await screen.findByRole('button', { name: 'Attiva il codice' })).toBeOnTheScreen();
    expect(screen.getByText(/Non è attivo/)).toBeOnTheScreen();
  });

  it('collegarne un altro: il QR subito, poi si torna all’elenco', async () => {
    jest.mocked(leggiTelefoni).mockResolvedValue([telefono(1), telefono(2)]);
    await apri(<CollegaTelefono />);
    expect(screen.getByText('Un altro telefono.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Collega il telefono' }));
    expect(await screen.findByTestId('qr-codice')).toBeOnTheScreen();
    await scrivi('123456');
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
  });
});
