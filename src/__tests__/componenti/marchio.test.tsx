import { render, screen } from '@testing-library/react-native';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Marchio, misuraMarchio, type NomeMarchio } from '@/components/marchio';
import { TesseraIcona } from '@/components/tessera';
import { tema } from '@/theme';

const radice = join(__dirname, '..', '..', '..');
const nomi: NomeMarchio[] = ['apple', 'google', 'whatsapp', 'instagram'];

describe('Marchio', () => {
  it.each(nomi)('%s: il file esiste, è un PNG ed è descritto nel README dei marchi', (nome) => {
    const file = join(radice, 'assets', 'marchi', `${nome}.png`);
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file).subarray(1, 4).toString()).toBe('PNG');
    expect(readFileSync(join(radice, 'assets', 'marchi', 'README.md'), 'utf8')).toContain(
      `${nome}.png`,
    );
  });

  it('proporzioni delle regole: Apple alto quanto il pulsante, la G di Google metà', () => {
    expect(misuraMarchio('apple', 76)).toBe(76);
    expect(misuraMarchio('google', 76)).toBe(38);
    expect(misuraMarchio('whatsapp', 76)).toBe(tema.misura.iconaTessera);
  });

  it('è decorativo: lo screen reader legge il pulsante, non il marchio', async () => {
    await render(<Marchio nome="google" />);
    const marchio = screen.getByTestId('marchio-google', { includeHiddenElements: true });
    expect(marchio.props.accessible).toBe(false);
  });

  it('la tessera accetta un marchio al posto dell’icona', async () => {
    await render(
      <TesseraIcona
        marchio="whatsapp"
        etichetta="Scrivi al salone su WhatsApp"
        onPress={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: 'Scrivi al salone su WhatsApp' })).toBeTruthy();
    expect(screen.getByTestId('marchio-whatsapp', { includeHiddenElements: true })).toBeTruthy();
  });

  it('il tipo vieta icona e marchio insieme', () => {
    const doppia = (
      // @ts-expect-error: o un'icona o un marchio
      <TesseraIcona icona="mappa" marchio="instagram" etichetta="X" onPress={() => {}} />
    );
    expect(doppia).toBeTruthy();
  });
});
