import { render } from '@testing-library/react-native';

import { generateMetadata as metadatiBenvenuto } from '@/app/accesso';
import { generateMetadata as metadatiCodice } from '@/app/accesso/codice';
import { generateMetadata as metadatiEmail } from '@/app/accesso/email';
import { generateMetadata as metadatiPassword } from '@/app/accesso/password';
import { generateMetadata as metadatiRegistrazione } from '@/app/accesso/registrazione';
import { generateMetadata as metadatiInformativa } from '@/app/informativa';
import { generateMetadata as metadatiTermini } from '@/app/termini';
import { TitoloDelSito, TitoloPagina } from '@/components/titolo-pagina';
import { titoloCompleto } from '@/lib/navigazione/metadati';

describe('titolo e indicizzazione delle pagine', () => {
  it('mette il nome del salone dopo il titolo della pagina', () => {
    expect(titoloCompleto('Accedi')).toBe('Accedi · Galluccio Parrucchieri');
  });

  it('le pagine dell’accesso sono fuori dai motori di ricerca', () => {
    for (const metadati of [
      metadatiBenvenuto,
      metadatiEmail,
      metadatiRegistrazione,
      metadatiCodice,
      metadatiPassword,
    ]) {
      const m = metadati();
      expect(m.title).toMatch(/ · Galluccio Parrucchieri$/);
      expect(m.robots).toEqual({ index: false, follow: false });
    }
  });

  it('informativa e termini restano trovabili: sono l’indirizzo che chiedono gli store', () => {
    expect(metadatiInformativa()).toEqual({
      title: 'Informativa privacy · Galluccio Parrucchieri',
    });
    expect(metadatiTermini().robots).toBeUndefined();
  });

  it('su iPhone e Android i titoli non disegnano niente', async () => {
    expect((await render(<TitoloPagina titolo="Accedi" />)).toJSON()).toBeNull();
    expect((await render(<TitoloDelSito />)).toJSON()).toBeNull();
  });
});
