// Una foto che si tocca, con le targhette sopra (il barbiere, il prezzo, "Nascosto"): i lavori in Home
// e nella pagina, le griglie del gestionale. Larga `lato`; alta quanto dice `proporzione`.
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { Foto } from '@/components/foto';
import { tema } from '@/theme';

import { Targhetta } from './targhetta';

export type PropsTesseraFoto = {
  foto: string;
  lato: number;
  /** Larghezza diviso altezza. Quadrata se non si dice. */
  proporzione?: number;
  /** In alto a sinistra: il barbiere, il prezzo. */
  scritta?: string | null;
  /** I clienti non la vedono: foto attenuata e targhetta "Nascosto". */
  nascosta?: boolean;
  /** Non ancora da scaricare: è fuori dallo schermo. */
  rimandata?: boolean;
  /** Per lo screen reader: la foto e la scritta, per intero. */
  etichetta: string;
  onPress: () => void;
  /** Solo il posto (una griglia che dispone lei le tessere). */
  style?: StyleProp<ViewStyle>;
  testID: string;
};

export function TesseraFoto({
  foto,
  lato,
  proporzione = 1,
  scritta = null,
  nascosta = false,
  rimandata,
  etichetta,
  onPress,
  style,
  testID,
}: PropsTesseraFoto) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={etichetta}
      testID={testID}
      style={({ pressed }) => [
        {
          width: lato,
          borderRadius: tema.raggio.controllo,
          overflow: 'hidden',
          opacity: pressed ? tema.opacita.premutoPieno : 1,
        },
        style,
      ]}
    >
      <Foto
        percorso={foto}
        larghezza={lato}
        proporzione={proporzione}
        rimandata={rimandata}
        style={nascosta ? { opacity: tema.opacita.disattivato } : undefined}
      />
      {scritta || nascosta ? (
        <View
          style={{
            position: 'absolute',
            top: tema.spazio.xs,
            left: tema.spazio.xs,
            right: tema.spazio.xs,
            alignItems: 'flex-start',
            gap: tema.spazio.xxs,
          }}
        >
          {scritta ? <Targhetta testo={scritta} righe={2} /> : null}
          {nascosta ? <Targhetta testo="Nascosto" icona="nascondi" /> : null}
        </View>
      ) : null}
    </Pressable>
  );
}
