import { fireEvent, render, screen } from '@testing-library/react-native';

import { SceltaQuando } from '@/components/agenda/scelte-nuovo';

const mockLettura = jest.fn();
jest.mock('@/lib/gestionale', () => ({
  ...jest.requireActual('@/lib/gestionale'),
  useOrariLiberiSalone: () => mockLettura(),
}));
jest.mock('@/lib/gestionale/adesso', () => ({ useOggiNelSalone: () => '2026-12-24' }));
// Anche l'ora, non solo il giorno: con quella vera, dal 3 gennaio "19" sarebbe già passata.
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: () => new Date('2026-12-24T09:00:00Z'),
}));

// Sette orari: con il testo a 2 (il valore delle prove) due per riga, quindi quattro righe.
const orari = Array.from({ length: 7 }, (_, i) => ({
  barbiereId: 'b',
  inizio: new Date(Date.UTC(2026, 11, 24, 8 + i)),
  lasciaBuco: false,
}));

function pannello(onScegli = jest.fn(), giorno = '2026-12-24') {
  return (
    <SceltaQuando
      servizioId="s"
      barbiereId="b"
      nomeBarbiere="Luigi G."
      fuso="Europe/Rome"
      giorno={giorno}
      inizio={null}
      onGiorno={jest.fn()}
      onScegli={onScegli}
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

// 0.3.0-P30: cambiando mese il calendario non mostra più il giorno scelto.
it('accanto agli orari c’è scritto di che giorno sono', async () => {
  mockLettura.mockReturnValue({ data: orari, isPlaceholderData: false, isError: false });
  await render(pannello(undefined, '2026-12-30'));
  expect(screen.getByText('Liberi per Luigi G., mercoledì 30 dicembre')).toBeTruthy();
});

// Video del 24/12: domenica a salone chiuso, ora scritta a mano e inviata dalla tastiera.
describe('l’ora scritta a mano, inviata dalla tastiera', () => {
  it.each([
    ['19', '2027-01-03T18:00:00.000Z'],
    ['19,35', '2027-01-03T18:35:00.000Z'],
  ])('"%s" si usa subito', async (testo, istante) => {
    const onScegli = jest.fn();
    mockLettura.mockReturnValue({ data: [], isPlaceholderData: false, isError: false });
    await render(pannello(onScegli, '2027-01-03'));
    const campo = screen.getByLabelText('Un’altra ora');
    await fireEvent.changeText(campo, testo);
    await fireEvent(campo, 'submitEditing');
    expect(onScegli).toHaveBeenCalledWith(new Date(istante));
  });

  it('un’ora che non va dà un errore', async () => {
    const onScegli = jest.fn();
    mockLettura.mockReturnValue({ data: [], isPlaceholderData: false, isError: false });
    await render(pannello(onScegli, '2027-01-03'));
    const campo = screen.getByLabelText('Un’altra ora');
    await fireEvent.changeText(campo, '19.91');
    await fireEvent(campo, 'submitEditing');
    expect(onScegli).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeTruthy();
  });
});
