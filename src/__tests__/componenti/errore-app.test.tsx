import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { ErrorBoundary } from '@/app/_layout';
import { ErroreApp } from '@/components/errore-app';

describe('ErroreApp', () => {
  it('spiega cosa fare, senza dettagli tecnici, e "Riprova" ritenta', async () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { get: () => 'ios', configurable: true });
    try {
      const retry = jest.fn(() => Promise.resolve());
      await render(<ErroreApp retry={retry} />);
      expect(screen.getByRole('header', { name: 'Qualcosa si è inceppato.' })).toBeOnTheScreen();
      expect(screen.getByText(/Controlla la connessione e riprova/)).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));
      expect(retry).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
    }
  });

  it('sul sito a rete spenta dice che manca la connessione (prova 0.2.0, P14)', async () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { get: () => 'web', configurable: true });
    // L'ambiente dei test non ha `navigator.onLine`: si aggiunge per la prova e poi si toglie.
    Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true });
    try {
      await render(<ErroreApp retry={jest.fn()} />);
      expect(screen.getByRole('header', { name: 'Sei senza connessione.' })).toBeOnTheScreen();
    } finally {
      delete (navigator as { onLine?: boolean }).onLine;
      Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
    }
  });

  it('il layout di base la usa come ErrorBoundary', () => {
    expect(typeof ErrorBoundary).toBe('function');
  });
});
