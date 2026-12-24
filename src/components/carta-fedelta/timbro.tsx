import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { tema } from '@/theme';
import { misuraMinimaTesto } from '@/theme/testo';

import { Forbici } from './disegni';
import { avanzamentoTimbro, battito } from './movimento';
import { Scritta } from './scritta';

/** Del tratteggio, sulla carta da 350. */
const SPESSORE = 2;

type Props = {
  misura: number;
  preso: boolean;
  /** Lo sconto, sull'ultimo timbro: "-20%". */
  sconto?: string;
};

/** Preso: cerchio nero con le forbici. Da prendere: tratteggiato. L'ultimo porta lo sconto. */
export function Timbro({ misura, preso, sconto }: Props) {
  const scala = misura / tema.cartaFedelta.timbro;
  let dentro: ReactNode = null;
  if (sconto) {
    dentro = (
      <Scritta
        stile="numero"
        misura={misuraMinimaTesto * scala}
        colore={preso ? 'oro' : 'suOro'}
        numberOfLines={1}
      >
        {sconto}
      </Scritta>
    );
  } else if (preso) {
    dentro = <Forbici misura={misura / 2} />;
  }
  return (
    <View
      testID={preso ? 'timbro-preso' : 'timbro-da-prendere'}
      style={{
        width: misura,
        height: misura,
        borderRadius: misura / 2,
        alignItems: 'center',
        justifyContent: 'center',
        ...(preso
          ? { backgroundColor: tema.colori.suOro }
          : {
              borderWidth: SPESSORE * scala,
              borderStyle: 'dashed',
              borderColor: tema.colori.suOro,
              opacity: sconto ? 1 : tema.opacita.timbroDaPrendere,
            }),
      }}
    >
      {dentro}
    </View>
  );
}

type PropsNuovo = {
  misura: number;
  sconto?: string;
  /** Il suo turno tra i timbri nuovi, da 0. */
  indice: number;
  orologio: SharedValue<number>;
};

/** Un timbro appena preso: batte sul suo posto tratteggiato. */
export function TimbroNuovo({ misura, sconto, indice, orologio }: PropsNuovo) {
  const stile = useAnimatedStyle(() => {
    const { scala, gradi, opacita } = battito(avanzamentoTimbro(orologio.get(), indice));
    return { opacity: opacita, transform: [{ rotate: `${gradi}deg` }, { scale: scala }] };
  });
  return (
    <View>
      <Timbro misura={misura} preso={false} sconto={sconto} />
      <Animated.View testID="timbro-nuovo" style={[{ position: 'absolute' }, stile]}>
        <Timbro misura={misura} preso sconto={sconto} />
      </Animated.View>
    </View>
  );
}
