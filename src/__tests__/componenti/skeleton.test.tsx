import { render, screen } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';

import { GruppoSkeleton, Skeleton, durataPulsazione } from '@/components/skeleton';
import { tema } from '@/theme';

jest.mock('react-native-reanimated', () => {
  const vero = jest.requireActual('react-native-reanimated');
  return {
    ...vero,
    __esModule: true,
    default: vero.default,
    useReducedMotion: jest.fn(() => false),
    withRepeat: jest.fn(vero.withRepeat),
  };
});

const riduciMovimento = jest.mocked(Reanimated.useReducedMotion);
const ripeti = jest.mocked(Reanimated.withRepeat);

describe('Skeleton', () => {
  beforeEach(() => {
    riduciMovimento.mockReturnValue(false);
    ripeti.mockClear();
  });

  it('ha la forma chiesta, nel colore della superficie, ed è nascosto allo screen reader', async () => {
    await render(<Skeleton larghezza={120} altezza={20} raggio="card" />);
    const sagoma = screen.getByTestId('skeleton', { includeHiddenElements: true });
    expect(sagoma).toHaveStyle({
      width: 120,
      height: 20,
      borderRadius: tema.raggio.card,
      backgroundColor: tema.colori.superficie,
    });
    expect(sagoma.props.accessibilityElementsHidden).toBe(true);
  });

  it('a cerchio per avatar', async () => {
    await render(<Skeleton larghezza={56} altezza={56} raggio="cerchio" />);
    expect(screen.getByTestId('skeleton', { includeHiddenElements: true })).toHaveStyle({
      borderRadius: tema.raggio.pillola,
    });
  });

  it('pulsa lentamente', () => {
    expect(durataPulsazione).toBeGreaterThanOrEqual(1000);
  });

  it('con "riduci movimento" non anima', async () => {
    riduciMovimento.mockReturnValue(true);
    await render(<Skeleton altezza={20} />);
    expect(ripeti).not.toHaveBeenCalled();
  });

  it('senza "riduci movimento" la pulsazione parte', async () => {
    await render(<Skeleton altezza={20} />);
    expect(ripeti).toHaveBeenCalledWith(expect.anything(), -1, true);
  });

  it('il gruppo dice allo screen reader che sta caricando, una volta sola', async () => {
    await render(
      <GruppoSkeleton etichetta="Carico i barbieri">
        <Skeleton altezza={20} />
        <Skeleton altezza={20} />
      </GruppoSkeleton>,
    );
    const gruppo = screen.getByLabelText('Carico i barbieri');
    expect(gruppo.props.accessibilityState).toEqual({ busy: true });
  });
});
