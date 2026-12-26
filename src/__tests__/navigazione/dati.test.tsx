import { focusManager, onlineManager, QueryObserver, useQuery } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react-native';
import { act, useSyncExternalStore } from 'react';
import { AppState, Platform, Text } from 'react-native';

import { dimenticaTimbriVisti } from '@/lib/carta/memoria';
import { creaClientDati, DatiProvider, durataFreschezza } from '@/lib/dati';
import { collegaPrimoPiano } from '@/lib/dati/client';
import { useSessione } from '@/lib/sessione';

jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));
jest.mock('@/lib/carta/memoria', () => ({ dimenticaTimbriVisti: jest.fn() }));

// Nell'app la sessione è un'iscrizione: quando cambia, il componente che la legge si ridisegna da
// solo. Il finto qui restituisce solo un valore, e con il React Compiler un componente già
// disegnato non si ridisegna perché il genitore lo fa: ogni cambio passa quindi da questo piccolo
// negozio, che fa ridisegnare chi legge il finto come farebbe l'iscrizione vera.
const ascoltatori = new Set<() => void>();
let versione = 0;
function useVersioneFinta() {
  return useSyncExternalStore(
    (avvisa) => {
      ascoltatori.add(avvisa);
      return () => ascoltatori.delete(avvisa);
    },
    () => versione,
  );
}

function sessioneDi(id: string | null, caricamento = false, token?: string) {
  const valore = {
    sessione: id ? ({ user: { id }, access_token: token } as never) : null,
    caricamento,
    configurato: true,
  };
  jest.mocked(useSessione).mockImplementation(function useSessioneFinta() {
    useVersioneFinta();
    return valore;
  });
  versione += 1;
  if (ascoltatori.size > 0) void act(() => ascoltatori.forEach((avvisa) => avvisa()));
}

// Nel preset di jest-expo AppState.addEventListener è già una funzione finta, condivisa da tutto
// il file: jest.spyOn restituisce quella, con le chiamate e le risposte dei test precedenti, e
// restoreAllMocks non la azzera. Si riparte da zero a ogni test, così l'ordine non conta.
beforeEach(() => {
  if (jest.isMockFunction(AppState.addEventListener))
    jest.mocked(AppState.addEventListener).mockReset();
});

describe('client dei dati', () => {
  it('tiene i dati freschi per 5 minuti e riprova due volte', () => {
    const opzioni = creaClientDati().getDefaultOptions().queries;

    expect(durataFreschezza).toBe(300_000);
    expect(opzioni?.staleTime).toBe(durataFreschezza);
    expect(opzioni?.retry).toBe(2);
  });
});

describe('senza rete (P1 del report di prova 0.2.0)', () => {
  afterEach(() => onlineManager.setOnline(true));

  it('un invio parte e fallisce subito invece di restare in pausa fino al ritorno della rete', async () => {
    onlineManager.setOnline(false);
    const client = creaClientDati();
    const invio = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const esito = client.getMutationCache().build(client, { mutationFn: invio }).execute(undefined);
    await expect(esito).rejects.toThrow('Failed to fetch');
    expect(invio).toHaveBeenCalledTimes(1);
    // Nessun invio resta in pausa ad aspettare la rete (partirebbe da solo al suo ritorno).
    expect(
      client
        .getMutationCache()
        .getAll()
        .some((m) => m.state.isPaused),
    ).toBe(false);
  });

  it('al ritorno della rete una lettura fallita si rilegge da sola', async () => {
    onlineManager.setOnline(false);
    const client = creaClientDati();
    // Montato, come fa QueryClientProvider: solo così ascolta il ritorno della rete.
    client.mount();
    const lettura = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue('dati');
    const osservatore = new QueryObserver(client, {
      queryKey: ['al-ritorno'],
      queryFn: lettura,
      retry: false,
    });
    const smetti = osservatore.subscribe(() => undefined);
    await waitFor(() => expect(osservatore.getCurrentResult().isError).toBe(true));
    onlineManager.setOnline(true);
    await waitFor(() => expect(osservatore.getCurrentResult().data).toBe('dati'));
    expect(lettura).toHaveBeenCalledTimes(2);
    smetti();
    client.unmount();
    client.clear();
  });

  it('una lettura parte anche a rete spenta, così l’errore arriva alla schermata', async () => {
    onlineManager.setOnline(false);
    const client = creaClientDati();
    const lettura = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(
      client.fetchQuery({ queryKey: ['prova'], queryFn: lettura, retry: false }),
    ).rejects.toThrow('Failed to fetch');
    expect(lettura).toHaveBeenCalledTimes(1);
  });
});

describe('ritorno in primo piano', () => {
  it("segue lo stato dell'app sul telefono e smette quando si scollega", () => {
    const remove = jest.fn();
    let ascolta: (stato: string) => void = () => undefined;
    const add = jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, f) => {
      ascolta = f as never;
      return { remove } as never;
    });
    const setFocused = jest.spyOn(focusManager, 'setFocused');

    const scollega = collegaPrimoPiano();
    ascolta('background');
    ascolta('active');
    scollega();

    expect(setFocused).toHaveBeenNthCalledWith(1, false);
    expect(setFocused).toHaveBeenNthCalledWith(2, true);
    expect(remove).toHaveBeenCalled();
    add.mockRestore();
    setFocused.mockRestore();
  });

  it('sul sito non ascolta AppState', () => {
    const originale = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const add = jest.spyOn(AppState, 'addEventListener');

    collegaPrimoPiano()();

    expect(add).not.toHaveBeenCalled();
    Object.defineProperty(Platform, 'OS', { value: originale, configurable: true });
    add.mockRestore();
  });
});

describe('cache e account', () => {
  const clienti: ReturnType<typeof creaClientDati>[] = [];
  beforeEach(() => {
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never);
  });
  // Toglie le query rimaste, con i loro timer, così Jest può chiudersi.
  afterEach(() => {
    clienti.splice(0).forEach((client) => client.clear());
    jest.restoreAllMocks();
  });

  async function conDatiDi(id: string | null, caricamento = false) {
    sessioneDi(id, caricamento);
    const client = creaClientDati();
    clienti.push(client);
    const vista = await render(<DatiProvider client={client}>{null}</DatiProvider>);
    client.setQueryData(['profilo'], { nome: 'Anna' });
    return { client, vista };
  }

  it("svuota la cache quando l'account esce", async () => {
    const { client, vista } = await conDatiDi('anna');

    sessioneDi(null);
    await vista.rerender(<DatiProvider client={client}>{null}</DatiProvider>);

    expect(client.getQueryData(['profilo'])).toBeUndefined();
  });

  it('svuota la cache quando entra un altro account', async () => {
    const { client, vista } = await conDatiDi('anna');

    sessioneDi('bruno');
    await vista.rerender(<DatiProvider client={client}>{null}</DatiProvider>);

    expect(client.getQueryData(['profilo'])).toBeUndefined();
  });

  it('chi entra da visitatore tiene i dati pubblici già letti', async () => {
    const { client, vista } = await conDatiDi(null);

    sessioneDi('anna');
    await vista.rerender(<DatiProvider client={client}>{null}</DatiProvider>);

    expect(client.getQueryData(['profilo'])).toEqual({ nome: 'Anna' });
  });

  it('una schermata montata non mostra più i dati dell’account uscito', async () => {
    sessioneDi('anna');
    const client = creaClientDati();
    clienti.push(client);
    client.setQueryData(['profilo', 'anna'], 'Ciao Anna');
    function Saluto() {
      const { data } = useQuery({
        queryKey: ['profilo', 'anna'],
        queryFn: () => new Promise<string>(() => undefined),
      });
      return <Text>{data ?? 'in caricamento'}</Text>;
    }
    const albero = () => (
      <DatiProvider client={client}>
        <Saluto />
      </DatiProvider>
    );
    const vista = await render(albero());
    expect(screen.getByText('Ciao Anna')).toBeOnTheScreen();

    sessioneDi(null);
    await vista.rerender(albero());

    expect(await screen.findByText('in caricamento')).toBeOnTheScreen();
    expect(screen.queryByText('Ciao Anna')).toBeNull();
  });

  it('all’uscita non rilegge i dati personali senza sessione; quelli pubblici restano in vista', async () => {
    sessioneDi('anna');
    const client = creaClientDati();
    clienti.push(client);
    client.setQueryData(['profilo', 'anna'], 'Ciao Anna');
    client.setQueryData(['salone', 'impostazioni'], 'Aperto');
    const mio = jest.fn(async () => 'mio');
    const pubblico = jest.fn(async () => 'Chiuso');
    // Come le schermate vere: la chiave e `enabled` seguono la sessione.
    function Schermata() {
      const id = useSessione().sessione?.user.id ?? null;
      useQuery({ queryKey: ['profilo', id ?? ''], queryFn: mio, enabled: id !== null });
      const { data } = useQuery({ queryKey: ['salone', 'impostazioni'], queryFn: pubblico });
      return <Text>{data ?? 'in caricamento'}</Text>;
    }
    const albero = () => (
      <DatiProvider client={client}>
        <Schermata />
      </DatiProvider>
    );
    const vista = await render(albero());

    sessioneDi(null);
    expect(screen.queryByText('in caricamento')).toBeNull();
    await vista.rerender(albero());

    expect(await screen.findByText('Chiuso')).toBeOnTheScreen();
    expect(mio).not.toHaveBeenCalled();
    expect(client.getQueryData(['profilo', 'anna'])).toBeUndefined();
  });

  it('tiene la cache se l’account resta lo stesso', async () => {
    const { client, vista } = await conDatiDi('anna');

    sessioneDi('anna');
    await vista.rerender(<DatiProvider client={client}>{null}</DatiProvider>);

    expect(client.getQueryData(['profilo'])).toEqual({ nome: 'Anna' });
  });

  it('non svuota nulla mentre la sessione salvata si sta ancora leggendo', async () => {
    const { client, vista } = await conDatiDi(null, true);

    sessioneDi('anna');
    await vista.rerender(<DatiProvider client={client}>{null}</DatiProvider>);

    expect(client.getQueryData(['profilo'])).toEqual({ nome: 'Anna' });
  });

  it('all’uscita toglie dal dispositivo i timbri visti, anche se la sessione è finita ad app chiusa', async () => {
    const dimentica = jest.mocked(dimenticaTimbriVisti);
    dimentica.mockClear();
    const { client, vista } = await conDatiDi('anna');
    expect(dimentica).not.toHaveBeenCalled();
    sessioneDi('bruno');
    await vista.rerender(<DatiProvider client={client}>{null}</DatiProvider>);
    expect(dimentica).toHaveBeenCalledTimes(1);
    sessioneDi(null);
    await vista.rerender(<DatiProvider client={client}>{null}</DatiProvider>);
    expect(dimentica).toHaveBeenCalledTimes(2);
    await vista.unmount();
    await conDatiDi(null, true);
    expect(dimentica).toHaveBeenCalledTimes(2);
    sessioneDi(null);
    await waitFor(() => expect(dimentica).toHaveBeenCalledTimes(3));
  });
});

describe('quando arriva il token nuovo (P8 della prova 0.4.0)', () => {
  beforeEach(() => {
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never);
  });

  function Lettura({ nome, leggi }: { nome: string; leggi: () => Promise<string> }) {
    const { data, isError } = useQuery({ queryKey: [nome], queryFn: leggi, retry: false });
    return <Text>{`${nome}: ${isError ? 'errore' : (data ?? 'attesa')}`}</Text>;
  }

  async function apri() {
    const client = creaClientDati();
    const fallita = jest.fn().mockRejectedValueOnce(new Error('rete')).mockResolvedValue('letta');
    const riuscita = jest.fn().mockResolvedValue('letta');
    sessioneDi('anna', false, 'scaduto');
    await render(
      <DatiProvider client={client}>
        <Lettura nome="carta" leggi={fallita} />
        <Lettura nome="profilo" leggi={riuscita} />
      </DatiProvider>,
    );
    expect(await screen.findByText('carta: errore')).toBeOnTheScreen();
    expect(await screen.findByText('profilo: letta')).toBeOnTheScreen();
    return { fallita, riuscita };
  }

  it('rifà da sole solo le letture fallite', async () => {
    const { fallita, riuscita } = await apri();

    sessioneDi('anna', false, 'nuovo');

    expect(await screen.findByText('carta: letta')).toBeOnTheScreen();
    expect(fallita).toHaveBeenCalledTimes(2);
    expect(riuscita).toHaveBeenCalledTimes(1);
  });

  it('con lo stesso token non rilegge niente', async () => {
    const { fallita } = await apri();

    sessioneDi('anna', false, 'scaduto');
    await act(async () => {});

    expect(fallita).toHaveBeenCalledTimes(1);
  });
});
