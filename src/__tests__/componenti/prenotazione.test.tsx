import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import { Platform, StyleSheet } from 'react-native';

import { AvanzamentoPassi } from '@/components/avanzamento-passi';
import { BarraRiepilogo } from '@/components/barra-riepilogo';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { Pillola } from '@/components/pillola';
import { PrimoPosto } from '@/components/primo-posto';
import { RigaPostoLibero, RigaPostoLiberoSkeleton } from '@/components/riga-posto-libero';
import { RigaSelezionabile } from '@/components/riga-selezionabile';
import { SceltaBarbiere } from '@/components/scelta-barbiere';
import { GiorniSkeleton, TesseraGiorno } from '@/components/tessera-giorno';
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
        valore="22 €"
        selezionata={false}
        onPress={tocco}
      />,
    );
    const riga = screen.getByRole('radio', {
      name: 'Sfumatura, 40 min, 22 €, Bassa, media o alta',
    });
    expect(riga).not.toBeChecked();
    expect(screen.getByText('22 €')).toHaveStyle({ fontVariant: ['tabular-nums'] });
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
    const giorno = screen.getByRole('radio', { name: 'Giovedì 10 dicembre, 6 orari liberi' });
    expect(giorno).toBeChecked();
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
    const orario = screen.getByRole('radio', { name: 'Giovedì 10, 17:30, libero' });
    expect(orario).toBeChecked();
    expect(orario).toHaveStyle({ backgroundColor: tema.colori.oro });
    expect(altezzaMinima(orario)).toBeGreaterThanOrEqual(tema.misura.areaToccabileMinima);
    await fireEvent.press(orario);
    expect(tocco).toHaveBeenCalled();
  });

  it('lo skeleton degli orari ha la forma della griglia', async () => {
    await render(<OrariSkeleton righe={2} />);
    expect(screen.getAllByTestId('skeleton', { includeHiddenElements: true })).toHaveLength(6);
  });

  it('lo skeleton dei giorni mostra le tessere richieste', async () => {
    await render(<GiorniSkeleton quanti={4} />);
    expect(screen.getAllByTestId('skeleton', { includeHiddenElements: true })).toHaveLength(4);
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
    const conferma = screen.getByRole('button', { name: 'Conferma' });
    expect(conferma).toBeBusy();
    await fireEvent.press(conferma);
    expect(tocco).not.toHaveBeenCalled();
  });

  it('il primo posto libero ha "Prendilo" con il contesto per lo screen reader', async () => {
    const prendi = jest.fn();
    await render(<PrimoPosto barbiere="Luigi" quando="domani alle 9:30" onPrendilo={prendi} />);
    expect(screen.getByText('Luigi · domani alle 9:30')).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Prendilo: Luigi, domani alle 9:30' }),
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

  it('pillola di una scelta: opzione con lo stato, quella scelta chiara', async () => {
    const tocco = jest.fn();
    await render(
      <>
        <Pillola titolo="Luigi" selezionata onPress={tocco} testID="scelta" />
        <Pillola titolo="Dario" selezionata={false} onPress={tocco} testID="altra" />
      </>,
    );
    expect(screen.getByRole('radio', { name: 'Luigi' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Dario' })).not.toBeChecked();
    expect(screen.getByTestId('scelta')).toHaveStyle({ backgroundColor: tema.colori.testo });
    expect(screen.getByTestId('altra')).toHaveStyle({ borderColor: tema.colori.bordoForte });
    await fireEvent.press(screen.getByRole('radio', { name: 'Dario' }));
    expect(tocco).toHaveBeenCalledTimes(1);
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

describe('RigaPostoLibero e GruppoScelte', () => {
  it('la riga dice quando e con chi; solo la principale è oro', async () => {
    const prendi = jest.fn();
    await render(
      <>
        <RigaPostoLibero quando="Oggi · 18:15" barbiere="Luigi" onPrendilo={prendi} principale />
        <RigaPostoLibero quando="Domani · 9:00" barbiere="Marco" onPrendilo={prendi} />
      </>,
    );
    const prima = screen.getByRole('button', { name: 'Prendilo: Oggi · 18:15, con Luigi' });
    const seconda = screen.getByRole('button', { name: 'Prendilo: Domani · 9:00, con Marco' });
    expect(prima).toHaveStyle({ backgroundColor: tema.colori.oro });
    expect(seconda).toHaveStyle({ borderColor: tema.colori.bordoForte });
    await fireEvent.press(seconda);
    expect(prendi).toHaveBeenCalledTimes(1);
  });

  it('lo skeleton della riga ha avatar e due righe', async () => {
    await render(<RigaPostoLiberoSkeleton />);
    expect(
      screen.getAllByTestId('skeleton', { includeHiddenElements: true }).length,
    ).toBeGreaterThanOrEqual(2);
  });

  // Il gruppo non è `accessible` (altrimenti le scelte dentro diventerebbero un solo elemento):
  // RNTL lo esclude da getByRole, quindi si controlla il ruolo sul nodo trovato per nome.
  it('il gruppo è un radiogroup con il nome', async () => {
    await render(
      <GruppoScelte nome="Barbiere">
        <SceltaBarbiere nome="Luigi" selezionato onPress={() => undefined} />
      </GruppoScelte>,
    );
    expect(screen.getByLabelText('Barbiere').props.accessibilityRole).toBe('radiogroup');
    expect(screen.getByRole('radio', { name: 'Luigi' })).toBeChecked();
  });
});

describe('Sul sito', () => {
  beforeEach(() => jest.replaceProperty(Platform, 'OS', 'web'));
  afterEach(() => jest.restoreAllMocks());

  it.each([
    [
      'servizio',
      (f: () => void) => <RigaSelezionabile titolo="Taglio" selezionata={false} onPress={f} />,
    ],
    [
      'barbiere',
      (f: () => void) => <SceltaBarbiere nome="Luigi" selezionato={false} onPress={f} />,
    ],
    [
      'giorno',
      (f: () => void) => (
        <TesseraGiorno sigla="Gio" numero={10} selezionato={false} onPress={f} etichetta="Gio 10" />
      ),
    ],
    [
      'orario',
      (f: () => void) => (
        <TesseraOrario ora="17:30" selezionato={false} onPress={f} etichetta="17:30" />
      ),
    ],
  ])('lo spazio sceglie il %s, una volta sola anche tenuto premuto', async (_nome, crea) => {
    const scegli = jest.fn();
    const evitaScorrimento = jest.fn();
    await render(crea(scegli));
    const scelta = screen.getByRole('radio');
    await fireEvent(scelta, 'keyDown', { key: ' ', preventDefault: evitaScorrimento });
    expect(scegli).toHaveBeenCalledTimes(1);
    expect(evitaScorrimento).toHaveBeenCalled();
    await fireEvent(scelta, 'keyDown', { key: ' ', repeat: true, preventDefault: jest.fn() });
    expect(scegli).toHaveBeenCalledTimes(1);
  });
});

describe('Con il testo grande', () => {
  afterEach(() => jest.restoreAllMocks());

  it('la barra di riepilogo e il primo posto vanno in colonna', async () => {
    jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({
      width: 390,
      height: 844,
      scale: 3,
      fontScale: 2,
    });
    await render(
      <>
        <BarraRiepilogo
          titolo="Gio 10 · 17:30"
          azione="Conferma"
          onAzione={() => undefined}
          testID="barra"
        />
        <PrimoPosto
          barbiere="Luigi"
          quando="domani alle 9:30"
          onPrendilo={() => undefined}
          testID="primo"
        />
      </>,
    );
    expect(screen.getByTestId('barra')).toHaveStyle({ flexDirection: 'column' });
    expect(screen.getByTestId('primo')).toHaveStyle({ flexDirection: 'column' });
  });

  it('la voce del barbiere si allarga con il nome, così non finisce sulla vicina', async () => {
    // L'ambiente dei test di React Native ha già il testo di sistema al 200%.
    const { fontScale } = ReactNative.Dimensions.get('window');
    expect(fontScale).toBeGreaterThan(1);
    const larghezzaVoce = tema.misura.avatar + tema.spazio.s;
    await render(
      <SceltaBarbiere nome="Vincenzo V." selezionato={false} onPress={() => undefined} />,
    );
    expect(screen.getByRole('radio', { name: 'Vincenzo V.' })).toHaveStyle({
      minWidth: larghezzaVoce,
      maxWidth: larghezzaVoce * fontScale,
    });
  });
});

describe('Su uno schermo strettissimo (sito con lo zoom al 200%, prova 0.2.0, P4)', () => {
  // `useWindowDimensions` legge `Dimensions`: si cambia lì la finestra, come fa il telefono quando
  // ruota (l'ambiente dei test parte con il testo di sistema al 200%).
  const finestraIniziale = ReactNative.Dimensions.get('window');
  const schermoIniziale = ReactNative.Dimensions.get('screen');
  afterEach(() =>
    ReactNative.Dimensions.set({ window: finestraIniziale, screen: schermoIniziale }),
  );

  function finestra(width: number) {
    const nuova = { width, height: 844, scale: 3, fontScale: 1 };
    ReactNative.Dimensions.set({ window: nuova, screen: nuova });
  }

  function righe() {
    return (
      <>
        <BarraRiepilogo
          titolo="Gio 10 · 17:30"
          azione="Conferma"
          onAzione={() => undefined}
          testID="barra"
        />
        <PrimoPosto
          barbiere="Luigi"
          quando="domani alle 9:30"
          onPrendilo={() => undefined}
          testID="primo"
        />
        <RigaPostoLibero
          barbiere="Luigi"
          quando="domani alle 9:30"
          onPrendilo={() => undefined}
          testID="posto"
        />
        <RigaSelezionabile
          titolo="Taglio"
          valore="18 €"
          selezionata={false}
          onPress={() => undefined}
          testID="servizio"
        />
      </>
    );
  }

  const tutte = ['barra', 'primo', 'posto', 'servizio'];

  it('a 195 punti, anche con il testo normale, le righe vanno in colonna', async () => {
    finestra(195);
    await render(righe());
    for (const id of tutte) {
      expect(screen.getByTestId(id)).toHaveStyle({ flexDirection: 'column' });
    }
  });

  it('su un telefono piccolo vero (320 punti) restano in riga', async () => {
    finestra(320);
    await render(righe());
    for (const id of tutte) {
      expect(screen.getByTestId(id)).toHaveStyle({ flexDirection: 'row' });
    }
  });

  it('in colonna, senza prezzo, il cerchio di scelta resta a destra', async () => {
    finestra(195);
    await render(
      <RigaSelezionabile titolo="Consulenza" selezionata={false} onPress={() => undefined} />,
    );
    // Il contenitore di prezzo e cerchio: il primo antenato che li dispone in riga.
    let contenitore = screen.getByTestId('cerchio-di-scelta').parent;
    while (contenitore && StyleSheet.flatten(contenitore.props.style)?.flexDirection !== 'row') {
      contenitore = contenitore.parent;
    }
    expect(contenitore).toHaveStyle({ justifyContent: 'flex-end' });
  });
});
