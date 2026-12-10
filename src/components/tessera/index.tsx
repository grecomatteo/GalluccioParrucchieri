// Tessera a sola icona: quadrato con un'icona piena, per i contatti rapidi della Home.
// Non ha scritta, quindi il nome per lo screen reader è obbligatorio.
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { Icona, type NomeIcona } from '@/components/icona';
import { tema } from '@/theme';

export type PropsTessera = {
  icona: NomeIcona;
  /** Cosa succede toccandola, detto per intero: "Chiama il salone", "Apri le indicazioni". */
  etichetta: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function TesseraIcona({ icona, etichetta, onPress, style, testID }: PropsTessera) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      style={({ pressed }) => [
        {
          minWidth: tema.misura.tesseraIcona,
          minHeight: tema.misura.tesseraIcona,
          borderRadius: tema.raggio.riga,
          backgroundColor: pressed ? tema.colori.superficieAlta : tema.colori.superficie,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <Icona nome={icona} misura="tessera" peso="fill" decorativa />
    </Pressable>
  );
}
