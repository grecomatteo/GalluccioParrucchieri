import { focusManager } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';

import { creaClientDati, DatiProvider, durataFreschezza } from '@/lib/dati';
import { collegaPrimoPiano } from '@/lib/dati/client';
import { useSessione } from '@/lib/sessione';

jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));

function sessioneDi(id: string | null, caricamento = false) {
  jest.mocked(useSessione).mockReturnValue({
    sessione: id ? ({ user: { id } } as never) : null,
    caricamento,
    configurato: true,
  });
}

describe('client dei dati', () => {
  it('tiene i dati freschi per 5 minuti e riprova due volte', () => {
    const opzioni = creaClientDati().getDefaultOptions().queries;

    expect(durataFreschezza).toBe(300_000);
    expect(opzioni?.staleTime).toBe(durataFreschezza);
    expect(opzioni?.retry).toBe(2);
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
});
