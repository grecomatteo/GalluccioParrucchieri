import { render } from '@testing-library/react-native';

import { TitoloPagina } from '@/components/titolo-pagina';
import { titoloCompleto } from '@/components/titolo-pagina/index.web';

describe('TitoloPagina', () => {
  it('sul sito mette il nome del salone dopo il titolo della pagina', () => {
    expect(titoloCompleto('Accedi')).toBe('Accedi · Galluccio Parrucchieri');
  });

  it('su iPhone e Android non disegna niente', async () => {
    const { toJSON } = await render(<TitoloPagina titolo="Accedi" />);
    expect(toJSON()).toBeNull();
  });
});
