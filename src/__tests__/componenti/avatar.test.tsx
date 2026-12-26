import { fireEvent, render, screen } from '@testing-library/react-native';

import { Avatar, AvatarSkeleton, iniziali } from '@/components/avatar';
import { tema } from '@/theme';

describe('iniziali', () => {
  it.each([
    ['Luigi', 'L'],
    ['Marco Rossi', 'MR'],
    ['  maria   de luca ', 'ML'],
    ['élodie', 'É'],
    ["D'Amico Anna", 'DA'],
    ['😀 Gioia', '😀G'],
    ['', ''],
    ['   ', ''],
  ])('%j → %j', (nome, attese) => {
    expect(iniziali(nome)).toBe(attese);
  });
});

describe('Avatar', () => {
  it('senza foto mostra le iniziali; lo screen reader legge il nome', async () => {
    await render(<Avatar nome="Luigi" />);
    expect(screen.getByLabelText('Luigi')).toBeTruthy();
    expect(screen.getByText('L')).toBeTruthy();
    expect(screen.queryByTestId('avatar-foto')).toBeNull();
  });

  it('con la foto la mostra; se non si carica torna alle iniziali', async () => {
    await render(<Avatar nome="Dario Neri" foto="https://esempio.it/dario.jpg" />);
    const foto = screen.getByTestId('avatar-foto', { includeHiddenElements: true });
    expect(screen.queryByText('DN')).toBeNull();
    await fireEvent(foto, 'error', { nativeEvent: { error: 'rete' } });
    expect(screen.getByText('DN')).toBeTruthy();
  });

  it('selezionato: anello oro e stato letto dallo screen reader', async () => {
    await render(<Avatar testID="a" nome="Luigi" selezionato />);
    expect(screen.getByTestId('a')).toHaveStyle({ borderColor: tema.colori.oro });
    expect(screen.getByLabelText('Luigi')).toBeSelected();
  });

  it('non selezionato: niente anello visibile, ma stessa misura (niente salti)', async () => {
    await render(
      <>
        <Avatar testID="a" nome="Luigi" />
        <Avatar testID="b" nome="Luigi" selezionato />
      </>,
    );
    expect(screen.getByTestId('a')).toHaveStyle({ borderColor: 'transparent' });
    const larghezza = (id: string) =>
      (screen.getByTestId(id).props.style as { width: number }[])[0]?.width;
    expect(larghezza('a')).toBe(larghezza('b'));
  });

  it('con il testo grande le iniziali più larghe stanno nel cerchio, anche in quello piccolo', async () => {
    const { misura, testo } = tema;
    await render(
      <>
        <Avatar nome="Marco Wolf" misura={misura.avatarPiccolo} />
        <Avatar nome="Luca Galli" misura={misura.avatarGrande} />
      </>,
    );
    const scala = (iniziali: string) =>
      screen.getByText(iniziali).props.maxFontSizeMultiplier as number;
    // "MW" è larga 1,6 volte la misura del testo.
    expect(scala('MW') * (testo.riga.stile.fontSize ?? 0) * 1.6).toBeLessThanOrEqual(
      misura.avatarPiccolo,
    );
    expect(scala('MW')).toBeGreaterThan(1.3);
    expect(scala('LG')).toBe(2);
  });

  it('decorativo quando il nome è già scritto accanto', async () => {
    await render(<Avatar nome="Kevin" decorativo />);
    expect(screen.queryByLabelText('Kevin')).toBeNull();
  });

  it('lo skeleton è un cerchio della stessa misura', async () => {
    await render(<AvatarSkeleton />);
    expect(screen.getByTestId('skeleton', { includeHiddenElements: true })).toHaveStyle({
      width: tema.misura.avatar,
      height: tema.misura.avatar,
      borderRadius: tema.raggio.pillola,
    });
  });
});
