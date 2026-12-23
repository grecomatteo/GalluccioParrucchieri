import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { CartaFedelta, type PropsCartaFedelta } from '@/components/carta-fedelta';
import { tema } from '@/theme';

const nascosti = { includeHiddenElements: true } as const;

function carta(props: Partial<PropsCartaFedelta> = {}) {
  return (
    <CartaFedelta
      larghezza={350}
      nome="Marco Rossi"
      numero={482}
      timbri={8}
      totale={10}
      premio={{ sconto: 20, testo: 'su un prodotto a scelta tra quelli in salone' }}
      lato="fronte"
      {...props}
    />
  );
}

const presi = () => screen.queryAllByTestId('timbro-preso', nascosti);
const daPrendere = () => screen.queryAllByTestId('timbro-da-prendere', nascosti);

describe('CartaFedelta, fronte', () => {
  it('timbri presi e da prendere, sconto sull’ultimo, nome e numero', async () => {
    await render(carta());
    expect(presi()).toHaveLength(8);
    expect(daPrendere()).toHaveLength(2);
    expect(screen.getAllByText('-20%', nascosti)).toHaveLength(1);
    expect(screen.getByText('Marco Rossi', nascosti)).toBeTruthy();
    expect(screen.getByText('N° 0482', nascosti)).toBeTruthy();
  });

  it('lo screen reader legge una frase sola', async () => {
    await render(carta());
    expect(
      screen.getByRole('image', {
        name: 'Carta fedeltà, 8 timbri su 10. Mancano 2 timbri allo sconto.',
      }),
    ).toBeTruthy();
    expect(screen.queryByText('Marco Rossi')).toBeNull();
  });

  it.each([4, 5, 7, 12])('con %i timbri da raccogliere', async (totale) => {
    await render(carta({ timbri: 3, totale }));
    expect(presi()).toHaveLength(3);
    expect(daPrendere()).toHaveLength(totale - 3);
  });

  it('piena, e con più timbri del dovuto, non esce dal conto', async () => {
    await render(carta({ timbri: 14 }));
    expect(presi()).toHaveLength(10);
    expect(daPrendere()).toHaveLength(0);
    expect(screen.getByText('10', nascosti)).toBeTruthy();
  });

  it('un nome lunghissimo si ferma a due righe', async () => {
    const nome = 'Massimiliano Bartolomeo Della Valle Di Montecorvino Rovella';
    await render(carta({ nome, larghezza: 240 }));
    expect(screen.getByText(nome, nascosti).props.numberOfLines).toBe(2);
  });

  it('scala con la larghezza ma non con il testo di sistema: le parole stanno anche sotto', async () => {
    await render(carta({ larghezza: 240 }));
    expect(screen.getByTestId('carta-fedelta')).toHaveStyle({ width: 240, height: 162 });
    expect(screen.getByText('Marco Rossi', nascosti).props.maxFontSizeMultiplier).toBe(1);
    expect(screen.getByText('Marco Rossi', nascosti)).toHaveStyle({
      fontSize: tema.testo.etichetta.stile.fontSize,
    });
  });

  it('senza sconto conosciuto l’ultimo timbro resta vuoto', async () => {
    await render(carta({ premio: null }));
    expect(screen.queryByText(/%/, nascosti)).toBeNull();
  });
});

describe('CartaFedelta, retro', () => {
  it('quanti timbri mancano e cosa si ottiene', async () => {
    await render(carta({ lato: 'retro' }));
    expect(screen.getByText('2', nascosti)).toBeTruthy();
    expect(screen.getByText('Timbri allo sconto', nascosti)).toBeTruthy();
    expect(
      screen.getByText('20% di sconto su un prodotto a scelta tra quelli in salone.', nascosti),
    ).toBeTruthy();
    expect(presi()).toHaveLength(0);
  });

  it('un timbro solo è al singolare', async () => {
    await render(carta({ lato: 'retro', timbri: 9 }));
    expect(screen.getByText('Timbro allo sconto', nascosti)).toBeTruthy();
  });

  it('piena mostra lo sconto e quello che riceve, leggibile dallo screen reader', async () => {
    await render(carta({ lato: 'retro', timbri: 10, retro: <Text>QR</Text> }));
    expect(screen.getByText('Sconto pronto', nascosti)).toBeTruthy();
    expect(screen.getByText('-20%', nascosti)).toBeTruthy();
    expect(
      screen.getByText('Su un prodotto a scelta tra quelli in salone.', nascosti),
    ).toBeTruthy();
    expect(screen.getByText('QR')).toBeTruthy();
    expect(screen.getByRole('image', { name: /Lo sconto è pronto/ })).toBeTruthy();
  });

  it('prima dello sconto non mostra il QR', async () => {
    await render(carta({ lato: 'retro', timbri: 9, retro: <Text>QR</Text> }));
    expect(screen.queryByText('QR', nascosti)).toBeNull();
  });
});
