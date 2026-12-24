import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { PulsantiContatti } from '@/components/appuntamenti/pulsanti-contatti';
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
          { etichetta: 'Da pagare in salone', valore: '22 €' },
        ]}
      />,
    );
    expect(screen.getByLabelText('Servizio: Sfumatura')).toBeTruthy();
    expect(screen.getByLabelText('Da pagare in salone: 22 €')).toBeTruthy();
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

describe('Pillola di una scelta', () => {
  it('scelta o no è larga uguale: il filo c’è sempre', async () => {
    await render(
      <>
        <Pillola testID="scelta" titolo="Tutti" selezionata onPress={() => {}} />
        <Pillola testID="altra" titolo="Tutti" selezionata={false} onPress={() => {}} />
      </>,
    );
    expect(screen.getByTestId('scelta')).toHaveStyle({ borderWidth: 1 });
    expect(screen.getByTestId('altra')).toHaveStyle({ borderWidth: 1 });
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

describe('PulsantiContatti', () => {
  const collegamenti = { telefono: 'tel:+393331234567', whatsapp: 'https://wa.me/393331234567' };

  it('sul sito sotto "Chiama il salone" c’è anche il numero da comporre', async () => {
    const vero = ReactNative.Platform.OS;
    ReactNative.Platform.OS = 'web';
    try {
      await render(<PulsantiContatti collegamenti={collegamenti} />);
      expect(screen.getByRole('button', { name: 'Chiama il salone' })).toBeTruthy();
      expect(screen.getByText('Il numero del salone: +39 333 123 4567')).toBeTruthy();
    } finally {
      ReactNative.Platform.OS = vero;
    }
  });

  it('sul telefono basta il pulsante; senza telefono niente numero', async () => {
    const { rerender } = await render(<PulsantiContatti collegamenti={collegamenti} />);
    expect(screen.queryByTestId('numero-salone')).toBeNull();
    const vero = ReactNative.Platform.OS;
    ReactNative.Platform.OS = 'web';
    try {
      await rerender(<PulsantiContatti collegamenti={{ whatsapp: collegamenti.whatsapp }} />);
      expect(screen.queryByTestId('numero-salone')).toBeNull();
    } finally {
      ReactNative.Platform.OS = vero;
    }
  });
});
