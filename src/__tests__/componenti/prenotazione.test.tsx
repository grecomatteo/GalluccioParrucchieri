import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { AvanzamentoPassi } from '@/components/avanzamento-passi';
import { BarraRiepilogo } from '@/components/barra-riepilogo';
import { Pillola } from '@/components/pillola';
import { PrimoPosto } from '@/components/primo-posto';
import { RigaSelezionabile } from '@/components/riga-selezionabile';
import { SceltaBarbiere } from '@/components/scelta-barbiere';
import { TesseraGiorno } from '@/components/tessera-giorno';
import { OrariSkeleton, TesseraOrario } from '@/components/tessera-orario';
import { tema } from '@/theme';

const altezzaMinima = (el: { props: Record<string, unknown> }) =>
  StyleSheet.flatten(el.props.style as never).minHeight as number;

describe('RigaSelezionabile', () => {
  it('è una scelta (radio) con nome, durata, prezzo e descrizione letti insieme', async () => {
    const tocco = jest.fn();
    await render(
      <RigaSelezionabile
        titolo="Sfumatura"
        dettaglio="40 min"
        sottotitolo="Bassa, media o alta"
        valore="22€"
        selezionata={false}
        onPress={tocco}
      />,
    );
    const riga = screen.getByRole('radio', { name: 'Sfumatura, 40 min, 22€, Bassa, media o alta' });
    expect(riga).not.toBeChecked();
    expect(screen.getByText('22€')).toHaveStyle({ fontVariant: ['tabular-nums'] });
    await fireEvent.press(riga);
    expect(tocco).toHaveBeenCalledTimes(1);
  });

  it('selezionata: fondo chiaro, testo nero e spunta oro', async () => {
    await render(<RigaSelezionabile titolo="Taglio" selezionata onPress={() => undefined} />);
    const riga = screen.getByRole('radio', { name: 'Taglio' });
    expect(riga).toBeChecked();
    expect(riga).toHaveStyle({ backgroundColor: tema.colori.testo });
    expect(screen.getByText('Taglio')).toHaveStyle({ color: tema.colori.suOro });
    expect(screen.getByTestId('cerchio-di-scelta')).toHaveStyle({
      backgroundColor: tema.colori.oro,
    });
  });

  it('con una nota non si sceglie: è un pulsante con la freccia e dice perché', async () => {
    await render(
      <RigaSelezionabile
        titolo="Barba"
        nota="Ne hai già uno: Gio 10 · 17:30"
        selezionata
        onPress={() => undefined}
      />,
    );
    expect(screen.queryByRole('radio')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Barba, Ne hai già uno: Gio 10 · 17:30' }),
    ).toBeTruthy();
    expect(screen.getByTestId('icona-avanti', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId('cerchio-di-scelta')).toBeNull();
  });
});

describe('Giorno e orario', () => {
  it('il giorno dice lo stato selezionato e il nome intero allo screen reader', async () => {
    await render(
      <TesseraGiorno
        sigla="Gio"
        numero={10}
        selezionato
        onPress={() => undefined}
        etichetta="Giovedì 10 dicembre, 6 orari liberi"
      />,
    );
    const giorno = screen.getByRole('button', { name: 'Giovedì 10 dicembre, 6 orari liberi' });
    expect(giorno).toBeSelected();
    expect(giorno).toHaveStyle({ backgroundColor: tema.colori.testo });
    expect(altezzaMinima(giorno)).toBe(tema.misura.tesseraGiorno);
  });

  it('l’orario selezionato è oro, area toccabile almeno 44', async () => {
    const tocco = jest.fn();
    await render(
      <TesseraOrario
        ora="17:30"
        selezionato
        onPress={tocco}
        etichetta="Giovedì 10, 17:30, libero"
      />,
    );
    const orario = screen.getByRole('button', { name: 'Giovedì 10, 17:30, libero' });
    expect(orario).toHaveStyle({ backgroundColor: tema.colori.oro });
    expect(altezzaMinima(orario)).toBeGreaterThanOrEqual(tema.misura.areaToccabileMinima);
    await fireEvent.press(orario);
    expect(tocco).toHaveBeenCalled();
  });

  it('lo skeleton degli orari ha la forma della griglia', async () => {
    await render(<OrariSkeleton righe={2} />);
    expect(screen.getAllByTestId('skeleton', { includeHiddenElements: true })).toHaveLength(6);
  });
});

describe('AvanzamentoPassi', () => {
  it('i passi fatti in oro, nascosto allo screen reader', async () => {
    await render(<AvanzamentoPassi passo={2} totale={3} />);
    expect(screen.getAllByTestId('trattino-fatto', { includeHiddenElements: true })).toHaveLength(
      2,
    );
    expect(screen.getAllByTestId('trattino-da-fare', { includeHiddenElements: true })).toHaveLength(
      1,
    );
    expect(screen.queryByTestId('avanzamento-passi')).toBeNull();
  });
});

describe('BarraRiepilogo e PrimoPosto', () => {
  it('la barra mostra la scelta e l’azione; in caricamento non risponde', async () => {
    const tocco = jest.fn();
    await render(
      <BarraRiepilogo
        titolo="Gio 10 · 17:30"
        sottotitolo="Sfumatura · Luigi · 40 min"
        azione="Conferma"
        onAzione={tocco}
        inCaricamento
      />,
    );
    expect(screen.getByText('Gio 10 · 17:30')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    expect(tocco).not.toHaveBeenCalled();
  });

  it('il primo posto libero ha "Prendilo" con il contesto per lo screen reader', async () => {
    const prendi = jest.fn();
    await render(<PrimoPosto testo="Luigi · domani alle 9:30" onPrendilo={prendi} />);
    await fireEvent.press(
      screen.getByRole('button', { name: 'Prendilo: Luigi · domani alle 9:30' }),
    );
    expect(prendi).toHaveBeenCalled();
    expect(screen.getByText('Primo posto libero')).toBeTruthy();
  });
});

describe('Pillola e SceltaBarbiere', () => {
  it('pillola principale in oro, contorno con il filo forte; disattivata non risponde', async () => {
    const tocco = jest.fn();
    await render(
      <>
        <Pillola titolo="Prendilo" variante="principale" onPress={tocco} testID="oro" />
        <Pillola titolo="Altro" onPress={tocco} disattivata testID="contorno" />
      </>,
    );
    expect(screen.getByTestId('oro')).toHaveStyle({ backgroundColor: tema.colori.oro });
    expect(screen.getByTestId('contorno')).toHaveStyle({ borderColor: tema.colori.bordoForte });
    await fireEvent.press(screen.getByTestId('contorno'));
    expect(tocco).not.toHaveBeenCalled();
  });

  it('il barbiere è una scelta con il nome; "Chiunque" ha l’icona', async () => {
    await render(
      <>
        <SceltaBarbiere nome="Chiunque" chiunque selezionato onPress={() => undefined} />
        <SceltaBarbiere nome="Luigi" selezionato={false} onPress={() => undefined} />
      </>,
    );
    expect(screen.getByRole('radio', { name: 'Chiunque' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Luigi' })).not.toBeChecked();
    expect(screen.getByTestId('icona-chiunque', { includeHiddenElements: true })).toBeTruthy();
  });
});
