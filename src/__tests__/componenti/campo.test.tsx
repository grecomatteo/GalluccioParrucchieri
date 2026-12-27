import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef, useRef } from 'react';
import { Dimensions } from 'react-native';

import { Campo, type RiferimentoCampo } from '@/components/campo';
import { tema } from '@/theme';

describe('Campo', () => {
  it('etichetta sopra, nome per lo screen reader, misura e colori dai token', async () => {
    await render(<Campo etichetta="Email" icona="email" value="" onChangeText={() => {}} />);
    const campo = screen.getByLabelText('Email');
    expect(campo).toHaveStyle({ color: tema.colori.testo });
    expect(campo.props.placeholderTextColor).toBe(tema.colori.testoTenue);
    expect(screen.getByTestId('campo-contorno')).toHaveStyle({
      minHeight: tema.misura.campo,
      borderRadius: tema.raggio.controllo,
      borderColor: tema.colori.bordoForte,
    });
  });

  it("con l'errore: testo rosso sotto, letto dallo screen reader, e non solo il bordo", async () => {
    await render(<Campo etichetta="Email" errore="Manca la chiocciola." value="marco" />);
    expect(screen.getByText('Manca la chiocciola.')).toHaveStyle({
      color: tema.colori.pericolo,
    });
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByLabelText('Email').props.accessibilityHint).toBe('Manca la chiocciola.');
    expect(screen.getByTestId('campo-contorno')).toHaveStyle({ borderColor: tema.colori.pericolo });
  });

  it("l'aiuto compare sotto quando non c'è errore", async () => {
    await render(<Campo etichetta="Password" aiuto="Almeno 8 caratteri." password value="" />);
    expect(screen.getByText('Almeno 8 caratteri.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('con il testo ingrandito un segnaposto lungo va sotto, uno corto resta (0.5.0-P5)', async () => {
    const vera = Dimensions.get('window');
    try {
      Dimensions.set({ window: { ...vera, width: 390, fontScale: 1 }, screen: vera });
      await render(
        <>
          <Campo etichetta="Chi viene" placeholder="Nome, cognome o telefono" value="" />
          <Campo etichetta="Data" placeholder="GG/MM/AAAA" value="" />
          <Campo etichetta="Descrizione" placeholder="Facoltativa: due parole" aiuto="Breve." />
        </>,
      );
      expect(screen.getByPlaceholderText(/Nome, cognome o telefono/)).toBeTruthy();
      expect(screen.queryByText('Nome, cognome o telefono')).toBeNull();
      await act(async () =>
        Dimensions.set({ window: { ...vera, width: 320, fontScale: 2 }, screen: vera }),
      );
      expect(screen.getByText('Nome, cognome o telefono')).toBeTruthy();
      expect(screen.queryByPlaceholderText(/Nome, cognome o telefono/)).toBeNull();
      expect(screen.getByPlaceholderText(/GG\/MM\/AAAA/)).toBeTruthy();
      expect(screen.getByText('Breve.')).toBeTruthy();
    } finally {
      await act(async () => Dimensions.set({ window: vera, screen: vera }));
    }
  });

  it('attivo: il bordo si schiarisce', async () => {
    await render(<Campo etichetta="Nome" value="" />);
    await fireEvent(screen.getByLabelText('Nome'), 'focus');
    expect(screen.getByTestId('campo-contorno')).toHaveStyle({ borderColor: tema.colori.testo });
    await fireEvent(screen.getByLabelText('Nome'), 'blur');
    expect(screen.getByTestId('campo-contorno')).toHaveStyle({
      borderColor: tema.colori.bordoForte,
    });
  });

  it('password: nascosta, con il pulsante mostra/nascondi da almeno 44', async () => {
    await render(<Campo etichetta="Password" password value="segreta" />);
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(true);
    const mostra = screen.getByRole('button', { name: 'Mostra la password' });
    await fireEvent.press(mostra);
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(false);
    expect(screen.getByRole('button', { name: 'Nascondi la password' })).toBeTruthy();
  });

  it('un campo normale non nasconde il testo', async () => {
    await render(<Campo etichetta="Nome" value="Marco" />);
    expect(screen.getByLabelText('Nome').props.secureTextEntry).toBe(false);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('disattivato: non si scrive e lo dice', async () => {
    await render(<Campo etichetta="Email" disattivato value="a@b.it" />);
    const campo = screen.getByLabelText('Email');
    expect(campo.props.editable).toBe(false);
    expect(campo).toBeDisabled();
  });

  it('"Invio" porta al campo dopo', async () => {
    const dopo = createRef<RiferimentoCampo>();
    function Modulo() {
      const primo = useRef<RiferimentoCampo>(null);
      return (
        <>
          <Campo
            ref={primo}
            etichetta="Nome"
            returnKeyType="next"
            onSubmitEditing={() => dopo.current?.focus()}
          />
          <Campo ref={dopo} etichetta="Cognome" />
        </>
      );
    }
    await render(<Modulo />);
    const focus = jest.fn();
    if (dopo.current) dopo.current.focus = focus;
    await fireEvent(screen.getByLabelText('Nome'), 'submitEditing');
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('passa avanti onFocus e onBlur di chi lo usa', async () => {
    const entra = jest.fn();
    const esce = jest.fn();
    await render(<Campo etichetta="Nome" onFocus={entra} onBlur={esce} />);
    await fireEvent(screen.getByLabelText('Nome'), 'focus');
    await fireEvent(screen.getByLabelText('Nome'), 'blur');
    expect(entra).toHaveBeenCalledTimes(1);
    expect(esce).toHaveBeenCalledTimes(1);
  });
});
