import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import {
  altezzaDueRighe,
  aspettoBlocco,
  BloccoAgenda,
  larghezzaOre,
  RigaOra,
  ZonaTratteggiata,
  type StatoBlocco,
} from '@/components/agenda';
import { tema } from '@/theme';

// L'ambiente dei test di React Native ha il testo di sistema al 200%: come fa la schermata, le
// altezze si scalano con il testo.
const scala = ReactNative.Dimensions.get('window').fontScale;
const quarto = tema.agenda.quarto * scala;

const base = {
  cliente: 'Mario Rossi',
  orario: '9:30',
  servizio: 'Taglio',
  etichetta: 'Mario Rossi, Taglio, dalle 9:30 alle 10:15',
} as const;

describe('BloccoAgenda', () => {
  it('alto abbastanza: nome sopra, ora e servizio sotto', async () => {
    await render(<BloccoAgenda {...base} stato="futuro" altezza={quarto * 3} testID="b" />);
    expect(screen.getByText('Mario Rossi', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('9:30 · Taglio', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('b')).toHaveStyle({
      height: quarto * 3,
      borderRadius: tema.raggio.blocco,
      backgroundColor: tema.colori.superficieAlta,
    });
  });

  it('un quarto d ora: tutto su una riga, e la riga ci sta', async () => {
    await render(<BloccoAgenda {...base} stato="futuro" altezza={quarto} testID="b" />);
    for (const pezzo of ['9:30', 'Mario Rossi', '· Taglio']) {
      expect(screen.getByText(pezzo, { includeHiddenElements: true })).toBeTruthy();
    }
    expect(screen.getByTestId('b')).toHaveStyle({ paddingVertical: 0, justifyContent: 'center' });
    expect(tema.testo.blocco.stile.lineHeight).toBeLessThanOrEqual(tema.agenda.quarto);
    expect(tema.testo.bloccoDettaglio.stile.lineHeight).toBeLessThanOrEqual(tema.agenda.quarto);
  });

  it.each([1, 1.5, 2, 3.1])(
    'testo al %s: due righe da 45 minuti in su, una sola fino a 30',
    (fattore) => {
      const q = tema.agenda.quarto * fattore;
      expect(q * 3).toBeGreaterThanOrEqual(altezzaDueRighe(fattore));
      expect(q * 2).toBeLessThan(altezzaDueRighe(fattore));
    },
  );

  it('più basso della soglia: una riga sola', async () => {
    await render(<BloccoAgenda {...base} stato="futuro" altezza={altezzaDueRighe(scala) - 1} />);
    expect(screen.queryByText('9:30 · Taglio', { includeHiddenElements: true })).toBeNull();
  });

  it.each<[StatoBlocco, keyof typeof tema.colori]>([
    ['futuro', 'superficieAlta'],
    ['inCorso', 'oro'],
    ['passato', 'superficie'],
    ['nonVenuto', 'pericoloSfondo'],
  ])('%s: fondo %s', async (stato, fondo) => {
    await render(<BloccoAgenda {...base} stato={stato} altezza={quarto * 3} testID="b" />);
    expect(screen.getByTestId('b')).toHaveStyle({ backgroundColor: tema.colori[fondo] });
  });

  it('non venuto lo scrive al posto del servizio', async () => {
    await render(<BloccoAgenda {...base} stato="nonVenuto" altezza={quarto * 3} />);
    expect(screen.getByText('9:30 · Non venuto', { includeHiddenElements: true })).toBeTruthy();
  });

  it('fuori orario: bordo tratteggiato e icona; fisso: icona delle frecce', async () => {
    await render(
      <BloccoAgenda {...base} stato="futuro" altezza={quarto * 3} fuoriOrario fisso testID="b" />,
    );
    expect(screen.getByTestId('b')).toHaveStyle({
      borderStyle: 'dashed',
      borderColor: tema.colori.bordoForte,
      paddingRight: tema.spazio.xs + 2 * (tema.agenda.icona + tema.spazio.xxs),
    });
    expect(screen.getByTestId('icona-errore', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('icona-sincronizza', { includeHiddenElements: true })).toBeTruthy();
  });

  it('senza azione è un solo elemento per lo screen reader, con l etichetta completa', async () => {
    await render(<BloccoAgenda {...base} stato="futuro" altezza={quarto * 3} testID="b" />);
    expect(screen.getByLabelText(base.etichetta)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('con un azione è un pulsante', async () => {
    const tocco = jest.fn();
    await render(<BloccoAgenda {...base} stato="futuro" altezza={quarto * 3} onPress={tocco} />);
    await fireEvent.press(screen.getByRole('button', { name: base.etichetta }));
    expect(tocco).toHaveBeenCalledTimes(1);
  });

  it('i colori del testo si leggono sul fondo di ogni stato', () => {
    // Gli abbinamenti sono provati in tema.test.ts: qui solo che lo stato usa quelli.
    expect(aspettoBlocco.inCorso).toEqual({
      fondo: 'oro',
      nome: 'suOro',
      dettaglio: 'suOroSecondario',
    });
  });
});

describe('ZonaTratteggiata', () => {
  it('con la scritta e il nome per lo screen reader', async () => {
    await render(
      <ZonaTratteggiata
        altezza={quarto * 4}
        scritta="Pausa"
        etichetta="Pausa dalle 13:00 alle 14:00"
        testID="z"
      />,
    );
    expect(screen.getByLabelText('Pausa dalle 13:00 alle 14:00')).toBeTruthy();
    expect(screen.getByText('Pausa', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('z')).toHaveStyle({
      height: quarto * 4,
      backgroundColor: tema.colori.sfondoProfondo,
    });
  });

  it('troppo bassa per la scritta: solo il tratteggio', async () => {
    await render(<ZonaTratteggiata altezza={tema.spazio.xs * scala} scritta="Pausa" />);
    expect(screen.queryByText('Pausa', { includeHiddenElements: true })).toBeNull();
  });

  it('due zone nella stessa pagina hanno motivi con id diversi', async () => {
    const { toJSON } = await render(
      <>
        <ZonaTratteggiata altezza={quarto} />
        <ZonaTratteggiata altezza={quarto} />
      </>,
    );
    const ids = JSON.stringify(toJSON()).match(/"name":"tratteggio[A-Za-z0-9]+"/g) ?? [];
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  it('senza etichetta è nascosta allo screen reader', async () => {
    await render(<ZonaTratteggiata altezza={quarto} testID="z" />);
    expect(screen.queryByTestId('z')).toBeNull();
    expect(screen.getByTestId('z', { includeHiddenElements: true })).toBeTruthy();
  });
});

describe('RigaOra', () => {
  it('la colonna delle ore cresce con il testo fino al 200%, poi si ferma', () => {
    expect(larghezzaOre(1)).toBe(tema.agenda.colonnaOre);
    expect(larghezzaOre(2)).toBe(tema.agenda.colonnaOre * 2);
    expect(larghezzaOre(3.1)).toBe(tema.agenda.colonnaOre * 2);
    expect(larghezzaOre(0.8)).toBe(tema.agenda.colonnaOre);
  });

  it('con l ora scritta nella colonna delle ore', async () => {
    await render(<RigaOra ora="10:42" />);
    expect(screen.getByLabelText('Adesso, 10:42')).toBeTruthy();
    expect(screen.getByText('10:42', { includeHiddenElements: true })).toHaveStyle({
      color: tema.colori.oro,
      width: larghezzaOre(scala) - tema.agenda.puntoOra,
    });
  });

  it('senza ora è solo un segno, nascosto allo screen reader', async () => {
    await render(<RigaOra testID="r" />);
    expect(screen.queryByTestId('r')).toBeNull();
  });
});
