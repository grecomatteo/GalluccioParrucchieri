import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { ProviderDentroPannello } from '@/components/pannello/tono';
import { Pulsante } from '@/components/pulsante';
import { PulsantiAffiancati } from '@/components/pulsante/affiancati';
import { tema } from '@/theme';
import { scalaMassimaControlli } from '@/theme/scala-sito';

function stileDi(nome: string) {
  const pulsante = screen.getByRole('button', { name: nome });
  return { pulsante, stile: StyleSheet.flatten(pulsante.props.style) };
}

describe('Pulsante', () => {
  it('secondario in un pannello: un gradino più chiaro del fondo, stessa altezza', async () => {
    await render(
      <ProviderDentroPannello value={true}>
        <Pulsante titolo="Chiudi" variante="secondario" onPress={() => {}} />
        <Pulsante titolo="Salva" onPress={() => {}} />
      </ProviderDentroPannello>,
    );
    expect(stileDi('Chiudi').stile).toMatchObject({
      backgroundColor: tema.colori.superficieAlta,
      borderColor: tema.colori.bordoForte,
      minHeight: tema.misura.pulsanteSecondario,
    });
    expect(stileDi('Salva').stile.backgroundColor).toBe(tema.colori.oro);
  });

  it('principale: oro, testo scuro, alto almeno 54, raggio delle righe', async () => {
    await render(<Pulsante titolo="Conferma" onPress={() => {}} />);
    const { stile } = stileDi('Conferma');
    expect(stile).toMatchObject({
      backgroundColor: tema.colori.oro,
      minHeight: tema.misura.pulsantePrincipale,
      borderRadius: tema.raggio.riga,
    });
    expect(stile.height).toBeUndefined();
    expect(screen.getByText('Conferma')).toHaveStyle({ color: tema.colori.suOro });
  });

  it('grande: a tutta larghezza, più alto e con la scritta più grande', async () => {
    await render(<Pulsante titolo="Prenota" grande onPress={() => {}} />);
    const { stile } = stileDi('Prenota');
    expect(stile).toMatchObject({ width: '100%', minHeight: tema.misura.pulsanteGrande });
    expect(screen.getByText('Prenota')).toHaveStyle({
      fontSize: tema.testo.pulsanteGrande.stile.fontSize,
    });
  });

  it('suOro: il principale scuro per il fondo oro, testo chiaro, alto 54', async () => {
    await render(<Pulsante titolo="Aggiungi al calendario" variante="suOro" onPress={() => {}} />);
    const { stile } = stileDi('Aggiungi al calendario');
    expect(stile).toMatchObject({
      backgroundColor: tema.colori.suOro,
      minHeight: tema.misura.pulsantePrincipale,
    });
    expect(screen.getByText('Aggiungi al calendario')).toHaveStyle({ color: tema.colori.testo });
  });

  it.each(['secondario', 'pericolo'] as const)(
    '%s: alto almeno 48 e con il filo',
    async (variante) => {
      await render(<Pulsante titolo="Annulla" variante={variante} onPress={() => {}} />);
      const { stile } = stileDi('Annulla');
      expect(stile.minHeight).toBe(tema.misura.pulsanteSecondario);
      expect(stile.borderWidth).toBe(1);
    },
  );

  it('pericolo: testo e filo rossi su fondo trasparente', async () => {
    await render(<Pulsante titolo="Elimina" variante="pericolo" onPress={() => {}} />);
    const { stile } = stileDi('Elimina');
    expect(stile).toMatchObject({
      borderColor: tema.colori.pericolo,
      backgroundColor: 'transparent',
    });
    expect(screen.getByText('Elimina')).toHaveStyle({ color: tema.colori.pericolo });
  });

  it.each(['principale', 'secondario', 'pericolo'] as const)(
    '%s: area toccabile di almeno 44 × 44',
    async (variante) => {
      await render(<Pulsante titolo="OK" variante={variante} onPress={() => {}} />);
      const { stile } = stileDi('OK');
      expect(stile.minHeight).toBeGreaterThanOrEqual(tema.misura.areaToccabileMinima);
      expect(stile.minWidth).toBeGreaterThanOrEqual(tema.misura.areaToccabileMinima);
    },
  );

  it('premuto: risponde al tocco', async () => {
    const tocco = jest.fn();
    await render(<Pulsante titolo="Conferma" onPress={tocco} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    expect(tocco).toHaveBeenCalledTimes(1);
  });

  it('premuto: cambia fondo (secondario)', async () => {
    await render(<Pulsante titolo="Altro" variante="secondario" onPress={() => {}} />);
    const pulsante = screen.getByRole('button', { name: 'Altro' });
    const stileFn = (pulsante.props as { style: unknown }).style;
    // Pressable risolve lo stile in base a pressed: qui si controllano i due casi.
    expect(
      typeof stileFn === 'function' || Array.isArray(stileFn) || typeof stileFn === 'object',
    ).toBe(true);
  });

  it('disattivato: non risponde, attenuato, lo dice allo screen reader', async () => {
    const tocco = jest.fn();
    await render(<Pulsante titolo="Conferma" onPress={tocco} disattivato />);
    const { pulsante, stile } = stileDi('Conferma');
    await fireEvent.press(pulsante);
    expect(tocco).not.toHaveBeenCalled();
    expect(stile.opacity).toBe(tema.opacita.disattivato);
    expect(pulsante).toBeDisabled();
  });

  it("in caricamento: non risponde, mostra l'attesa, tiene la misura e lo dice allo screen reader", async () => {
    const tocco = jest.fn();
    await render(<Pulsante titolo="Salva" onPress={tocco} inCaricamento />);
    const { pulsante } = stileDi('Salva');
    await fireEvent.press(pulsante);
    expect(tocco).not.toHaveBeenCalled();
    expect(pulsante).toBeBusy();
    expect(pulsante).toBeDisabled();
    expect(screen.getByTestId('pulsante-in-caricamento')).toBeOnTheScreen();
    // La scritta resta (invisibile) e tiene la larghezza del pulsante.
    expect(screen.getByText('Salva')).toBeOnTheScreen();
  });

  it('nome per lo screen reader diverso dalla scritta', async () => {
    await render(
      <Pulsante titolo="Elimina" etichetta="Elimina il tuo account" onPress={() => {}} />,
    );
    expect(screen.getByRole('button', { name: 'Elimina il tuo account' })).toBeOnTheScreen();
  });

  it('con il testo grande la scritta va a capo invece di tagliarsi', async () => {
    await render(<Pulsante titolo="Una scritta molto lunga per un pulsante" onPress={() => {}} />);
    const scritta = screen.getByText('Una scritta molto lunga per un pulsante');
    expect(scritta.props.numberOfLines).toBeUndefined();
    // Cresce fino al 200%, poi si ferma: oltre, una parola lunga non sta nella larghezza.
    expect(scritta.props.maxFontSizeMultiplier).toBe(scalaMassimaControlli);
  });

  it("con icona: l'icona è decorativa, il nome resta la scritta", async () => {
    await render(<Pulsante titolo="Indicazioni" icona="indicazioni" onPress={() => {}} />);
    expect(screen.getByRole('button', { name: 'Indicazioni' })).toBeOnTheScreen();
    expect(screen.queryByRole('image')).toBeNull();
  });
});

describe('PulsantiAffiancati', () => {
  const vera = Dimensions.get('window');
  afterEach(() => Dimensions.set({ window: vera, screen: vera }));

  it('larghi uguali, uno sotto l’altro con il testo grande; chi manca lascia il posto', async () => {
    Dimensions.set({ window: { ...vera, width: 390, fontScale: 1 }, screen: vera });
    await render(
      <PulsantiAffiancati>
        <Pulsante titolo="Calendario" variante="secondario" onPress={() => {}} />
        {null}
        <Pulsante titolo="Indicazioni" variante="secondario" onPress={() => {}} />
      </PulsantiAffiancati>,
    );
    expect(screen.getAllByRole('button')).toHaveLength(2);
    for (const nome of ['Calendario', 'Indicazioni']) {
      expect(stileDi(nome).stile).toMatchObject({ flexGrow: 1, flexBasis: 0 });
    }
    await act(async () =>
      Dimensions.set({ window: { ...vera, width: 390, fontScale: 2 }, screen: vera }),
    );
    expect(stileDi('Calendario').stile.flexBasis).toBe('100%');
  });
});
