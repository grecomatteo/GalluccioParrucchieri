import { larghezzaFoto, larghezzeFoto, urlFoto } from '@/lib/salone';

const base = 'https://api.esempio.it/';

describe('foto pubbliche del salone', () => {
  it('chiede la foto ritagliata e ridotta al servizio di trasformazione', () => {
    expect(urlFoto('barbieri/abc-1.webp', 180, { base })).toBe(
      'https://api.esempio.it/storage/v1/render/image/public/salone-pubblico/barbieri/abc-1.webp?width=240&height=240&resize=cover&quality=75',
    );
  });

  it('solo cinque larghezze, la prima sopra quella che serve', () => {
    expect([1, 240, 241, 480, 481, 1080, 5000].map(larghezzaFoto)).toEqual([
      240, 240, 360, 480, 720, 1080, 1080,
    ]);
    expect(larghezzeFoto).toHaveLength(5);
  });

  it('i lavori con le loro proporzioni, senza superare l’altezza che il servizio accetta', () => {
    expect(urlFoto('lavori/a.webp', 400, { base, proporzione: 3 / 4 })).toContain(
      'lavori/a.webp?width=480&height=640&',
    );
    expect(urlFoto('lavori/a.webp', 1080, { base, proporzione: 1 / 10 })).toContain('height=2500&');
    expect(urlFoto('prodotti/a.jpg', 100, { base })).toContain('width=240&height=240&');
  });

  it('non costruisce indirizzi da percorsi fuori cartella o strani', () => {
    for (const percorso of [
      null,
      '',
      '../segreti.jpg',
      'barbieri/../x.jpg',
      'altro/a.jpg',
      'lavori/sotto/a.jpg',
      'barbieri/a.gif',
      'barbieri/a b.jpg',
      'barbieri/a.jpg?x=1',
    ]) {
      expect(urlFoto(percorso, 100, { base })).toBeNull();
    }
  });

  it("senza l'indirizzo del backend non c'è foto", () => {
    expect(urlFoto('barbieri/a.jpg', 100, { base: '' })).toBeNull();
  });
});
