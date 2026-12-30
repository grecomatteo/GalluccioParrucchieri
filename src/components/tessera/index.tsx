// Tessera a sola icona: quadrato con un'icona piena o un marchio (WhatsApp, Instagram), per i
// contatti rapidi della Home.
// Non ha scritta, quindi il nome per lo screen reader è obbligatorio.
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { Icona, type NomeIcona } from '@/components/icona';
import { Marchio } from '@/components/marchio';
import type { StatoPressione } from '@/components/stato-pressione';
import { tema } from '@/theme';

export type PropsTessera = (
  { icona: NomeIcona; marchio?: never } | { marchio: 'whatsapp' | 'instagram'; icona?: never }
) & {
  /** Cosa succede toccandola, detto per intero: "Chiama il salone", "Apri le indicazioni". */
  etichetta: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function TesseraIcona({ icona, marchio, etichetta, onPress, style, testID }: PropsTessera) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      style={({ pressed, hovered }: StatoPressione) => [
        {
          minWidth: tema.misura.tesseraIcona,
          minHeight: tema.misura.tesseraIcona,
          borderRadius: tema.raggio.riga,
          backgroundColor: pressed || hovered ? tema.colori.superficieAlta : tema.colori.superficie,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      {marchio ? (
        <Marchio nome={marchio} />
      ) : icona ? (
        <Icona nome={icona} misura="tessera" peso="fill" decorativa />
      ) : null}
    </Pressable>
  );
}
