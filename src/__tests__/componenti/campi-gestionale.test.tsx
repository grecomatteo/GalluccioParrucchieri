import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import * as ReactNative from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CampoPrezzo, leggiPrezzo, testoPrezzo } from '@/components/campo-prezzo';
import { IntervalloDate, giornoBreve, scegliGiorno } from '@/components/intervallo-date';
import { aggiungiGiorni, giorniCompresi } from '@/components/mini-calendario';
import {
  aPasso,
  attesaRipetizione,
  CampoDurata,
  CampoOra,
  durataPerEsteso,
  leggiDurata,
  leggiOra,
  ripetizione,
  testoDurata,
  testoOra,
} from '@/components/regolatore';
import { tema } from '@/theme';

describe('conti dei passi', () => {
  it('"+" e "−" vanno al multiplo vicino e restano nei limiti', () => {
    expect(aPasso(540, 15, 1, 0, 1440)).toBe(555);
    expect(aPasso(540, 15, -1, 0, 1440)).toBe(525);
    // Una durata fuori passo scritta nel database: 42 → 45 con "+", 40 con "−".
    expect(aPasso(42, 5, 1, 5, 480)).toBe(45);
    expect(aPasso(42, 5, -1, 5, 480)).toBe(40);
    expect(aPasso(1440, 15, 1, 0, 1440)).toBe(1440);
    expect(aPasso(5, 5, -1, 5, 480)).toBe(5);
    expect(aPasso(0, 15, -1, 0, 1440)).toBe(0);
  });

  it.each([
    ['9', 540],
    ['09', 540],
    ['9:30', 570],
    ['9.30', 570],
    ['9,30', 570],
    [' 930 ', 570],
    ['0930', 570],
    ['1415', 855],
    ['0', 0],
    ['0:00', 0],
    ['24', 1440],
    ['24:00', 1440],
  ])('legge l’ora "%s"', (testo, minuti) => {
    expect(leggiOra(testo)).toBe(minuti);
  });

  it.each(['', 'nove', '25', '24:15', '9:75', '9:3', '12345', '-9', '9:30:00', '9 30'])(
    'rifiuta l’ora "%s"',
    (testo) => {
      expect(leggiOra(testo)).toBeNull();
    },
  );

  it('scrive le ore senza zero davanti e la fine del giorno come 24:00', () => {
    expect(testoOra(0)).toBe('0:00');
    expect(testoOra(545)).toBe('9:05');
    expect(testoOra(1440)).toBe('24:00');
  });

  it.each([
    ['45', 45],
    ['45 min', 45],
    ['45min', 45],
    ["45'", 45],
    ['1h', 60],
    ['1 h 30', 90],
    ['1h30m', 90],
    ['1 ora e 30', 90],
    ['2 ore', 120],
    ['1:30', 90],
    ['8 h', 480],
  ])('legge la durata "%s"', (testo, minuti) => {
    expect(leggiDurata(testo)).toBe(minuti);
  });

  it.each(['', 'mezz’ora', '1:75', '1h75', '1.5', '-5', '1000'])(
    'rifiuta la durata "%s"',
    (testo) => {
      expect(leggiDurata(testo)).toBeNull();
    },
  );

  it('scrive la durata breve e per esteso', () => {
    expect(testoDurata(45)).toBe('45 min');
    expect(testoDurata(60)).toBe('1 h');
    expect(testoDurata(90)).toBe('1 h 30 min');
    expect(durataPerEsteso(45)).toBe('45 minuti');
    expect(durataPerEsteso(60)).toBe('1 ora');
    expect(durataPerEsteso(121)).toBe('2 ore e 1 minuto');
  });
});

describe('prezzo', () => {
  it.each([
    ['22', 2200],
    ['22,5', 2250],
    ['22.50', 2250],
    ['22,', 2200],
    [' 22 € ', 2200],
    ['0', 0],
    ['0,99', 99],
    // 0,1 + 0,2 in virgola mobile non fa 0,3: qui si conta in centesimi interi.
    ['0,30', 30],
    ['19,99', 1999],
    ['1000', 100000],
    // Il punto delle migliaia all'italiana.
    ['1.000', 100000],
    ['1.000,00', 100000],
  ])('legge "%s"', (testo, centesimi) => {
    expect(leggiPrezzo(testo)).toEqual({ ok: true, centesimi });
  });

  it.each([
    ['', 'Scrivi il prezzo, anche 0 se è gratis.'],
    ['22,505', 'Al massimo due cifre dopo la virgola, come 22,50.'],
    ['1.200', 'Il prezzo è troppo alto: controlla le cifre.'],
    // Col punto e tre cifre è il punto delle migliaia: 22.505 sono ventiduemila euro.
    ['22.505', 'Il prezzo è troppo alto: controlla le cifre.'],
    ['22,5050', 'Al massimo due cifre dopo la virgola, come 22,50.'],
    ['-5', 'Scrivi solo il numero, come 22 o 22,50.'],
    ['ventidue', 'Scrivi solo il numero, come 22 o 22,50.'],
    ['22,5,0', 'Scrivi solo il numero, come 22 o 22,50.'],
    ['1e3', 'Scrivi solo il numero, come 22 o 22,50.'],
    ['1000,01', 'Il prezzo è troppo alto: controlla le cifre.'],
  ])('rifiuta "%s" con un errore che dice cosa fare', (testo, errore) => {
    expect(leggiPrezzo(testo)).toEqual({ ok: false, errore });
  });

  it('si riscrive con la virgola e i centesimi solo se ci sono', () => {
    expect(testoPrezzo(2200)).toBe('22');
    expect(testoPrezzo(2250)).toBe('22,50');
    expect(testoPrezzo(5)).toBe('0,05');
  });

  it('il campo passa i centesimi, si riscrive uscendo e mostra l’errore solo dopo', async () => {
    const onCambia = jest.fn();
    await render(<CampoPrezzo etichetta="Prezzo" centesimi={2200} onCambia={onCambia} />);
    const campo = screen.getByLabelText('Prezzo');
    expect(campo.props.value).toBe('22');
    expect(campo.props.keyboardType).toBe('decimal-pad');
    await fireEvent.changeText(campo, '22.5');
    expect(onCambia).toHaveBeenLastCalledWith(2250);
    await fireEvent(campo, 'blur');
    expect(screen.getByLabelText('Prezzo').props.value).toBe('22,50');

    await fireEvent.changeText(campo, '22,505');
    expect(onCambia).toHaveBeenLastCalledWith(null);
    await fireEvent(campo, 'blur');
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Al massimo due cifre dopo la virgola, come 22,50.')).toBeTruthy();
  });

  it('segue il prezzo che cambia da fuori, ma non riscrive quello che si sta scrivendo', async () => {
    const { rerender } = await render(
      <CampoPrezzo etichetta="Prezzo" centesimi={null} onCambia={() => {}} />,
    );
    await rerender(<CampoPrezzo etichetta="Prezzo" centesimi={1800} onCambia={() => {}} />);
    expect(screen.getByLabelText('Prezzo').props.value).toBe('18');
    await fireEvent.changeText(screen.getByLabelText('Prezzo'), '22,5');
    await rerender(<CampoPrezzo etichetta="Prezzo" centesimi={2250} onCambia={() => {}} />);
    expect(screen.getByLabelText('Prezzo').props.value).toBe('22,5');
  });

  it('un campo nuovo e vuoto non mostra l’errore prima di averlo toccato', async () => {
    await render(<CampoPrezzo etichetta="Prezzo" centesimi={null} onCambia={() => {}} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

function OraDiProva({ iniziale = 540, passo }: { iniziale?: number; passo?: 5 | 15 }) {
  const [valore, setValore] = useState(iniziale);
  return <CampoOra etichetta="Apre" valore={valore} onCambia={setValore} passo={passo} />;
}

describe('campo dell’ora', () => {
  it('"+" e "−" cambiano di un quarto d’ora, con i nomi per lo screen reader', async () => {
    await render(<OraDiProva />);
    const campo = screen.getByLabelText('Apre');
    expect(campo.props.value).toBe('9:00');
    await fireEvent.press(screen.getByLabelText('Più 15 minuti, Apre'));
    expect(screen.getByLabelText('Apre').props.value).toBe('9:15');
    await fireEvent.press(screen.getByLabelText('Meno 15 minuti, Apre'));
    await fireEvent.press(screen.getByLabelText('Meno 15 minuti, Apre'));
    expect(screen.getByLabelText('Apre').props.value).toBe('8:45');
  });

  it('a 24:00 "+" è spento, a 0:00 "−" è spento', async () => {
    await render(<OraDiProva iniziale={1440} />);
    expect(screen.getByLabelText('Più 15 minuti, Apre')).toBeDisabled();
    expect(screen.getByLabelText('Meno 15 minuti, Apre')).toBeEnabled();
    await render(<OraDiProva iniziale={0} />);
    expect(screen.getByLabelText('Meno 15 minuti, Apre')).toBeDisabled();
  });

  it('scritta a mano: "1330" diventa 13:30 uscendo dal campo', async () => {
    await render(<OraDiProva />);
    const campo = screen.getByLabelText('Apre');
    await fireEvent.changeText(campo, '1330');
    await fireEvent(campo, 'blur');
    expect(screen.getByLabelText('Apre').props.value).toBe('13:30');
    expect(screen.queryByText(/Arrotondato/)).toBeNull();
  });

  it('fuori dal passo si arrotonda e lo dice, mai in silenzio', async () => {
    await render(<OraDiProva />);
    const campo = screen.getByLabelText('Apre');
    await fireEvent.changeText(campo, '9:20');
    await fireEvent(campo, 'submitEditing');
    expect(screen.getByLabelText('Apre').props.value).toBe('9:15');
    expect(screen.getByText('Arrotondato a 9:15: passi di 15 minuti.')).toBeTruthy();
  });

  it('con il passo di 5 minuti 9:20 resta 9:20', async () => {
    await render(<OraDiProva passo={5} />);
    const campo = screen.getByLabelText('Apre');
    await fireEvent.changeText(campo, '9:20');
    await fireEvent(campo, 'blur');
    expect(screen.getByLabelText('Apre').props.value).toBe('9:20');
  });

  it('un testo che non è un’ora torna al valore di prima e dice perché', async () => {
    await render(<OraDiProva />);
    const campo = screen.getByLabelText('Apre');
    await fireEvent.changeText(campo, '25:00');
    expect(screen.getByLabelText('Apre').props.value).toBe('25:00');
    await fireEvent(campo, 'blur');
    expect(screen.getByLabelText('Apre').props.value).toBe('9:00');
    expect(screen.getByText("Scrivi l'ora come 9:30. Resta 9:00.")).toBeTruthy();
  });

  it('le frecce della tastiera del sito fanno un passo', async () => {
    await render(<OraDiProva />);
    await fireEvent(screen.getByLabelText('Apre'), 'keyPress', { nativeEvent: { key: 'ArrowUp' } });
    expect(screen.getByLabelText('Apre').props.value).toBe('9:15');
    await fireEvent(screen.getByLabelText('Apre'), 'keyPress', {
      nativeEvent: { key: 'ArrowDown' },
    });
    await fireEvent(screen.getByLabelText('Apre'), 'keyPress', {
      nativeEvent: { key: 'ArrowDown' },
    });
    expect(screen.getByLabelText('Apre').props.value).toBe('8:45');
  });

  it('una freccia mentre si scrive parte dal valore scritto', async () => {
    await render(<OraDiProva />);
    await fireEvent.changeText(screen.getByLabelText('Apre'), '10');
    await fireEvent(screen.getByLabelText('Apre'), 'keyPress', {
      nativeEvent: { key: 'ArrowUp' },
      preventDefault: () => {},
    });
    expect(screen.getByLabelText('Apre').props.value).toBe('10:15');
  });

  it('se chi lo usa non accetta il valore, i tocchi dopo non saltano', async () => {
    const onCambia = jest.fn();
    await render(<CampoOra etichetta="Apre" valore={540} onCambia={onCambia} />);
    await fireEvent.press(screen.getByLabelText('Più 15 minuti, Apre'));
    await fireEvent.press(screen.getByLabelText('Più 15 minuti, Apre'));
    await fireEvent.press(screen.getByLabelText('Più 15 minuti, Apre'));
    expect(onCambia.mock.calls).toEqual([[555], [555], [555]]);
  });

  it('l’errore del server vince sull’avviso ed è letto subito', async () => {
    await render(
      <CampoOra etichetta="Chiude" valore={540} onCambia={() => {}} errore="Fasce accavallate." />,
    );
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Fasce accavallate.')).toHaveStyle({ color: tema.colori.pericolo });
    expect(screen.getByTestId('regolatore-contorno')).toHaveStyle({
      borderColor: tema.colori.pericolo,
      minHeight: tema.misura.campo,
    });
  });

  it('disattivato: non si scrive e i pulsanti non rispondono', async () => {
    const onCambia = jest.fn();
    await render(<CampoOra etichetta="Apre" valore={540} onCambia={onCambia} disattivato />);
    expect(screen.getByLabelText('Apre').props.editable).toBe(false);
    await fireEvent.press(screen.getByLabelText('Più 15 minuti, Apre'));
    expect(onCambia).not.toHaveBeenCalled();
  });
});

function DurataDiProva({ iniziale = 30 }: { iniziale?: number }) {
  const [valore, setValore] = useState(iniziale);
  return <CampoDurata etichetta="Durata" valore={valore} onCambia={setValore} />;
}

describe('campo della durata', () => {
  it('passi di 5 minuti, limiti del database, valore per esteso per lo screen reader', async () => {
    await render(<DurataDiProva iniziale={5} />);
    expect(screen.getByLabelText('Meno 5 minuti, Durata')).toBeDisabled();
    await fireEvent.press(screen.getByLabelText('Più 5 minuti, Durata'));
    const campo = screen.getByLabelText('Durata');
    expect(campo.props.value).toBe('10 min');
    expect(campo.props.accessibilityValue).toEqual({ text: '10 minuti' });
  });

  it('un valore giusto arriva subito, senza uscire dal campo; uno sbagliato solo all’uscita', async () => {
    const onCambia = jest.fn();
    await render(<CampoDurata etichetta="Durata" valore={30} onCambia={onCambia} />);
    const campo = screen.getByLabelText('Durata');
    await fireEvent.changeText(campo, '4');
    await fireEvent.changeText(campo, '45');
    expect(onCambia.mock.calls).toEqual([[45]]);
    await fireEvent.changeText(campo, '47');
    expect(onCambia.mock.calls).toEqual([[45]]);
    expect(screen.getByLabelText('Durata').props.value).toBe('47');
  });

  it('sotto i 240 punti (zoom del browser al 200%) il valore va sopra e "−" e "+" sotto: niente esce dallo schermo né si taglia', async () => {
    const finestraIniziale = ReactNative.Dimensions.get('window');
    const schermoIniziale = ReactNative.Dimensions.get('screen');
    const larghezzaMinima = (larghezza: number) => {
      const nuova = { width: larghezza, height: 844, scale: 3, fontScale: 1 };
      ReactNative.Dimensions.set({ window: nuova, screen: nuova });
    };
    try {
      larghezzaMinima(195);
      await render(<DurataDiProva />);
      expect(stileDi(screen.getByLabelText('Durata')).minWidth).toBe(0);
      // Il valore sta sopra, a tutta larghezza; "−" e "+" sotto, nella stessa riga.
      const contorno = screen.getByTestId('regolatore-contorno');
      expect(stileDi(contorno).flexDirection).toBe('column');
      const [primo] = contorno.children as { props: { accessibilityLabel?: string } }[];
      expect(primo?.props.accessibilityLabel).toBe('Durata');
      await act(async () => larghezzaMinima(320));
      expect(stileDi(screen.getByLabelText('Durata')).minWidth).toBeGreaterThan(0);
      expect(stileDi(screen.getByTestId('regolatore-contorno')).flexDirection).toBe('row');
    } finally {
      await act(async () =>
        ReactNative.Dimensions.set({ window: finestraIniziale, screen: schermoIniziale }),
      );
    }
  });

  it('oltre 480 minuti torna a 8 h e lo dice', async () => {
    await render(<DurataDiProva />);
    const campo = screen.getByLabelText('Durata');
    await fireEvent.changeText(campo, '600');
    await fireEvent(campo, 'blur');
    expect(screen.getByLabelText('Durata').props.value).toBe('8 h');
    expect(screen.getByText('Il massimo è 8 h.')).toBeTruthy();
  });

  it('sotto 5 minuti torna a 5 e lo dice', async () => {
    await render(<DurataDiProva />);
    const campo = screen.getByLabelText('Durata');
    await fireEvent.changeText(campo, '0');
    await fireEvent(campo, 'blur');
    expect(screen.getByLabelText('Durata').props.value).toBe('5 min');
    expect(screen.getByText('Il minimo è 5 min.')).toBeTruthy();
  });

  it('tenendo premuto "+" il valore scorre e si ferma al massimo', async () => {
    jest.useFakeTimers();
    try {
      await render(<DurataDiProva iniziale={460} />);
      await fireEvent(screen.getByLabelText('Più 5 minuti, Durata'), 'longPress');
      expect(screen.getByLabelText('Durata').props.value).toBe('7 h 45 min');
      await act(async () => {
        jest.advanceTimersByTime(ripetizione * 10);
      });
      expect(screen.getByLabelText('Durata').props.value).toBe('8 h');
      expect(attesaRipetizione).toBeGreaterThan(ripetizione);
    } finally {
      jest.useRealTimers();
    }
  });
});

const oggi = { anno: 2026, mese: 12, giorno: 13 };
const metriche = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

function IntervalloDiProva({ massimoGiorni }: { massimoGiorni?: number }) {
  const [intervallo, setIntervallo] = useState({
    dal: { anno: 2026, mese: 12, giorno: 24 },
    al: { anno: 2026, mese: 12, giorno: 28 },
  });
  return (
    <SafeAreaProvider initialMetrics={metriche}>
      <IntervalloDate
        {...intervallo}
        onCambia={setIntervallo}
        oggi={oggi}
        primo={oggi}
        massimoGiorni={massimoGiorni}
      />
    </SafeAreaProvider>
  );
}

describe('intervallo di date', () => {
  it('conti delle date senza ore: l’ora legale non sposta i giorni', () => {
    expect(aggiungiGiorni({ anno: 2027, mese: 3, giorno: 27 }, 2)).toEqual({
      anno: 2027,
      mese: 3,
      giorno: 29,
    });
    expect(
      giorniCompresi({ anno: 2027, mese: 3, giorno: 27 }, { anno: 2027, mese: 3, giorno: 29 }),
    ).toBe(3);
    expect(aggiungiGiorni({ anno: 2026, mese: 12, giorno: 31 }, 1)).toEqual({
      anno: 2027,
      mese: 1,
      giorno: 1,
    });
    expect(giornoBreve({ anno: 2026, mese: 12, giorno: 10 })).toBe('Gio 10 dicembre');
  });

  it('"Al" segue "Dal" quando l’intervallo non varrebbe più', () => {
    const intervallo = {
      dal: { anno: 2026, mese: 12, giorno: 24 },
      al: { anno: 2026, mese: 12, giorno: 28 },
    };
    expect(scegliGiorno(intervallo, 'dal', { anno: 2026, mese: 12, giorno: 30 }, 366).al).toEqual({
      anno: 2026,
      mese: 12,
      giorno: 30,
    });
    expect(scegliGiorno(intervallo, 'dal', { anno: 2026, mese: 12, giorno: 20 }, 366).al).toEqual(
      intervallo.al,
    );
    // Più lungo del massimo: "Al" torna su "Dal".
    expect(scegliGiorno(intervallo, 'dal', { anno: 2026, mese: 12, giorno: 20 }, 5).al).toEqual({
      anno: 2026,
      mese: 12,
      giorno: 20,
    });
  });

  it('mostra i due giorni e quanti sono, letti per esteso', async () => {
    await render(<IntervalloDiProva />);
    expect(screen.getByText('Gio 24 dicembre')).toBeTruthy();
    expect(screen.getByText('5 giorni')).toBeTruthy();
    expect(screen.getByLabelText('Dal, giovedì 24 dicembre 2026')).toBeTruthy();
    expect(screen.getByLabelText('Al, lunedì 28 dicembre 2026')).toBeTruthy();
  });

  it('nel calendario di "Al" i giorni prima di "Dal" sono spenti; scelto un giorno si chiude', async () => {
    await render(<IntervalloDiProva />);
    await fireEvent.press(screen.getByTestId('intervallo-al'));
    expect(screen.getByLabelText('Martedì 22 dicembre 2026')).toBeDisabled();
    expect(screen.getByLabelText('Giovedì 31 dicembre 2026')).toBeEnabled();
    await fireEvent.press(screen.getByLabelText('Giovedì 31 dicembre 2026'));
    expect(screen.getByText('8 giorni')).toBeTruthy();
    expect(screen.getByLabelText('Al, giovedì 31 dicembre 2026')).toBeTruthy();
  });

  it('chiudendosi, il pannello tiene titolo e giorno scelto di "Al"', async () => {
    await render(<IntervalloDiProva />);
    await fireEvent.press(screen.getByTestId('intervallo-al'));
    await fireEvent.press(screen.getByLabelText('Giovedì 31 dicembre 2026'));
    // Il pannello resta montato durante l'animazione di chiusura.
    expect(screen.queryByText('Dal giorno')).toBeNull();
    expect(
      screen.queryByRole('radio', { name: 'Giovedì 24 dicembre 2026', checked: true }),
    ).toBeNull();
  });

  it('nel calendario di "Dal" i giorni prima del primo ammesso sono spenti', async () => {
    await render(<IntervalloDiProva />);
    await fireEvent.press(screen.getByTestId('intervallo-dal'));
    expect(screen.getByLabelText('Sabato 12 dicembre 2026')).toBeDisabled();
    expect(screen.getByLabelText('Domenica 13 dicembre 2026, oggi')).toBeEnabled();
  });

  it('con il massimo, i giorni oltre sono spenti in "Al"', async () => {
    await render(<IntervalloDiProva massimoGiorni={5} />);
    await fireEvent.press(screen.getByTestId('intervallo-al'));
    expect(screen.getByLabelText('Lunedì 28 dicembre 2026')).toBeEnabled();
    expect(screen.getByLabelText('Martedì 29 dicembre 2026')).toBeDisabled();
  });

  it('i giorni del calendario nel pannello sono alti 44', async () => {
    await render(<IntervalloDiProva />);
    await fireEvent.press(screen.getByTestId('intervallo-dal'));
    expect(screen.getByTestId('giorno-15')).toHaveStyle({
      minHeight: tema.misura.areaToccabileMinima,
    });
  });
});

function stileDi(elemento: { props: { style?: unknown } }): {
  minWidth?: number;
  flexDirection?: string;
} {
  return Object.assign({}, ...[elemento.props.style].flat(Infinity).filter(Boolean));
}
