import { latoMassimoFoto, urlFoto } from '@/lib/salone';

const base = 'https://api.esempio.it/';

describe('foto dei barbieri', () => {
  it('chiede la foto ritagliata e ridotta al servizio di trasformazione', () => {
    expect(urlFoto('barbieri/abc-1.webp', 180, base)).toBe(
      'https://api.esempio.it/storage/v1/render/image/public/salone-pubblico/barbieri/abc-1.webp?width=180&height=180&resize=cover&quality=75',
    );
  });

  it('non supera il lato massimo', () => {
    expect(urlFoto('barbieri/a.jpg', 5000, base)).toContain(`width=${latoMassimoFoto}`);
  });

  it('non costruisce indirizzi da percorsi fuori cartella o strani', () => {
    for (const percorso of [
      null,
      '',
      '../segreti.jpg',
      'barbieri/../x.jpg',
      'altro/a.jpg',
      'barbieri/a.gif',
      'barbieri/a b.jpg',
      'barbieri/a.jpg?x=1',
    ]) {
      expect(urlFoto(percorso, 100, base)).toBeNull();
    }
  });

  it("senza l'indirizzo del backend non c'è foto", () => {
    expect(urlFoto('barbieri/a.jpg', 100, undefined)).toBeNull();
  });
});
