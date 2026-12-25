// Il QR dello sconto: nero su bianco, un solo tracciato fermo. `uqr` calcola i quadratini, il
// disegno è nostro. Si ridisegna solo quando cambia il codice.
import { useMemo } from 'react';
import { PixelRatio, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { encode } from 'uqr';

import { testoQr } from '@/lib/carta';
import { tema } from '@/theme';

/** Quadratini bianchi attorno: meno di 4 e alcuni lettori non trovano il QR. */
const MARGINE = 4;

/** I quadratini neri come tracciato, una striscia per ogni fila di vicini. */
export function tracciatoQr(testo: string): { modulo: string; quanti: number } {
  // "Q" regge un quarto del disegno illeggibile: un riflesso, un dito, un vetro rotto.
  const { data, size } = encode(testo, { ecc: 'Q', boostEcc: true, border: MARGINE });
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

export function QrSconto({ codice, lato }: { codice: string; lato: number }) {
  const { modulo, quanti } = useMemo(() => tracciatoQr(testoQr(codice)), [codice]);
  // Ogni quadratino su pixel interi: senza, i bordi sfumano e le file si separano.
  const densita = PixelRatio.get();
  const disegno = (Math.max(1, Math.floor((lato * densita) / quanti)) / densita) * quanti;
  return (
    <View
      testID="qr-sconto"
      accessible
      accessibilityRole="image"
      accessibilityLabel="QR dello sconto, da mostrare in salone"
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
