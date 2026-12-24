import { render, screen } from '@testing-library/react-native';

import { SceltaQuando } from '@/components/agenda/scelte-nuovo';

const mockLettura = jest.fn();
jest.mock('@/lib/gestionale', () => ({
  ...jest.requireActual('@/lib/gestionale'),
  useOrariLiberiSalone: () => mockLettura(),
}));
jest.mock('@/lib/gestionale/adesso', () => ({ useOggiNelSalone: () => '2026-12-24' }));

// Sette orari: con il testo a 2 (il valore delle prove) due per riga, quindi quattro righe.
const orari = Array.from({ length: 7 }, (_, i) => ({
  barbiereId: 'b',
  inizio: new Date(Date.UTC(2026, 11, 24, 8 + i)),
  lasciaBuco: false,
}));

function pannello() {
  return (
    <SceltaQuando
      servizioId="s"
      barbiereId="b"
      nomeBarbiere="Luigi G."
      fuso="Europe/Rome"
      giorno="2026-12-24"
      inizio={null}
      onGiorno={jest.fn()}
      onScegli={jest.fn()}
    />
  );
}

const sagome = () => screen.queryAllByTestId('skeleton', { includeHiddenElements: true });

describe('SceltaQuando, cambiando giorno (0.3.0-P15)', () => {
  it('le sagome occupano lo spazio degli orari di prima, che non si toccano', async () => {
    mockLettura.mockReturnValue({ data: orari, isPlaceholderData: true, isError: false });
    await render(pannello());
    expect(screen.queryByRole('radio', { name: '9:00, libero' })).toBeNull();
    expect(sagome()).toHaveLength(8);
  });

  it('alla prima apertura, o dopo un giorno senza orari, due righe di sagome', async () => {
    mockLettura.mockReturnValue({ data: [], isPlaceholderData: true, isError: false });
    await render(pannello());
    expect(screen.queryByTestId('orari-vuoti')).toBeNull();
    expect(sagome()).toHaveLength(4);
  });

  it('arrivati gli orari del giorno, niente sagome', async () => {
    mockLettura.mockReturnValue({ data: orari, isPlaceholderData: false, isError: false });
    await render(pannello());
    expect(screen.getByRole('radio', { name: '9:00, libero' })).toBeTruthy();
    expect(sagome()).toHaveLength(0);
  });
});
