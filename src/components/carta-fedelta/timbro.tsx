import type { ReactNode } from 'react';
import { View } from 'react-native';

import { tema } from '@/theme';
import { misuraMinimaTesto } from '@/theme/testo';

import { Forbici } from './disegni';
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
