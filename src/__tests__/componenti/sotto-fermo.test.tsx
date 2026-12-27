// Un errore che nasce uscendo dal campo non sposta la pagina sotto il dito (0.5.0-P3): sul sito
// aspetta la fine del tocco, sui telefoni e con la tastiera compare subito.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type * as ModuloPrezzo from '@/components/campo-prezzo';
import type * as ModuloDurata from '@/components/regolatore';
import { Platform } from 'react-native';

type Ascolto = (evento: { type: string; target: unknown; currentTarget: unknown }) => void;
const ascolti = new Map<string, Set<Ascolto>>();
const finestra = globalThis.window as unknown as Record<string, unknown>;
const os = Platform.OS;
const prima = { aggiungi: finestra.addEventListener, togli: finestra.removeEventListener };

/** Un evento della finestra; `target` è un altro elemento quando viene da un campo. */
function manda(type: string, target: unknown = finestra) {
  for (const ascolto of [...(ascolti.get(type) ?? [])]) {
    ascolto({ type, target, currentTarget: finestra });
  }
}

let CampoPrezzo: typeof ModuloPrezzo.CampoPrezzo;
let CampoDurata: typeof ModuloDurata.CampoDurata;

beforeAll(() => {
  finestra.addEventListener = (tipo: string, ascolto: Ascolto) => {
    ascolti.set(tipo, (ascolti.get(tipo) ?? new Set()).add(ascolto));
  };
  finestra.removeEventListener = (tipo: string, ascolto: Ascolto) => {
    ascolti.get(tipo)?.delete(ascolto);
  };
  // Il modulo ascolta la finestra appena caricato, e solo sul sito.
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  CampoPrezzo = jest.requireActual<typeof ModuloPrezzo>('@/components/campo-prezzo').CampoPrezzo;
  CampoDurata = jest.requireActual<typeof ModuloDurata>('@/components/regolatore').CampoDurata;
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
});
afterAll(() => {
  finestra.addEventListener = prima.aggiungi;
  finestra.removeEventListener = prima.togli;
});
beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  manda('mouseup');
  jest.useRealTimers();
});

async function prezzoSbagliato() {
  await render(
    <CampoPrezzo
      etichetta="Prezzo"
      aiuto="In euro."
      centesimi={null}
      onCambia={() => {}}
      massimo={99999}
    />,
  );
  await fireEvent.changeText(screen.getByLabelText('Prezzo'), '1234,99');
}
const esci = (nome: string) => {
  manda('blur', 'il campo');
  return fireEvent(screen.getByLabelText(nome), 'blur');
};

describe('errore all’uscita dal campo', () => {
  it('senza un tocco in corso (Tab, telefoni) compare subito', async () => {
    await prezzoSbagliato();
    await esci('Prezzo');
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('mentre si preme resta tutto com’è, e compare dopo il clic', async () => {
    await prezzoSbagliato();
    manda('mousedown');
    await esci('Prezzo');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('In euro.')).toBeTruthy();
    manda('mouseup');
    // Il clic parte qui, subito dopo il rilascio.
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => jest.runAllTimers());
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText('In euro.')).toBeNull();
  });

  it.each(['dragend', 'contextmenu', 'blur'])(
    'un tocco che finisce con %s non lo nasconde per sempre',
    async (fine) => {
      await prezzoSbagliato();
      manda('mousedown');
      await esci('Prezzo');
      manda(fine);
      await act(async () => jest.runAllTimers());
      expect(screen.getByRole('alert')).toBeTruthy();
      // E il prossimo esce subito, senza aspettare un tocco che non c'è.
      expect([...ascolti.values()].every((a) => a.size <= 1)).toBe(true);
    },
  );

  it('la pagina chiusa dal tocco non dà errori', async () => {
    const console_ = jest.spyOn(console, 'error').mockImplementation(() => {});
    await prezzoSbagliato();
    manda('mousedown');
    await esci('Prezzo');
    await screen.unmount();
    manda('mouseup');
    await act(async () => jest.runAllTimers());
    expect(console_).not.toHaveBeenCalled();
  });

  it('il regolatore salva subito il valore, l’avviso aspetta', async () => {
    const onCambia = jest.fn();
    await render(<CampoDurata etichetta="Durata" valore={30} onCambia={onCambia} />);
    await fireEvent.changeText(screen.getByLabelText('Durata'), '33');
    manda('mousedown');
    await esci('Durata');
    expect(onCambia).toHaveBeenCalledWith(35);
    expect(screen.queryByText(/Arrotondato/)).toBeNull();
    manda('mouseup');
    await act(async () => jest.runAllTimers());
    expect(screen.getByText(/Arrotondato/)).toBeTruthy();
  });
});
