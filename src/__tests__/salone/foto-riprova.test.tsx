// Una foto non arrivata si riprova: dopo un po', quando torna la rete, quando si riapre l'app.
import { focusManager, onlineManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { Foto } from '@/components/foto';

const nascosti = { includeHiddenElements: true };
const immagine = () => screen.queryByTestId('foto-immagine', nascosti);
const fallisce = () =>
  fireEvent(screen.getByTestId('foto-immagine', nascosti), 'error', {
    nativeEvent: { error: 'rete' },
  });

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.useRealTimers();
  onlineManager.setOnline(true);
  focusManager.setFocused(undefined);
});

it('riprova da sola dopo 5 secondi, poi sempre più di rado, e alla fine smette', async () => {
  await render(<Foto percorso="lavori/a.webp" locale larghezza={100} />);
  for (const secondi of [5, 20, 60, 180]) {
    await fallisce();
    expect(immagine()).toBeNull();
    await act(async () => jest.advanceTimersByTime(secondi * 1000 - 1));
    expect(immagine()).toBeNull();
    await act(async () => jest.advanceTimersByTime(1));
    expect(immagine()).not.toBeNull();
  }
  await fallisce();
  await act(async () => jest.advanceTimersByTime(3_600_000));
  expect(immagine()).toBeNull();
});

it('riprova subito quando torna la rete o si riapre l’app', async () => {
  await render(<Foto percorso="lavori/a.webp" locale larghezza={100} />);
  await fallisce();
  await act(async () => onlineManager.setOnline(false));
  expect(immagine()).toBeNull();
  await act(async () => onlineManager.setOnline(true));
  expect(immagine()).not.toBeNull();
  await fallisce();
  await act(async () => focusManager.setFocused(false));
  expect(immagine()).toBeNull();
  await act(async () => focusManager.setFocused(true));
  expect(immagine()).not.toBeNull();
});

it('un’altra foto nello stesso posto riparte da capo', async () => {
  const { rerender } = await render(<Foto percorso="lavori/a.webp" locale larghezza={100} />);
  await fallisce();
  await rerender(<Foto percorso="lavori/b.webp" locale larghezza={100} />);
  expect(immagine()).not.toBeNull();
});
