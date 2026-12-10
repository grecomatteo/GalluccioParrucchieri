import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { CampoCodice, cifreCodice, soloCifre } from '@/components/campo-codice';
import { tema } from '@/theme';
import { contrasto } from '@/theme/conversioni';

describe('soloCifre', () => {
  it.each([
    ['482913', '482913'],
    ['482 913', '482913'],
    ['48-29-13', '482913'],
    ['Il tuo codice è 482913.', '482913'],
    ['4829131234', '482913'],
    ['abc', ''],
    ['', ''],
    ['٤٨٢', ''],
  ])('%j → %j', (testo, atteso) => {
    expect(soloCifre(testo)).toBe(atteso);
  });
});

function Prova({ onCompleto = () => {} }: { onCompleto?: (codice: string) => void }) {
  const [valore, setValore] = useState('');
  return <CampoCodice valore={valore} onCambia={setValore} onCompleto={onCompleto} />;
}

describe('CampoCodice', () => {
  it('un solo campo per lo screen reader, con il suggerimento del codice della tastiera', async () => {
    await render(<Prova />);
    const campo = screen.getByLabelText(`Codice di ${cifreCodice} cifre`);
    expect(campo.props.textContentType).toBe('oneTimeCode');
    expect(campo.props.autoComplete).toBe('one-time-code');
    expect(campo.props.keyboardType).toBe('number-pad');
  });

  it('sei caselle; le cifre scritte compaiono una per casella', async () => {
    await render(<Prova />);
    await fireEvent.changeText(screen.getByTestId('campo-codice'), '482');
    for (let i = 0; i < cifreCodice; i++) {
      expect(
        screen.getByTestId(`codice-casella-${i}`, { includeHiddenElements: true }),
      ).toBeTruthy();
    }
    expect(screen.getByText('4', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('2', { includeHiddenElements: true })).toBeTruthy();
  });

  it('incollato con spazi o parole: tiene le cifre e avvisa che è completo, una volta', async () => {
    const completo = jest.fn();
    await render(<Prova onCompleto={completo} />);
    await fireEvent.changeText(screen.getByTestId('campo-codice'), 'Codice: 482 913');
    expect(completo).toHaveBeenCalledWith('482913');
    await fireEvent.changeText(screen.getByTestId('campo-codice'), '482913');
    expect(completo).toHaveBeenCalledTimes(1);
  });

  it('cancellando torna incompleto, e ricompletato avvisa di nuovo', async () => {
    const completo = jest.fn();
    await render(<Prova onCompleto={completo} />);
    const campo = screen.getByTestId('campo-codice');
    await fireEvent.changeText(campo, '482913');
    await fireEvent.changeText(campo, '48291');
    await fireEvent.changeText(campo, '482914');
    expect(completo).toHaveBeenLastCalledWith('482914');
    expect(completo).toHaveBeenCalledTimes(2);
  });

  it('anche le caselle vuote si vedono: filo bordo-forte, almeno 3:1 sul fondo del campo', async () => {
    await render(<CampoCodice valore="48" onCambia={() => {}} />);
    for (const indice of [0, 1, 2, 5]) {
      expect(
        screen.getByTestId(`codice-casella-${indice}`, { includeHiddenElements: true }),
      ).toHaveStyle({
        borderColor: tema.colori.bordoForte,
      });
    }
    expect(contrasto(tema.colori.bordoForte, tema.colori.superficie)).toBeGreaterThanOrEqual(3);
  });

  it('la casella dove si scrive è in oro mentre il campo è attivo', async () => {
    await render(<Prova />);
    const campo = screen.getByTestId('campo-codice');
    await fireEvent.changeText(campo, '48');
    await fireEvent(campo, 'focus');
    expect(screen.getByTestId('codice-casella-2', { includeHiddenElements: true })).toHaveStyle({
      borderColor: tema.colori.oro,
    });
  });

  it("con l'errore: testo rosso sotto, letto dallo screen reader, caselle rosse", async () => {
    await render(
      <CampoCodice valore="111111" onCambia={() => {}} errore="Il codice non è giusto." />,
    );
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Il codice non è giusto.')).toHaveStyle({
      color: tema.colori.pericolo,
    });
    expect(screen.getByTestId('codice-casella-0', { includeHiddenElements: true })).toHaveStyle({
      borderColor: tema.colori.pericolo,
    });
  });
});
