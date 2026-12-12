import { fireEvent, render, screen } from '@testing-library/react-native';

import { CardValori, CardValoriSkeleton } from '@/components/card-valori';
import { Pillola } from '@/components/pillola';
import { Segmenti } from '@/components/segmenti';
import { tema } from '@/theme';

const voci = [
  { valore: 'prossimi', titolo: 'Prossimi' },
  { valore: 'passati', titolo: 'Passati' },
] as const;

describe('Segmenti', () => {
  it('sono schede: la scelta è selezionata e toccarla di nuovo non fa niente', async () => {
    const onCambia = jest.fn();
    await render(
      <Segmenti voci={voci} scelto="prossimi" onCambia={onCambia} etichetta="Appuntamenti" />,
    );
    // Il contenitore non è "accessible": altrimenti iOS nasconderebbe le schede dentro.
    expect(screen.getByLabelText('Appuntamenti')).toHaveProp('accessibilityRole', 'tablist');
    expect(screen.getByRole('tab', { name: 'Prossimi' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Passati' })).not.toBeSelected();
    await fireEvent.press(screen.getByRole('tab', { name: 'Prossimi' }));
    expect(onCambia).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('tab', { name: 'Passati' }));
    expect(onCambia).toHaveBeenCalledWith('passati');
  });

  it('ogni voce è alta almeno quanto l’area toccabile minima', async () => {
    await render(<Segmenti voci={voci} scelto="passati" onCambia={() => {}} etichetta="A" />);
    expect(screen.getByTestId('segmento-prossimi')).toHaveStyle({
      minHeight: tema.misura.areaToccabileMinima,
    });
  });
});

describe('CardValori', () => {
  it('ogni riga si legge come "etichetta: valore"', async () => {
    await render(
      <CardValori
        voci={[
          { etichetta: 'Servizio', valore: 'Sfumatura' },
          { etichetta: 'Da pagare in salone', valore: '22,00 €' },
        ]}
      />,
    );
    expect(screen.getByLabelText('Servizio: Sfumatura')).toBeTruthy();
    expect(screen.getByLabelText('Da pagare in salone: 22,00 €')).toBeTruthy();
  });

  it('sul fondo oro la card è scura e senza filo', async () => {
    await render(
      <CardValori testID="card" tono="suOro" voci={[{ etichetta: 'A', valore: 'B' }]} />,
    );
    expect(screen.getByTestId('card')).toHaveStyle({
      backgroundColor: tema.colori.suOro,
      borderWidth: 0,
    });
  });

  it('lo skeleton dice cosa sta caricando', async () => {
    await render(<CardValoriSkeleton />);
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });
});

describe('Pillola sulla card oro', () => {
  it('"suOro" è piena scura con il testo chiaro, "contornoSuOro" ha filo e testo scuri', async () => {
    await render(
      <>
        <Pillola testID="piena" titolo="Aggiungi" variante="suOro" onPress={() => {}} />
        <Pillola testID="contorno" titolo="Dettagli" variante="contornoSuOro" onPress={() => {}} />
      </>,
    );
    expect(screen.getByTestId('piena')).toHaveStyle({ backgroundColor: tema.colori.suOro });
    expect(screen.getByText('Aggiungi')).toHaveStyle({ color: tema.colori.testo });
    expect(screen.getByTestId('contorno')).toHaveStyle({ borderColor: tema.colori.suOro });
    expect(screen.getByText('Dettagli')).toHaveStyle({ color: tema.colori.suOro });
  });
});
