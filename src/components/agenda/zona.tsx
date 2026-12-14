// Zona tratteggiata dell'agenda: pausa, assenza o salone chiuso. Righe oblique sottili su
// `sfondo-profondo`, così si distingue dal tempo libero (fondo normale) senza sembrare un blocco.
// Il disegno è un solo motivo SVG ripetuto: costa come un rettangolo, anche su schermi grandi.
import { memo, useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, Line, Pattern, Rect } from 'react-native-svg';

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

const interlinea = tema.testo.bloccoDettaglio.stile.lineHeight ?? 0;

function ZonaTratteggiataBase({
  altezza,
  scritta,
  etichetta,
  style,
  testID,
}: PropsZonaTratteggiata) {
  const scala = useScalaTesto();
  // Un id per pagina: due zone con lo stesso id userebbero il motivo della prima (sul sito).
  const motivo = `tratteggio${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const passo = tema.agenda.tratteggio;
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
        <Defs>
          <Pattern
            id={motivo}
            patternUnits="userSpaceOnUse"
            width={passo}
            height={passo}
            patternTransform="rotate(45)"
          >
            <Line x1={0} y1={0} x2={0} y2={passo} stroke={tema.colori.bordo} strokeWidth={1} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${motivo})`} />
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
