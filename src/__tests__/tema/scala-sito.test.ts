// Il testo di sistema ingrandito simulato sul sito (prova delle schermate, dispositivi
// `testo-grande` e `testo-massimo`): fuori dalla prova non cambia nulla.
import type * as ScalaSito from '@/theme/scala-sito';

function caricaCon(sistema: 'web' | 'ios', scala: number): typeof ScalaSito {
  let modulo: typeof ScalaSito | undefined;
  jest.isolateModules(() => {
    const rn = jest.requireActual<typeof import('react-native')>('react-native');
    jest.replaceProperty(rn.Platform, 'OS', sistema);
    jest.spyOn(rn.Dimensions, 'get').mockReturnValue({
      width: 390,
      height: 844,
      scale: 3,
      fontScale: scala,
    });
    modulo = jest.requireActual<typeof ScalaSito>('@/theme/scala-sito');
  });
  return modulo as typeof ScalaSito;
}

describe('testo ingrandito sul sito', () => {
  it('con la scala 1 (il sito vero) lascia lo stile com’è, senza copiarlo', () => {
    const { conScalaDelSito } = caricaCon('web', 1);
    const stile = { fontSize: 16, lineHeight: 24 };
    expect(conScalaDelSito(stile)).toBe(stile);
  });

  it('sul telefono non fa nulla: il testo lo fa crescere React Native', () => {
    const { conScalaDelSito, scalaTestoSito } = caricaCon('ios', 3);
    const stile = { fontSize: 16 };
    expect(scalaTestoSito).toBe(1);
    expect(conScalaDelSito(stile)).toBe(stile);
  });

  it('nella prova fa crescere misura, interlinea e spaziatura come sul telefono', () => {
    const { conScalaDelSito } = caricaCon('web', 2);
    expect(
      conScalaDelSito([{ fontSize: 16, lineHeight: 24, letterSpacing: 1 }, { color: 'red' }]),
    ).toEqual({
      fontSize: 32,
      lineHeight: 48,
      letterSpacing: 2,
      color: 'red',
    });
  });

  it('rispetta il tetto alla crescita (titoli grandi, controlli)', () => {
    const { conScalaDelSito } = caricaCon('web', 3.1);
    expect(conScalaDelSito({ fontSize: 10 }, 2)).toEqual({ fontSize: 20 });
    // Un tetto sotto 1 (non valido) non rimpicciolisce il testo.
    expect(conScalaDelSito({ fontSize: 10 }, 0.5)).toEqual({ fontSize: 31 });
  });
});
