// Pezzo fermo del logo sul sito: i tracciati SVG, che il browser disegna in fretta e senza
// scaricare trenta immagini (vedi disegno.tsx per il telefono).
import { memo, useEffect } from 'react';
import Svg, { G, Path } from 'react-native-svg';

import { tema } from '@/theme';

import { riflesso } from './regia';
import { scatolaDi, type PropsDisegno } from './scatola';

export const Disegno = memo(function Disegno({ parti, k, immagine, onPronto }: PropsDisegno) {
  const { x0, y0, larghezza, altezza } = scatolaDi(parti);
  // Il disegno è pronto appena montato.
  useEffect(() => {
    onPronto?.();
  }, [onPronto]);
  return (
    <Svg
      width={larghezza * k}
      height={altezza * k}
      viewBox={`${x0} ${y0} ${larghezza} ${altezza}`}
      style={{ position: 'absolute', left: x0 * k, top: y0 * k }}
    >
      <G fill={immagine === 'riflesso' ? riflesso.colore : tema.colori.oro}>
        {parti.map((parte, i) => (
          <Path key={i} d={parte.d} />
        ))}
      </G>
    </Svg>
  );
});
