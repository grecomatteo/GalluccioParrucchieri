// Il fuoco della tastiera al ritorno da un dettaglio, sul sito (prova 0.3.0, P3). Jest qui non ha
// un documento: ne basta uno finto con l'elemento attivo.
import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { useRitornoDelFuoco } from '@/lib/navigazione/ritorno-del-fuoco';

class Elemento {
  isConnected = true;
  focus = jest.fn();
}
const corpo = new Elemento();
const documento = { body: corpo, activeElement: corpo as Elemento };
const riserva = { current: new Elemento() };

beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'web');
  Object.assign(globalThis, { document: documento, HTMLElement: Elemento });
  documento.activeElement = corpo;
  riserva.current = new Elemento();
});
afterEach(() => {
  jest.restoreAllMocks();
  delete (globalThis as { document?: unknown }).document;
  delete (globalThis as { HTMLElement?: unknown }).HTMLElement;
});

async function vaiETorna(controllo: Elemento, altrove: () => void = () => undefined) {
  documento.activeElement = controllo;
  const { result, rerender } = await renderHook(
    ({ inVista }: { inVista: boolean }) => useRitornoDelFuoco(inVista, riserva),
    { initialProps: { inVista: true } },
  );
  await act(async () => result.current());
  await rerender({ inVista: false });
  documento.activeElement = corpo;
  altrove();
  await rerender({ inVista: true });
}

it('torna sul controllo da cui si era partiti, senza spostare la pagina', async () => {
  const controllo = new Elemento();
  await vaiETorna(controllo);
  expect(controllo.focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(riserva.current.focus).not.toHaveBeenCalled();
});

it('se il controllo non c’è più (appuntamento annullato) va alla riserva', async () => {
  const controllo = new Elemento();
  await vaiETorna(controllo, () => (controllo.isConnected = false));
  expect(controllo.focus).not.toHaveBeenCalled();
  expect(riserva.current.focus).toHaveBeenCalled();
});

it('se il fuoco è già altrove non lo toglie', async () => {
  const controllo = new Elemento();
  await vaiETorna(controllo, () => (documento.activeElement = new Elemento()));
  expect(controllo.focus).not.toHaveBeenCalled();
  expect(riserva.current.focus).not.toHaveBeenCalled();
});

it('sul telefono non fa niente', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const controllo = new Elemento();
  await vaiETorna(controllo);
  expect(controllo.focus).not.toHaveBeenCalled();
});
