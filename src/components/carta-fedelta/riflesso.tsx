// La luce che attraversa la carta: una sfumatura già pronta, inclinata e più lunga della carta.
// Per spostarla basta la traslazione, che dopo la rotazione corre lungo la direzione della luce.
import { Image, View, type ImageSourcePropType } from 'react-native';

import { tema } from '@/theme';

import type { MisureCarta } from './disposizione';

const sfumatura: ImageSourcePropType = require('../../../assets/carta/riflesso.png');
const { inclinazione, larghezza: largaBase, aRiposo } = tema.cartaFedelta.riflesso;
const angolo = (inclinazione * Math.PI) / 180;

export function Riflesso({ misure, lato }: { misure: MisureCarta; lato: 'fronte' | 'retro' }) {
  const { larghezza, altezza, scala } = misure;
  // Lunghezza della carta lungo la direzione della luce: la posizione 0 è un bordo, 1 l'altro.
  const corsa = larghezza * Math.cos(angolo) + altezza * Math.sin(angolo);
  const larga = largaBase * scala;
  const lunga = altezza * Math.cos(angolo) + larghezza * Math.sin(angolo);
  return (
    <View
      style={{
        pointerEvents: 'none',
        position: 'absolute',
        left: (larghezza - larga) / 2,
        top: (altezza - lunga) / 2,
        width: larga,
        height: lunga,
        opacity: lato === 'fronte' ? tema.opacita.riflessoFronte : tema.opacita.riflessoRetro,
        transform: [{ rotate: `${inclinazione}deg` }, { translateX: (aRiposo - 0.5) * corsa }],
      }}
    >
      <Image
        source={sfumatura}
        alt=""
        fadeDuration={0}
        resizeMode="stretch"
        style={{ width: larga, height: lunga }}
      />
    </View>
  );
}
