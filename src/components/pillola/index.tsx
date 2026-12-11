// Pillola: azione breve dentro una riga ("Prendilo", "Sposta", "Riprenota"). Alta almeno 44.
// `principale` è oro pieno (l'azione della vista, una sola); `contorno` ha il filo `bordo-forte`.
import { ActivityIndicator, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export type PropsPillola = {
  titolo: string;
  onPress: () => void;
  variante?: 'principale' | 'contorno';
  disattivata?: boolean;
  inCaricamento?: boolean;
  /** Nome per lo screen reader se la scritta da sola non basta ("Prendilo: oggi alle 18:15 con Dario"). */
  etichetta?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Pillola({
  titolo,
  onPress,
  variante = 'contorno',
  disattivata = false,
  inCaricamento = false,
  etichetta,
  style,
  testID,
}: PropsPillola) {
  const piena = variante === 'principale';
  const fermo = disattivata || inCaricamento;
  const coloreTesto = piena ? 'suOro' : 'testo';
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={fermo}
      accessibilityRole="button"
      accessibilityLabel={etichetta ?? titolo}
      aria-disabled={fermo}
      aria-busy={inCaricamento}
      hitSlop={tema.spazio.xxs}
      style={({ pressed }) => [
        {
          minHeight: tema.misura.areaToccabileMinima,
          minWidth: tema.misura.areaToccabileMinima,
          paddingHorizontal: tema.spazio.m,
          borderRadius: tema.raggio.pillola,
          borderWidth: piena ? 0 : 1,
          borderColor: tema.colori.bordoForte,
          backgroundColor: piena ? tema.colori.oro : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        },
        pressed && !fermo && { opacity: piena ? tema.opacita.premutoPieno : tema.opacita.premuto },
        disattivata && { opacity: tema.opacita.disattivato },
        style,
      ]}
    >
      <View style={{ opacity: inCaricamento ? 0 : 1 }}>
        <Testo stile="pulsante" colore={coloreTesto}>
          {titolo}
        </Testo>
      </View>
      {inCaricamento ? (
        <ActivityIndicator
          testID="pillola-in-caricamento"
          color={tema.colori[coloreTesto]}
          style={{ position: 'absolute' }}
        />
      ) : null}
    </Pressable>
  );
}
