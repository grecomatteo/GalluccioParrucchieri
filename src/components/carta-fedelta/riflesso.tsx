// La luce che attraversa la carta: una sfumatura già pronta, inclinata e più lunga della carta.
// Per spostarla basta la traslazione, che dopo la rotazione corre lungo la direzione della luce.
import { Image, type ImageSourcePropType } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { tema } from '@/theme';

import type { MisureCarta } from './disposizione';
import { strato } from './strato';

const sfumatura: ImageSourcePropType = require('../../../assets/carta/riflesso.png');
const { inclinazione, larghezza: largaBase, aRiposo } = tema.cartaFedelta.riflesso;
const angolo = (inclinazione * Math.PI) / 180;

type Props = {
  misure: MisureCarta;
  lato: 'fronte' | 'retro';
  /** Posizione della luce, da 0 a 1; senza, resta a riposo. */
  luce?: SharedValue<number>;
};

export function Riflesso({ misure, lato, luce }: Props) {
  const { larghezza, altezza, scala } = misure;
  // Lunghezza della carta lungo la direzione della luce: la posizione 0 è un bordo, 1 l'altro.
  const corsa = larghezza * Math.cos(angolo) + altezza * Math.sin(angolo);
  const larga = largaBase * scala;
  const lunga = altezza * Math.cos(angolo) + larghezza * Math.sin(angolo);
  const stile = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${inclinazione}deg` },
      { translateX: ((luce ? luce.get() : aRiposo) - 0.5) * corsa },
    ],
  }));
  return (
    <Animated.View
      style={[
        {
          pointerEvents: 'none',
          position: 'absolute',
          left: (larghezza - larga) / 2,
          top: (altezza - lunga) / 2,
          width: larga,
          height: lunga,
          opacity: lato === 'fronte' ? tema.opacita.riflessoFronte : tema.opacita.riflessoRetro,
        },
        luce ? strato : null,
        stile,
      ]}
    >
      <Image
        source={sfumatura}
        alt=""
        fadeDuration={0}
        resizeMode="stretch"
        style={{ width: larga, height: lunga }}
      />
    </Animated.View>
  );
}
