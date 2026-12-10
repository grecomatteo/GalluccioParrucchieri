// Sul sito react-native-web scrive nell'HTML solo gli attributi aria-*: qui si prova che i
// componenti li danno quando girano nel browser (Platform.OS = 'web').
import { render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import { BarraAlta } from '@/components/barra-alta';
import { BarraMenu } from '@/components/barra-menu';
import { Campo } from '@/components/campo';
import { CampoCodice } from '@/components/campo-codice';
import { Interruttore } from '@/components/interruttore';
import { Titolo } from '@/components/testo';

const voci = [
  { chiave: 'home', nome: 'Home', icona: 'home' },
  { chiave: 'prenota', nome: 'Prenota', icona: 'prenota' },
] as const;

describe('sul sito', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'web');
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('ariaSito passa gli attributi solo nel browser', () => {
    expect(ariaSito({ 'aria-level': 2 })).toEqual({ 'aria-level': 2 });
    jest.replaceProperty(Platform, 'OS', 'ios');
    expect(ariaSito({ 'aria-level': 2 })).toEqual({});
  });

  it('interruttore: un solo controllo, la levetta, con il nome completo e fuori dal Tab la riga', async () => {
    await render(
      <Interruttore
        testID="riga"
        etichetta="Promemoria"
        descrizione="Il giorno prima"
        acceso
        onCambia={() => {}}
      />,
    );
    const levetta = screen.getByTestId('interruttore-levetta');
    expect(levetta.props.accessibilityLabel).toBe('Promemoria, Il giorno prima');
    // L'unico interruttore per lo screen reader è la levetta.
    expect(screen.getAllByRole('switch')).toEqual([levetta]);
    expect(screen.getByTestId('riga').props.tabIndex).toBe(-1);
  });

  it('il menu è fatto di collegamenti, con la pagina aperta segnata', async () => {
    await render(<BarraMenu voci={voci} attiva="prenota" onSeleziona={() => {}} />);
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Prenota' }).props['aria-current']).toBe('page');
    expect(screen.getByRole('link', { name: 'Home' }).props['aria-current']).toBeUndefined();
    expect(screen.getByTestId('barra-menu').props.role).toBe('navigation');
  });

  it('anche la barra in alto è fatta di collegamenti, con la pagina aperta segnata', async () => {
    await render(
      <BarraAlta
        voci={voci}
        attiva="home"
        onSeleziona={() => {}}
        marchio={null}
        etichettaMarchio="Galluccio Parrucchieri, vai alla Home"
        onMarchio={() => {}}
      />,
    );
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Home' }).props['aria-current']).toBe('page');
    expect(screen.getByRole('link', { name: 'Prenota' }).props['aria-current']).toBeUndefined();
  });

  it('i titoli hanno il livello: 1 per la schermata, 2 per le sezioni', async () => {
    await render(
      <>
        <Titolo livello="m">Cosa facciamo?</Titolo>
        <Titolo livello="s">Barbieri.</Titolo>
      </>,
    );
    const [schermata, sezione] = screen.getAllByRole('header');
    expect(schermata?.props['aria-level']).toBe(1);
    expect(sezione?.props['aria-level']).toBe(2);
  });

  it("l'errore di un campo è collegato al campo e lo segna non valido", async () => {
    await render(<Campo etichetta="Email" value="" errore="Manca la chiocciola." />);
    const campo = screen.getByLabelText('Email');
    expect(campo.props['aria-invalid']).toBe(true);
    const errore = screen.getByText('Manca la chiocciola.');
    expect(campo.props['aria-describedby']).toBe(errore.props.nativeID);
    expect(errore.props.nativeID).toBeTruthy();
  });

  it("l'aiuto sotto un campo valido lo descrive, senza segnarlo non valido", async () => {
    await render(<Campo etichetta="Password" value="" aiuto="Almeno 8 caratteri." />);
    const campo = screen.getByLabelText('Password');
    expect(campo.props['aria-invalid']).toBe(false);
    expect(campo.props['aria-describedby']).toBe(
      screen.getByText('Almeno 8 caratteri.').props.nativeID,
    );
  });

  it('anche il codice collega il suo errore', async () => {
    await render(
      <CampoCodice valore="111111" onCambia={() => {}} errore="Il codice non è giusto." />,
    );
    const campo = screen.getByLabelText('Codice di 6 cifre');
    expect(campo.props['aria-invalid']).toBe(true);
    expect(campo.props['aria-describedby']).toBe(
      screen.getByText('Il codice non è giusto.').props.nativeID,
    );
  });
});
