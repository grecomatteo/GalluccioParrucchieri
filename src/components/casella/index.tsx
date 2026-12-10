// Casella da spuntare: consensi e scelte sì/no dentro un modulo. Tutta la riga si tocca.
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

/** Lato del quadratino: abbastanza grande da vedersi, l'area da toccare è tutta la riga. */
export const latoCasella = 24;

export type PropsCasella = {
  etichetta: string;
  selezionata: boolean;
  onCambia: (selezionata: boolean) => void;
  disattivata?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Casella({
  etichetta,
  selezionata,
  onCambia,
  disattivata = false,
  style,
  testID,
}: PropsCasella) {
  return (
    <Pressable
      testID={testID}
      onPress={() => onCambia(!selezionata)}
      disabled={disattivata}
      accessibilityRole="checkbox"
      accessibilityLabel={etichetta}
      accessibilityState={{ checked: selezionata, disabled: disattivata }}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tema.spazio.s,
          minHeight: tema.misura.areaToccabileMinima,
        },
        disattivata && { opacity: opacitaDisattivata },
        style,
      ]}
    >
      <View
        testID="casella-quadrato"
        style={{
          width: latoCasella,
          height: latoCasella,
          borderRadius: tema.raggio.blocco,
          borderWidth: selezionata ? 0 : 2,
          borderColor: tema.colori.bordoForte,
          backgroundColor: selezionata ? tema.colori.oro : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {selezionata ? <Icona nome="spunta" peso="bold" colore="suOro" decorativa /> : null}
      </View>
      <Testo style={{ flex: 1 }}>{etichetta}</Testo>
    </Pressable>
  );
}

const opacitaDisattivata = 0.4;
