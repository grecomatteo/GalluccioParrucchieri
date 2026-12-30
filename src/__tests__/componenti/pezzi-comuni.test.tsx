// I pezzi con cui si compongono le pagine: riquadro, righe, intestazione, sezione, pulsante a icona,
// tessera con la foto. Qui si prova quello che ogni pagina dà per scontato.
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AttesaPagina } from '@/components/attesa-pagina';
import { Card } from '@/components/card';
import { TesseraFoto } from '@/components/foto/tessera';
import { Intestazione } from '@/components/intestazione';
import { EsitoPagina } from '@/components/intestazione/esito';
import { Pillola } from '@/components/pillola';
import { FilaPillole, FiltroPillole } from '@/components/pillola/fila';
import { PulsanteIcona } from '@/components/pulsante-icona';
import { SchermataPasso } from '@/components/prenotazione/schermata-passo';
import { Riga } from '@/components/riga';
import { RigaDoppia } from '@/components/riga/doppia';
import { SchermataTestata } from '@/components/schermata-testata';
import { Sezione } from '@/components/sezione';
import { tema } from '@/theme';

const nascosti = { includeHiddenElements: true };
const stileDi = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);

describe('AttesaPagina', () => {
  it('con il titolo: si legge subito, con la sua frase, sopra la sagoma', async () => {
    await render(
      <AttesaPagina
        etichetta="Caricamento dei servizi"
        titolo="Servizi."
        descrizione="Li vedono i clienti."
        campi={1}
        righe={2}
      />,
    );
    expect(screen.getByRole('header')).toHaveTextContent('Servizi.');
    expect(screen.getByText('Li vedono i clienti.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Caricamento dei servizi').props.accessibilityRole).toBe(
      'progressbar',
    );
    expect(screen.getAllByTestId('skeleton', nascosti)).toHaveLength(3);
  });

  it('senza titolo: la sua sagoma è alta quanto una riga del titolo', async () => {
    await render(<AttesaPagina etichetta="Caricamento" descrizione />);
    expect(screen.queryByRole('header')).toBeNull();
    const [titolo] = screen.getAllByTestId('skeleton', nascosti);
    expect(StyleSheet.flatten(titolo?.props.style).height).toBe(
      tema.testo.titoloM.stile.lineHeight,
    );
  });

  it('se la lettura non riesce il titolo resta e al posto della sagoma c’è "Riprova"', async () => {
    const onRiprova = jest.fn();
    await render(
      <AttesaPagina
        etichetta="Caricamento"
        titolo="Orari."
        righe={2}
        errore={{ onRiprova, testID: 'errore' }}
      />,
    );
    expect(screen.getByRole('header')).toHaveTextContent('Orari.');
    expect(screen.queryAllByTestId('skeleton', nascosti)).toHaveLength(0);
    await fireEvent.press(screen.getByText('Riprova'));
    expect(onRiprova).toHaveBeenCalledTimes(1);
  });
});

describe('Card', () => {
  it('ferma non è un pulsante; con un nome si legge tutta insieme', async () => {
    await render(
      <>
        <Card testID="ferma">
          <Text>Uno</Text>
        </Card>
        <Card etichetta="Due di due">
          <Text>Due</Text>
        </Card>
      </>,
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByTestId('ferma').props.accessible).toBeUndefined();
    expect(screen.getByLabelText('Due di due').props.accessible).toBe(true);
  });

  it('che si tocca è un pulsante con il suo nome', async () => {
    const tocco = jest.fn();
    await render(
      <Card onPress={tocco} etichetta="Apri">
        <Text>Uno</Text>
      </Card>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Apri' }));
    expect(tocco).toHaveBeenCalledTimes(1);
  });

  it('chi la usa decide la disposizione, non il fondo e il filo', async () => {
    await render(
      <Card testID="card" filo="oro" forma="riga" spazio="stretto" style={{ gap: tema.spazio.m }}>
        <Text>Uno</Text>
      </Card>,
    );
    expect(stileDi('card')).toMatchObject({
      padding: tema.spazio.s,
      gap: tema.spazio.m,
      borderRadius: tema.raggio.riga,
      borderColor: tema.colori.oro,
      backgroundColor: tema.colori.superficie,
    });
  });
});

describe('Riga', () => {
  it('accanto a un comando non c’è la freccia, e i due si toccano da soli', async () => {
    const apri = jest.fn();
    const tieni = jest.fn();
    await render(
      <Riga
        etichetta="Martedì 15"
        onPress={apri}
        comando={<Pillola titolo="Tieni" onPress={tieni} />}
      >
        <Text>Martedì 15</Text>
      </Riga>,
    );
    expect(screen.queryByTestId('icona-avanti', nascosti)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Tieni' }));
    expect(apri).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Martedì 15' }));
    expect([apri.mock.calls.length, tieni.mock.calls.length]).toEqual([1, 1]);
  });

  it('spenta o in corso non si tocca', async () => {
    const tocco = jest.fn();
    await render(
      <>
        <Riga etichetta="Spenta" spenta onPress={tocco}>
          <Text>Spenta</Text>
        </Riga>
        <Riga etichetta="In corso" inCorso onPress={tocco}>
          <Text>In corso</Text>
        </Riga>
      </>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Spenta' }));
    await fireEvent.press(screen.getByRole('button', { name: 'In corso' }));
    expect(tocco).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'In corso' })).toBeBusy();
  });

  it('RigaDoppia si legge come un pezzo solo', async () => {
    await render(
      <RigaDoppia
        etichetta="Durata: 30 min"
        sinistra={<Text>Durata</Text>}
        destra={<Text>30</Text>}
      />,
    );
    expect(screen.getByLabelText('Durata: 30 min').props.accessible).toBe(true);
  });
});

describe('Intestazione e Sezione', () => {
  it('un testo semplice è la frase sotto il titolo; il titolo abbreviato si legge per esteso', async () => {
    await render(
      <Intestazione titolo="Gio 10 dic." etichetta="Giovedì 10 dicembre">
        Sei appuntamenti
      </Intestazione>,
    );
    expect(screen.getByRole('header', { name: 'Giovedì 10 dicembre' })).toBeOnTheScreen();
    expect(screen.getByText('Sei appuntamenti')).toHaveStyle({
      color: tema.colori.testoSecondario,
    });
  });

  it('la pagina che finisce lì ha un solo pulsante', async () => {
    const torna = jest.fn();
    await render(
      <EsitoPagina
        titolo="Cliente non trovato."
        azione={{ titolo: 'Torna ai clienti', onPress: torna }}
      >
        Forse è stato tolto.
      </EsitoPagina>,
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Torna ai clienti' }));
    expect(torna).toHaveBeenCalled();
  });

  it('la sezione è un’intestazione, e la sua azione dice di cosa', async () => {
    const tutti = jest.fn();
    await render(
      <Sezione
        titolo="I nostri lavori"
        azione={{ titolo: 'Vedi tutti', etichetta: 'Tutti i lavori', onPress: tutti }}
      >
        <Text>Foto</Text>
      </Sezione>,
    );
    expect(screen.getByRole('header', { name: 'I nostri lavori' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Tutti i lavori' }));
    expect(tutti).toHaveBeenCalled();
  });
});

describe('PulsanteIcona', () => {
  it('ha il nome e 44 punti; spento resta al suo posto e non si tocca', async () => {
    const tocco = jest.fn();
    await render(<PulsanteIcona icona="avanti" etichetta="Giorno dopo" spento onPress={tocco} />);
    const pulsante = screen.getByRole('button', { name: 'Giorno dopo' });
    expect(pulsante).toBeDisabled();
    expect(StyleSheet.flatten(pulsante.props.style)).toMatchObject({
      width: tema.misura.areaToccabileMinima,
      height: tema.misura.areaToccabileMinima,
    });
    await fireEvent.press(pulsante);
    expect(tocco).not.toHaveBeenCalled();
  });
});

describe('TesseraFoto', () => {
  it('mostra chi l’ha fatta e se è nascosta', async () => {
    const tocco = jest.fn();
    await render(
      <TesseraFoto
        foto="a.jpg"
        lato={100}
        scritta="Luigi G."
        nascosta
        etichetta="Sfumatura di Luigi G., nascosta"
        onPress={tocco}
        testID="foto"
      />,
    );
    expect(screen.getByText('Luigi G.')).toBeOnTheScreen();
    expect(screen.getByText('Nascosto')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Sfumatura di Luigi G., nascosta'));
    expect(tocco).toHaveBeenCalled();
  });

  it('senza scritte c’è solo la foto', async () => {
    await render(
      <TesseraFoto
        foto="a.jpg"
        lato={100}
        etichetta="Una foto"
        onPress={jest.fn()}
        testID="foto"
      />,
    );
    expect(screen.queryByText('Nascosto')).toBeNull();
  });
});

describe('SchermataTestata', () => {
  it('le pagine hanno il titolo `m`, solo i passi di un percorso `l`', async () => {
    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, right: 0, bottom: 0, left: 0 },
        }}
      >
        <SchermataTestata titolo="Appuntamenti." onIndietro={jest.fn()}>
          {null}
        </SchermataTestata>
        <SchermataPasso passo={1} titolo="Cosa facciamo?" onIndietro={jest.fn()}>
          {null}
        </SchermataPasso>
      </SafeAreaProvider>,
    );
    const misura = (nome: string) =>
      StyleSheet.flatten(screen.getByRole('header', { name: nome }).props.style).fontSize;
    expect(misura('Appuntamenti.')).toBeLessThan(misura('Cosa facciamo?'));
  });
});

describe('FilaPillole', () => {
  const voci = [
    { id: 'a', nome: 'Luigi' },
    { id: 'b', nome: 'Dario' },
  ];

  it('una scelta sola, detta allo screen reader; nei moduli non scorre', async () => {
    const scegli = jest.fn();
    await render(
      <FilaPillole nome="Barbiere" voci={voci} scelta="a" onScegli={scegli} aCapo testID="fila" />,
    );
    expect(screen.getByRole('radio', { name: 'Luigi' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Dario' })).not.toBeChecked();
    expect(screen.queryByTestId('fila-scorre')).toBeNull();
    await fireEvent.press(screen.getByTestId('fila-b'));
    expect(scegli).toHaveBeenCalledWith('b');
  });

  it('il filtro sparisce con una voce sola, salvo se è già scelta', async () => {
    const filtro = (scelta: string | null) => (
      <FiltroPillole
        nome="Reparto"
        tutti="Tutti"
        voci={voci.slice(0, 1)}
        scelta={scelta}
        onScegli={jest.fn()}
        testID="filtro"
      />
    );
    const { rerender } = await render(filtro(null));
    expect(screen.queryByTestId('filtro')).toBeNull();
    await rerender(filtro('a'));
    expect(screen.getByRole('radio', { name: 'Tutti' })).not.toBeChecked();
  });
});
