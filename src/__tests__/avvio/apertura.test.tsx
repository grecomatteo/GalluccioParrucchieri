import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import * as Reanimated from 'react-native-reanimated';

import { ATTESA_PEZZI, Apertura } from '@/components/apertura';
import { inizioUscita, durataUscita } from '@/components/apertura/regia';
import { Logo } from '@/components/logo';
import * as avvio from '@/lib/avvio';
import {
  attesaDatiMs,
  attesaMassimaMs,
  attesaSicurezzaMs,
  type PassiAvvio,
} from '@/lib/avvio/scelta';
import * as memoria from '@/lib/avvio/memoria';

jest.mock('react-native-reanimated', () => {
  const vero = jest.requireActual('react-native-reanimated');
  return {
    ...vero,
    __esModule: true,
    default: vero.default,
    useReducedMotion: jest.fn(() => false),
  };
});
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve()),
  hideAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/lib/avvio/memoria', () => ({
  leggiVersioneVista: jest.fn(() => null),
  ricordaVersioneVista: jest.fn(),
}));
jest.mock('@/lib/avvio', () => ({
  ...jest.requireActual('@/lib/avvio'),
  usePassiAvvio: jest.fn(),
  versioneAttuale: () => '2.0.0',
}));

const passi = jest.mocked(avvio.usePassiAvvio);
const riduciMovimento = jest.mocked(Reanimated.useReducedMotion);
const versioneVista = jest.mocked(memoria.leggiVersioneVista);
const pronti: PassiAvvio = { font: true, sessione: true, dati: true };

/** Avanza a passi di un fotogramma, lasciando correre le promesse tra un passo e l'altro. */
async function avanza(ms: number) {
  for (let fatto = 0; fatto < ms; fatto += 16) {
    await act(async () => {
      jest.advanceTimersByTime(Math.min(16, ms - fatto));
    });
  }
}

async function montaEParti() {
  await render(
    <>
      <Logo posto="intestazioneHome" arrivoApertura testID="arrivo" />
      <Apertura />
    </>,
  );
  // Nei test le immagini dei pezzi non si caricano: l'orologio parte dopo l'attesa massima dei
  // pezzi e un fotogramma.
  await avanza(ATTESA_PEZZI + 40);
}

function aperturaPresente() {
  return screen.queryByTestId('apertura', { includeHiddenElements: true }) !== null;
}

describe('Apertura', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    passi.mockReturnValue(pronti);
    riduciMovimento.mockReturnValue(false);
    versioneVista.mockReturnValue(null);
    jest.mocked(SplashScreen.hideAsync).mockClear();
    jest.mocked(memoria.ricordaVersioneVista).mockClear();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('copre la schermata, nasconde il logo della Home e allo screen reader non dice nulla', async () => {
    await montaEParti();
    const velo = screen.getByTestId('apertura', { includeHiddenElements: true });
    expect(velo.props.accessibilityElementsHidden).toBe(true);
    expect(screen.getByTestId('arrivo')).toHaveStyle({ opacity: 0 });
  });

  it('completa alla prima apertura: toglie la schermata di sistema, ricorda la versione, poi lascia la Home', async () => {
    await montaEParti();
    expect(SplashScreen.hideAsync).toHaveBeenCalled();
    expect(memoria.ricordaVersioneVista).toHaveBeenCalledWith('2.0.0');
    // Il caricamento con le forbici c'è solo nella completa.
    expect(screen.getByTestId('icona-forbici', { includeHiddenElements: true })).toBeTruthy();

    await avanza(inizioUscita.completa - 100);
    expect(aperturaPresente()).toBe(true);
    await avanza(100 + durataUscita + 300);
    expect(aperturaPresente()).toBe(false);
    expect(screen.getByTestId('arrivo')).not.toHaveStyle({ opacity: 0 });
  });

  it('media quando la versione è già stata vista: forbici e taglio a velocità doppia, finisce prima', async () => {
    versioneVista.mockReturnValue('2.0.0');
    await montaEParti();
    expect(screen.getByTestId('icona-forbici', { includeHiddenElements: true })).toBeTruthy();
    expect(inizioUscita.media).toBeLessThan(inizioUscita.completa / 2);
    await avanza(inizioUscita.media - 100);
    expect(aperturaPresente()).toBe(true);
    await avanza(100 + durataUscita + 300);
    expect(aperturaPresente()).toBe(false);
  });

  it('se i dati della Home tardano, il logo resta finché arrivano', async () => {
    versioneVista.mockReturnValue('2.0.0');
    passi.mockReturnValue({ font: true, sessione: true, dati: false });
    const { rerender } = await render(<Apertura />);
    await avanza(ATTESA_PEZZI + 40);
    await avanza(inizioUscita.media + attesaDatiMs - 200);
    expect(aperturaPresente()).toBe(true);
    passi.mockReturnValue(pronti);
    await rerender(<Apertura />);
    await avanza(durataUscita + 300);
    expect(aperturaPresente()).toBe(false);
  });

  it('ma non oltre un secondo dopo la fine: poi la Home entra con gli skeleton', async () => {
    versioneVista.mockReturnValue('2.0.0');
    passi.mockReturnValue({ font: true, sessione: true, dati: false });
    await montaEParti();
    await avanza(inizioUscita.media + attesaDatiMs + durataUscita + 300);
    expect(aperturaPresente()).toBe(false);
  });

  it('con "riduci movimento" il logo resta fermo, senza caricamento, e svanisce', async () => {
    riduciMovimento.mockReturnValue(true);
    await montaEParti();
    expect(screen.queryByTestId('icona-forbici', { includeHiddenElements: true })).toBeNull();
    await avanza(2000);
    expect(aperturaPresente()).toBe(false);
  });

  it("aspetta la sessione oltre la fine dell'animazione, ma non oltre il tempo massimo", async () => {
    passi.mockReturnValue({ font: true, sessione: false, dati: false });
    await montaEParti();
    await avanza(inizioUscita.completa + durataUscita + 300);
    expect(aperturaPresente()).toBe(true);
    await avanza(attesaMassimaMs);
    expect(aperturaPresente()).toBe(false);
  });

  it("se la sessione arriva dopo l'animazione, esce appena arriva", async () => {
    passi.mockReturnValue({ font: true, sessione: false, dati: false });
    const { rerender } = await render(<Apertura />);
    await avanza(ATTESA_PEZZI + 40);
    await avanza(inizioUscita.completa + 200);
    expect(aperturaPresente()).toBe(true);
    passi.mockReturnValue(pronti);
    await rerender(<Apertura />);
    await avanza(durataUscita + 300);
    expect(aperturaPresente()).toBe(false);
  });

  it('se i fotogrammi non arrivano mai, la rete di sicurezza toglie schermata di sistema e apertura', async () => {
    const fotogramma = jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(() => 0);
    await montaEParti();
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
    await avanza(attesaSicurezzaMs - ATTESA_PEZZI - 140);
    expect(aperturaPresente()).toBe(true);
    await avanza(200);
    expect(aperturaPresente()).toBe(false);
    expect(SplashScreen.hideAsync).toHaveBeenCalled();
    expect(screen.getByTestId('arrivo')).not.toHaveStyle({ opacity: 0 });
    fotogramma.mockRestore();
  });

  it("parte appena le immagini dei pezzi sono pronte, senza aspettare l'attesa massima", async () => {
    await render(<Apertura />);
    const pezzi = screen.getAllByTestId('pezzo-apertura', { includeHiddenElements: true });
    expect(pezzi.length).toBeGreaterThan(30);
    await act(async () => {
      pezzi.forEach((pezzo) => fireEvent(pezzo, 'load'));
    });
    await avanza(40 + inizioUscita.completa + durataUscita + 300);
    // Finita prima che fossero passati ATTESA_PEZZI in più.
    expect(aperturaPresente()).toBe(false);
  });
});
