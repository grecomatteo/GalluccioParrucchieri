import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { BarraLaterale } from '@/components/barra-laterale';
import { etichettaGiorno, MiniCalendario, titoloMese } from '@/components/mini-calendario';
import {
  leggiData,
  meseVicino,
  settimaneDelMese,
  testoData,
} from '@/components/mini-calendario/mese';
import { tema } from '@/theme';

describe('conti del mese', () => {
  it('dicembre 2026 comincia di martedì e ha 31 giorni in cinque settimane', () => {
    const settimane = settimaneDelMese({ anno: 2026, mese: 12 });
    expect(settimane[0]).toEqual([null, 1, 2, 3, 4, 5, 6]);
    expect(settimane).toHaveLength(5);
    expect(settimane.at(-1)).toEqual([28, 29, 30, 31, null, null, null]);
  });

  it('febbraio 2027 comincia di lunedì: quattro settimane piene', () => {
    expect(settimaneDelMese({ anno: 2027, mese: 2 })).toHaveLength(4);
  });

  it('un mese che comincia di domenica ha sei settimane (agosto 2027)', () => {
    const settimane = settimaneDelMese({ anno: 2027, mese: 8 });
    expect(settimane[0]).toEqual([null, null, null, null, null, null, 1]);
    expect(settimane).toHaveLength(6);
  });

  it('febbraio bisestile ha il 29 (2028)', () => {
    expect(settimaneDelMese({ anno: 2028, mese: 2 }).flat()).toContain(29);
    expect(settimaneDelMese({ anno: 2027, mese: 2 }).flat()).not.toContain(29);
  });

  it('il mese prima e dopo passano l’anno', () => {
    expect(meseVicino({ anno: 2026, mese: 12 }, 1)).toEqual({ anno: 2027, mese: 1 });
    expect(meseVicino({ anno: 2027, mese: 1 }, -1)).toEqual({ anno: 2026, mese: 12 });
    expect(meseVicino({ anno: 2026, mese: 3 }, -14)).toEqual({ anno: 2025, mese: 1 });
  });

  it('la data diventa testo e torna indietro', () => {
    const data = { anno: 2026, mese: 3, giorno: 29 };
    expect(testoData(data)).toBe('2026-03-29');
    expect(leggiData('2026-03-29')).toEqual(data);
  });

  it.each([
    ['31 febbraio', '2027-02-31'],
    ['29 febbraio non bisestile', '2027-02-29'],
    ['mese 13', '2026-13-01'],
    ['giorno 0', '2026-12-00'],
    ['anno assurdo', '9999-01-01'],
    ['formato diverso', '10/12/2026'],
    ['con altro dopo', '2026-12-10T00:00'],
    ['vuoto', ''],
    ['più valori nell’indirizzo', ['2026-12-10', '2026-12-11']],
    ['niente', undefined],
  ])('rifiuta %s', (_nome, valore) => {
    expect(leggiData(valore)).toBeNull();
  });
});

describe('MiniCalendario', () => {
  const oggi = { anno: 2026, mese: 12, giorno: 10 };

  async function mostra(selezionato = oggi) {
    const onSeleziona = jest.fn();
    const onCambiaMese = jest.fn();
    await render(
      <MiniCalendario
        mese={{ anno: 2026, mese: 12 }}
        oggi={oggi}
        selezionato={selezionato}
        onSeleziona={onSeleziona}
        onCambiaMese={onCambiaMese}
      />,
    );
    return { onSeleziona, onCambiaMese };
  }

  it('dice il mese e legge ogni giorno per esteso, con oggi', async () => {
    await mostra();
    expect(screen.getByText('Dicembre 2026')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Giovedì 10 dicembre 2026, oggi' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Venerdì 11 dicembre 2026' })).not.toBeChecked();
    expect(screen.getAllByRole('radio')).toHaveLength(31);
  });

  it('sotto i 240 punti il calendario grande arriva ai bordi: i giorni restano di almeno 24 punti', async () => {
    const finestraIniziale = ReactNative.Dimensions.get('window');
    const schermoIniziale = ReactNative.Dimensions.get('screen');
    const larghezza = (width: number) => {
      const nuova = { width, height: 844, scale: 3, fontScale: 1 };
      ReactNative.Dimensions.set({ window: nuova, screen: nuova });
    };
    const stile = () => Object.assign({}, ...[screen.getByTestId('calendario').props.style].flat());
    try {
      larghezza(195);
      await render(
        <MiniCalendario
          testID="calendario"
          mese={{ anno: 2026, mese: 12 }}
          oggi={oggi}
          selezionato={oggi}
          onSeleziona={jest.fn()}
          onCambiaMese={jest.fn()}
          grande
        />,
      );
      expect(stile()).toMatchObject({ marginHorizontal: -tema.spazio.margineSchermata });
      await act(async () => larghezza(320));
      expect(stile()).toMatchObject({ marginHorizontal: 0 });
    } finally {
      await act(async () =>
        ReactNative.Dimensions.set({ window: finestraIniziale, screen: schermoIniziale }),
      );
    }
  });

  it('un tocco sceglie il giorno', async () => {
    const { onSeleziona } = await mostra();
    await fireEvent.press(screen.getByRole('radio', { name: 'Martedì 15 dicembre 2026' }));
    expect(onSeleziona).toHaveBeenCalledWith({ anno: 2026, mese: 12, giorno: 15 });
  });

  it('le frecce cambiano mese', async () => {
    const { onCambiaMese } = await mostra();
    await fireEvent.press(screen.getByRole('button', { name: 'Mese successivo' }));
    expect(onCambiaMese).toHaveBeenLastCalledWith({ anno: 2027, mese: 1 });
    await fireEvent.press(screen.getByRole('button', { name: 'Mese precedente' }));
    expect(onCambiaMese).toHaveBeenLastCalledWith({ anno: 2026, mese: 11 });
  });

  it('nomi del mese e del giorno', () => {
    expect(titoloMese({ anno: 2027, mese: 1 })).toBe('Gennaio 2027');
    expect(etichettaGiorno({ anno: 2026, mese: 3, giorno: 29 }, oggi)).toBe(
      'Domenica 29 marzo 2026',
    );
  });
});

describe('BarraLaterale', () => {
  const voci = [
    { chiave: 'agenda', nome: 'Agenda', icona: 'data' },
    { chiave: 'salone', nome: 'Salone', icona: 'salone' },
  ] as const;

  it('mostra le voci come schede, segna quella attiva e dice quale si tocca', async () => {
    const onSeleziona = jest.fn();
    await render(
      <BarraLaterale voci={voci} attiva="agenda" onSeleziona={onSeleziona} marchio={null} />,
    );
    expect(screen.getByRole('tab', { name: 'Agenda' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Salone' })).not.toBeSelected();
    await fireEvent.press(screen.getByRole('tab', { name: 'Salone' }));
    expect(onSeleziona).toHaveBeenCalledWith('salone');
  });
});
