// Sul sito react-native-web scrive nell'HTML solo gli attributi aria-*: qui si prova che i
// componenti li danno quando girano nel browser (Platform.OS = 'web').
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ariaSito } from '@/components/accessibilita';
import { BarraAlta } from '@/components/barra-alta';
import { BarraMenu } from '@/components/barra-menu';
import { Campo } from '@/components/campo';
import { Casella } from '@/components/casella';
import { CampoCodice } from '@/components/campo-codice';
import { Interruttore } from '@/components/interruttore';
import { PannelloDalBasso } from '@/components/pannello';
import { Testo, Titolo } from '@/components/testo';
import { areaPrincipale } from '@/lib/navigazione/area-principale';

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

  it('casella: si spunta con la barra spaziatrice e dice il suo errore', async () => {
    const cambia = jest.fn();
    const evitaScorrimento = jest.fn();
    await render(
      <Casella
        etichetta="Accetto i termini"
        selezionata={false}
        onCambia={cambia}
        idErrore="err-1"
      />,
    );
    const casella = screen.getByRole('checkbox', { name: 'Accetto i termini' });
    expect(casella.props['aria-invalid']).toBe(true);
    expect(casella.props['aria-describedby']).toBe('err-1');

    await fireEvent(casella, 'keyDown', { key: ' ', preventDefault: evitaScorrimento });
    expect(cambia).toHaveBeenCalledWith(true);
    expect(evitaScorrimento).toHaveBeenCalled();
    // Gli altri tasti non la toccano (Invio la gestisce già react-native-web come un clic).
    await fireEvent(casella, 'keyDown', { key: 'a' });
    // Tasto tenuto premuto: le ripetizioni non la cambiano di nuovo.
    await fireEvent(casella, 'keyDown', { key: ' ', repeat: true, preventDefault: () => {} });
    expect(cambia).toHaveBeenCalledTimes(1);
  });

  it('casella disattivata: la barra spaziatrice non la cambia', async () => {
    const cambia = jest.fn();
    await render(<Casella etichetta="X" selezionata={false} onCambia={cambia} disattivata />);
    await fireEvent(screen.getByRole('checkbox'), 'keyDown', { key: ' ' });
    expect(cambia).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox').props['aria-invalid']).toBe(false);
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

  it('un’intestazione senza livello è di secondo: di primo c’è solo il titolo della schermata', async () => {
    await render(
      <>
        <Testo accessibilityRole="header">Orari</Testo>
        <Testo accessibilityRole="header" {...ariaSito({ 'aria-level': 3 })}>
          Lunedì
        </Testo>
        <Testo>Aperto</Testo>
      </>,
    );
    expect(screen.getByText('Orari').props['aria-level']).toBe(2);
    expect(screen.getByText('Lunedì').props['aria-level']).toBe(3);
    expect(screen.getByText('Aperto').props['aria-level']).toBeUndefined();
  });

  it('il pannello ha un nome: il titolo, o `nome` quando il titolo non c’è', async () => {
    const nomeCon = async (props: { titolo?: string; nome?: string }) => {
      const { unmount } = await render(
        <SafeAreaProvider
          initialMetrics={{
            frame: { x: 0, y: 0, width: 390, height: 844 },
            insets: { top: 0, left: 0, right: 0, bottom: 0 },
          }}
        >
          <PannelloDalBasso visibile onChiudi={() => {}} {...props}>
            <View />
          </PannelloDalBasso>
        </SafeAreaProvider>,
      );
      const nome = /"aria-label":"([^"]*)"/.exec(JSON.stringify(screen.toJSON()))?.[1];
      await unmount();
      return nome;
    };
    expect(await nomeCon({ titolo: 'Spostare?' })).toBe('Spostare?');
    expect(await nomeCon({ nome: 'Appuntamento' })).toBe('Appuntamento');
  });

  it('ogni schermata sta nell’area principale; i gruppi con un menu loro no', () => {
    const children = <View />;
    expect(areaPrincipale({ children, route: { name: 'accesso' } }).props).toMatchObject({
      role: 'main',
    });
    expect(areaPrincipale({ children, route: { name: '(gestionale)' } })).toBe(children);
    jest.replaceProperty(Platform, 'OS', 'ios');
    expect(areaPrincipale({ children, route: { name: 'accesso' } })).toBe(children);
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
