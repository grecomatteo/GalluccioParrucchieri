// Zona tratteggiata dell'agenda: pausa, assenza o salone chiuso. Righe oblique sottili su
// `sfondo-profondo`, così si distingue dal tempo libero (fondo normale) senza sembrare un blocco.
// Tutte le righe sono un solo tracciato SVG. Non un `Pattern` girato con `patternTransform`: su
// iPhone react-native-svg gira il disegno dentro ogni riquadro, che lo taglia, e della riga resta
// un punto (0.3.0-P14).
import { memo } from 'react';
import {
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Testo } from '@/components/testo';
import { tema } from '@/theme';
import { useScalaTesto } from '@/theme/scala-sito';

export type PropsZonaTratteggiata = {
  /** Altezza in punti, già scalata con il testo di sistema. */
  altezza: number;
  /** Scritta in alto a sinistra ("Pausa", "Assenza", "Chiuso"), se la zona è alta un quarto. */
  scritta?: string;
  /** Per lo screen reader: "Pausa dalle 13:00 alle 14:00". Senza, la zona è solo decorazione. */
  etichetta?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * Righe a 45 gradi distanti `passo` una dall'altra, da bordo a bordo di un rettangolo. Fuori dal
 * rettangolo le taglia il riquadro SVG.
 */
export function righeOblique(larghezza: number, altezza: number, passo: number): string {
  // In orizzontale due righe distano la diagonale del passo.
  const distanza = passo * Math.SQRT2;
  const alta = Math.max(0, altezza);
  const righe: string[] = [];
  for (let i = 1; i * distanza < larghezza + alta; i++) {
    const x = Math.round(i * distanza * 100) / 100;
    righe.push(`M${x} 0l${0 - alta} ${alta}`);
  }
  return righe.join('');
}

const interlinea = tema.testo.bloccoDettaglio.stile.lineHeight ?? 0;

function ZonaTratteggiataBase({
  altezza,
  scritta,
  etichetta,
  style,
  testID,
}: PropsZonaTratteggiata) {
  const scala = useScalaTesto();
  // Nessuna colonna è più larga della finestra: così il disegno è giusto già al primo fotogramma,
  // senza aspettare la misura della colonna.
  const { width: larghezza } = useWindowDimensions();
  const conScritta = scritta !== undefined && altezza >= interlinea * scala + tema.spazio.xxs;
  return (
    <View
      testID={testID}
      accessible={etichetta !== undefined}
      accessibilityLabel={etichetta}
      aria-hidden={etichetta === undefined}
      importantForAccessibility={etichetta === undefined ? 'no-hide-descendants' : 'yes'}
      accessibilityElementsHidden={etichetta === undefined}
      style={[
        {
          height: altezza,
          overflow: 'hidden',
          borderRadius: tema.raggio.blocco,
          backgroundColor: tema.colori.sfondoProfondo,
        },
        style,
      ]}
    >
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" aria-hidden>
        <Path
          d={righeOblique(larghezza, altezza, tema.agenda.tratteggio)}
          stroke={tema.colori.bordo}
          strokeWidth={1}
        />
      </Svg>
      {conScritta ? (
        <Testo
          stile="bloccoDettaglio"
          colore="testoTenue"
          numberOfLines={1}
          style={{ paddingHorizontal: tema.spazio.xs, paddingTop: tema.spazio.xxs }}
        >
          {scritta}
        </Testo>
      ) : null}
    </View>
  );
}

export const ZonaTratteggiata = memo(ZonaTratteggiataBase);
