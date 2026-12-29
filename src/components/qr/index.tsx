// Un QR nero su bianco, un solo tracciato fermo. `uqr` calcola i quadratini, il disegno è nostro.
// Si ridisegna solo quando cambia il testo. Lo usano lo sconto della carta e il codice dello staff.
import { useMemo } from 'react';
import { PixelRatio, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { encode } from 'uqr';

import { tema } from '@/theme';

/** Quadratini bianchi attorno: meno di 4 e alcuni lettori non trovano il QR. */
const MARGINE = 4;

/** Quanta parte del disegno può essere illeggibile: "Q" un quarto, "M" un settimo. */
type Resistenza = 'Q' | 'M';

/** I quadratini neri come tracciato, una striscia per ogni fila di vicini. */
export function tracciatoQr(
  testo: string,
  resistenza: Resistenza = 'Q',
): { modulo: string; quanti: number } {
  const { data, size } = encode(testo, { ecc: resistenza, boostEcc: true, border: MARGINE });
  let modulo = '';
  data.forEach((riga, y) => {
    for (let x = 0; x < size; x++) {
      if (!riga[x]) continue;
      const da = x;
      while (riga[x + 1]) x++;
      modulo += `M${da} ${y}h${x - da + 1}v1h-${x - da + 1}z`;
    }
  });
  return { modulo, quanti: size };
}

type Props = {
  testo: string;
  lato: number;
  /** Per lo screen reader: a cosa serve. */
  etichetta: string;
  resistenza?: Resistenza;
  testID?: string;
};

export function Qr({ testo, lato, etichetta, resistenza, testID }: Props) {
  const { modulo, quanti } = useMemo(() => tracciatoQr(testo, resistenza), [testo, resistenza]);
  // Ogni quadratino su pixel interi: senza, i bordi sfumano e le file si separano.
  const densita = PixelRatio.get();
  const disegno = (Math.max(1, Math.floor((lato * densita) / quanti)) / densita) * quanti;
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={etichetta}
      // "Inverti colori" di iPhone lo renderebbe illeggibile.
      accessibilityIgnoresInvertColors
      style={{
        width: lato,
        height: lato,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tema.colori.fondoQr,
      }}
    >
      <Svg width={disegno} height={disegno} viewBox={`0 0 ${quanti} ${quanti}`} aria-hidden>
        <Path d={modulo} fill={tema.colori.sfondoProfondo} />
      </Svg>
    </View>
  );
}
